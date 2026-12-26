import { createClient, type Session } from "@supabase/supabase-js";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { verify } from "otplib";
import type { Request, Response } from "express";
import { env, local, privateStage } from "./connection.ts";
import { sideOf, allowedReturn, type Side } from "./src/shared.ts";

export const managed = env.IDENTITY_SOURCE === "supabase";
export const google = managed && env.GOOGLE_ENABLED === "true";
if (
  managed &&
  (privateStage ||
    local ||
    !env.SUPABASE_URL?.startsWith("https://") ||
    !env.SUPABASE_PUBLISHABLE_KEY ||
    !env.SESSION_KEY ||
    env.SESSION_KEY.length < 32)
)
  throw Error(
    "Supabase identity requires a separate HTTPS environment and publishable key.",
  );
const key = () => createHash("sha256").update(env.SESSION_KEY!).digest();
function seal(value: unknown, purpose: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(purpose));
  return Buffer.concat([
    iv,
    cipher.update(JSON.stringify(value)),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64url");
}
function unseal(blob: string, purpose: string) {
  const b = Buffer.from(blob, "base64url");
  const d = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
  d.setAAD(Buffer.from(purpose));
  d.setAuthTag(b.subarray(-16));
  return JSON.parse(
    Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString(),
  );
}
function sdk(verifier = "") {
  const values = new Map<string, string>();
  if (verifier) values.set("basqo-code-verifier", verifier);
  const { auth } = createClient(
    env.SUPABASE_URL!,
    env.SUPABASE_PUBLISHABLE_KEY!,
    {
      auth: {
        flowType: "pkce",
        autoRefreshToken: false,
        persistSession: true,
        detectSessionInUrl: false,
        storageKey: "basqo",
        storage: {
          getItem: (k) => values.get(k) ?? null,
          setItem: (k, v) => {
            values.set(k, v);
          },
          removeItem: (k) => {
            values.delete(k);
          },
        },
      },
    },
  );
  return { auth, verifier: () => values.get("basqo-code-verifier") };
}
type Intent = {
  side: Side;
  next: string;
  expires: number;
  verifier?: string;
  email?: string;
};
function remember(
  res: Response,
  side: Side,
  next: unknown,
  rest: Partial<Intent>,
) {
  res.cookie(
    "bq_intent",
    seal(
      {
        side,
        next: allowedReturn(side, next),
        expires: Date.now() + 1200000,
        ...rest,
      },
      "intent",
    ),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: true,
      maxAge: 1200000,
      path: "/",
    },
  );
}
function readIntent(r: Request): Intent | undefined {
  try {
    const value = unseal(
      r.headers.cookie?.match(/(?:^|; )bq_intent=([\w-]+)/)?.[1] || "",
      "intent",
    );
    if (value.expires > Date.now() && sideOf(value.side)) return value;
  } catch {
    return;
  }
}
const opaque = (s: Session, id: string) =>
  seal({ access_token: s.access_token, refresh_token: s.refresh_token }, id);
