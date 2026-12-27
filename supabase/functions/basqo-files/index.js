// Express checks ownership and emits one server-side ticket for one object.
// Browser roles cannot mint or redeem these tickets through the Data API.
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
const client = createClient(
  Deno.env.get("SUPABASE_URL"),
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
  { auth: { persistSession: false, autoRefreshToken: false } },
);
Deno.serve(async (req) => {
  const denied = new Response(null, { status: 403 });
  if (req.method !== "POST") return denied;
  const proof = req.headers.get("x-basqo-ticket");
  if (!proof || !/^[a-f0-9-]{36}$/.test(proof)) return denied;
  try {
    const { data, error } = await client
      .rpc("redeem_basqo_ticket", { proof })
      .single();
    if (error || !data) return denied;
    const { operation, bucket, object_key: key } = data;
    const storage = client.storage.from(bucket);
    if (operation === "upload") {
      const pdf = bucket === "generated-documents";
      const bytes = new Uint8Array(await req.arrayBuffer());
      if (!bytes.length || bytes.length > (pdf ? 8388608 : 3145728))
        return denied;
      const marker = new TextDecoder().decode(bytes.slice(0, 12));
      if (
        pdf
          ? !marker.startsWith("%PDF-")
          : !(marker.startsWith("RIFF") && marker.endsWith("WEBP"))
      )
        return denied;
      const result = await storage.upload(key, bytes, {
        contentType: pdf ? "application/pdf" : "image/webp",
        upsert: false,
        cacheControl: "0",
      });
      if (result.error) throw Error();
      return Response.json({ ok: true });
    }
    if (operation === "sign") {
      const result = await storage.createSignedUrl(key, 60);
      if (result.error) throw Error();
      return Response.json(
        { url: result.data.signedUrl },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    if (operation === "cleanup") {
      if ((await storage.remove([key])).error) throw Error();
      return Response.json({ ok: true });
    }
    return denied;
  } catch {
    return new Response(null, { status: 502 });
  }
});
