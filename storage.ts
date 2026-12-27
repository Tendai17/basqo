import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import sharp from "sharp";
import { connect, env, live, local } from "./connection.ts";
import { ensure, Failure } from "./matching.ts";

// Tickets must commit independently so the Edge function can consume them
// while our business transaction is open. A separate pool prevents deadlock.
const issuer = live ? connect() : null;
issuer?.on("error", () =>
  console.error("Storage authorization connection interrupted"),
);
type ObjectRef = { bucket: string; object_key: string };
type Links = {
  post?: string;
  offer?: string;
  order_id?: string;
  message?: string;
  version_key?: string;
};
export async function webp(image: unknown) {
  ensure(
    typeof image === "string" && image.length <= 2700000,
    "Choose an image under 2 MB.",
    400,
  );
  try {
    const img = sharp(Buffer.from(image, "base64"), {
      limitInputPixels: 16000000,
    });
    const info = await img.metadata();
    if (!["jpeg", "png", "webp"].includes(info.format) || (info.pages || 1) > 1)
      throw Error();
    const bytes = await img
      .rotate()
      .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
    if (bytes.length > 3145728) throw Error();
    return bytes;
  } catch {
    throw new Failure("Choose a valid JPEG, PNG or WebP under 2 MB.", 400);
  }
}
async function bridge(
  operation: "upload" | "sign" | "cleanup",
  ref: ObjectRef,
  body?: Buffer,
) {
  ensure(issuer, "Storage unavailable.", 503);
  const { ticket } = (
    await issuer.query(
      "insert into storage_grants(operation,bucket,object_key) values($1,$2,$3) returning ticket",
      [operation, ref.bucket, ref.object_key],
    )
  ).rows[0];
  try {
    const response = await fetch(
      new URL("/functions/v1/basqo-files", env.SUPABASE_URL),
      {
        method: "POST",
        headers: {
          "x-basqo-ticket": ticket,
          "content-type": "application/octet-stream",
        },
        body: body ? new Uint8Array(body) : undefined,
        signal: AbortSignal.timeout(20000),
        redirect: "error",
      },
    );
    if (!response.ok) throw Error();
    const result = await response.json();
    if (operation === "sign") {
      const url = new URL(result.url);
      if (
        url.origin !== env.SUPABASE_URL ||
        url.pathname !==
          "/storage/v1/object/sign/" + ref.bucket + "/" + ref.object_key
      )
        throw Error();
      return url.href;
    }
    if (!result.ok) throw Error();
    return "";
  } catch {
    throw new Failure("Supabase Storage is unavailable. Please retry.", 503);
  }
}
export function storage(c: PoolClient) {
  const uploaded: ObjectRef[] = [];
  async function save(
    owner: string,
    bucket: string,
    bytes: Buffer,
    links: Links = {},
  ) {
    ensure(live || local, "Uploads are disabled here.", 403);
    const id = randomUUID(),
      pdf = bucket === "generated-documents",
      mime = pdf ? "application/pdf" : "image/webp",
      object_key = owner + "/" + id + (pdf ? ".pdf" : ".webp");
    const ref = { bucket, object_key };
    await c.query(
      "insert into public.media_assets(id,owner,bucket,object_key,mime,bytes,post,message,offer,order_id,version_key) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
      [
        id,
        owner,
        bucket,
        object_key,
        mime,
        bytes.length,
        links.post,
        links.message,
        links.offer,
        links.order_id,
        links.version_key,
      ],
    );
    if (local)
      await c.query("insert into fixture_storage values($1,$2)", [id, bytes]);
    else {
      await bridge("upload", ref, bytes);
      uploaded.push(ref);
    }
    return id;
  }
  async function serve(id: string) {
    const ref = (
      await c.query(
        "select bucket,object_key from public.media_assets where id=$1 and not retired",
        [id],
      )
    ).rows[0];
    ensure(ref, "File not found.", 404);
    if (local)
      return (
        await c.query("select data from fixture_storage where id=$1", [id])
      ).rows[0].data as Buffer;
    return new SignedFile(await bridge("sign", ref));
  }
  return {
    save,
    serve,
    abort: async () => {
      await Promise.allSettled(uploaded.map((r) => bridge("cleanup", r)));
    },
  };
}
export class SignedFile {
  constructor(public url: string) {}
}
export async function expireTickets() {
  if (issuer)
    await issuer.query("delete from storage_grants where expires<now()");
}