export class IdentityFailure extends Error {}
const denied = "Sign-in failed. Check your details or start again.";
export async function authenticate(
  c: PoolClient,
  r: Request,
  res: Response,
  resource: string,
  origin: string,
  login: (uid: string, staff?: boolean, session?: Session) => Promise<unknown>,
) {
  const b = r.body,
    intent = readIntent(r);
  const side = ["callback", "verify", "resend"].includes(resource)
    ? intent?.side
    : sideOf(b.side);
  if (!side)
    throw new IdentityFailure(
      "Choose a side again. Your sign-in request expired.",
    );
  const next = allowedReturn(
    side,
    ["callback", "verify"].includes(resource) ? intent?.next : b.next,
  );
  const { auth, verifier } = sdk(
    resource === "callback" ? intent?.verifier : undefined,
  );
  const redirectTo = origin + "/auth/callback";
  let session: Session | null = null;
  if (resource === "google") {
    if (!google) throw new IdentityFailure("Google sign-in is not configured.");
    const { data, error } = await auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo, skipBrowserRedirect: true },
    });
    if (
      error ||
      !data.url ||
      !verifier() ||
      new URL(data.url).origin !== new URL(env.SUPABASE_URL!).origin
    )
      throw new IdentityFailure("Google sign-in is unavailable.");
    remember(res, side, next, { verifier: verifier() });
    return { external: data.url };
  }
  if (resource === "callback") {
    if (!intent?.verifier)
      throw new IdentityFailure(
        "Google sign-in expired. Start again in the same browser.",
      );
    session = (
      await auth.exchangeCodeForSession(
        z.string().min(1).max(2048).parse(b.code),
      )
    ).data.session;
  } else {
    const email = z
      .email()
      .max(254)
      .parse(["resend", "verify"].includes(resource) ? intent?.email : b.email)
      .toLowerCase();
    if (resource === "recover") {
      await auth.resetPasswordForEmail(email);
      return { sent: true };
    }
    if (resource === "reset") {
      const password = z.string().min(10).max(128).parse(b.password);
      const { data, error } = await auth.verifyOtp({
        type: "recovery",
        email,
        token: z.string().trim().min(6).max(12).parse(b.code),
      });
      if (error || !data.user)
        throw new IdentityFailure("Invalid or expired recovery code.");
      if ((await auth.updateUser({ password })).error)
        throw new IdentityFailure(
          "Cannot update this password. Request another code.",
        );
      await auth.signOut({ scope: "global" });
      await c.query(
        "delete from sessions where uid in (select id from accounts where auth_subject=$1)",
        [data.user.id],
      );
      return { sent: true };
    }
    if (resource === "verify") {
      session = (
        await auth.verifyOtp({
          email,
          type: "signup",
          token: z.string().trim().min(6).max(12).parse(b.code),
        })
      ).data.session;
    } else if (resource === "resend") {
      await auth.resend({ email, type: "signup" });
      return { sent: true };
    } else {
      const password = z.string().min(10).max(128).parse(b.password);
      if (resource === "join") {
        const result = await auth.signUp({ email, password });
        if (result.data.session) {
          await auth.signOut();
          throw new IdentityFailure("Enable email confirmation before signup.");
        }
        if (
          result.error &&
          ["weak_password", "over_email_send_rate_limit"].includes(
            result.error.code || "",
          )
        )
          throw new IdentityFailure(
            "Use a stronger password or wait before retrying.",
          );
        remember(res, side, next, { email });
        return { sent: true };
      }
      if (resource !== "login") throw new IdentityFailure(denied);
      session = (await auth.signInWithPassword({ email, password })).data
        .session;
    }
  }
  if (!session) throw new IdentityFailure(denied);
  const {
    data: { user },
  } = await auth.getUser(session.access_token);
  if (!user?.email_confirmed_at || !user.email)
    throw new IdentityFailure(denied);
  const email = user.email.toLowerCase();
  // Never attach a subject to a legacy row via email. Collision handling is manual.
  await c.query(
    "insert into accounts(auth_subject,email,name,verified) values($1,$2,'Basqo member',true) on conflict do nothing",
    [user.id, email],
  );
  const account = (
    await c.query(
      "select id,role,mfa from accounts where auth_subject=$1 and active and email=$2 for update",
      [user.id, email],
    )
  ).rows[0];
  if (!account)
    throw new IdentityFailure("This identity requires account review.");
  if (account.role) {
    if (
      resource !== "login" ||
      !account.mfa ||
      typeof b.otp !== "string" ||
      !/^\d{6}$/.test(b.otp) ||
      !(await verify({ secret: account.mfa, token: b.otp })).valid
    ) {
      await auth.signOut({ scope: "local" });
      throw new IdentityFailure(
        "Staff must use email sign-in with an authenticator code.",
      );
    }
  }
  await login(account.id, !!account.role, session);
  res.clearCookie("bq_intent", { path: "/" });
  return { side, next };
}
export async function attachSession(
  c: PoolClient,
  id: string,
  session: Session,
) {
  await c.query("update sessions set auth_tokens=$1 where id=$2", [
    opaque(session, id),
    id,
  ]);
}
export async function checkSession(
  c: PoolClient,
  id: string,
  logout?: "global" | "local",
) {
  const row = (
    await c.query(
      "select auth_subject,auth_tokens from sessions s join accounts a on a.id=s.uid where s.id=$1 and expires>now() and active and (role is null or (s.staff and a.mfa is not null)) for update of s",
      [id],
    )
  ).rows[0];
  if (!row?.auth_subject || !row.auth_tokens) return false;
  const { auth } = sdk();
  const tokens = unseal(row.auth_tokens, id);
  const { data, error } = await auth.setSession(tokens);
  if (
    error ||
    !data.session ||
    data.user?.id !== row.auth_subject ||
    !data.user?.email_confirmed_at
  )
    return false;
  if (logout) {
    const result = await auth.signOut({ scope: logout });
    if (result.error)
      throw new IdentityFailure(
        "Could not finish sign-out. Retry when connected.",
      );
  } else if (data.session.refresh_token !== tokens.refresh_token)
    await attachSession(c, id, data.session);
  return true;
}
