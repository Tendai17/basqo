import { intentName, readCookie } from "./tab.ts";
import { createClient, type Session, type User } from "@supabase/supabase-js";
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
import {
  confirmNotice,
  duplicateNotice,
  wrongPortal,
  sideOf,
  allowedReturn,
  type Side,
} from "./src/shared.ts";

export const managed = env.IDENTITY_SOURCE === "supabase";
const unavailable = { google: false, facebook: false, phone: false };
let discovery: Promise<typeof unavailable> | undefined;
let refreshAt = 0;
async function discover() {
  const response = await fetch(
    new URL("/auth/v1/settings", env.SUPABASE_URL!),
    {
      headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY! },
      redirect: "error",
      signal: AbortSignal.timeout(3000),
    },
  );
  if (!response.ok) return unavailable;
  const settings = await response.json();
  return {
    google: settings.external?.google === true,
    facebook: settings.external?.facebook === true,
    phone:
      settings.external?.phone === true && settings.phone_autoconfirm === false,
  };
}
export async function providers() {
  if (!managed) return unavailable;
  if (!discovery || Date.now() >= refreshAt) {
    refreshAt = Date.now() + 30000;
    discovery = discover().catch(() => unavailable);
  }
  return discovery;
}
export function phoneNumber(input: unknown) {
  if (typeof input !== "string" || input.length > 32) return;
  const number = input
    .replace(/[ ()-]/g, "")
    .replace(/^0(7[0-9]{8})$/, "+263$1");
  return /^\+[1-9][0-9]{7,14}$/.test(number) ? number : undefined;
}
function verifiedPhone(user: User) {
  return user.phone_confirmed_at && user.phone
    ? phoneNumber("+" + user.phone.replace(/^\+/, ""))
    : undefined;
}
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
// All managed registration and OAuth flows require PKCE.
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
  oauth?: "google" | "facebook";
  phone?: string;
  signup?: boolean;
  recovery?: boolean;
  resetCode?: string;
  emailSource?: string;
  email?: string;
};
function remember(
  r: Request,
  res: Response,
  side: Side,
  next: unknown,
  rest: Partial<Intent>,
) {
  res.cookie(
    intentName(r),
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
      path: "/api",
    },
  );
}
function readIntent(r: Request): Intent | undefined {
  const current = readCookie(r, intentName(r));
  // Email links may open in a new tab. Only accept a unique pending email
  // challenge, never another tab's social login, SMS or exchanged reset code.
  const candidates = current
    ? [[intentName(r), current]]
    : r.body?.code && r.path === "/auth/callback"
      ? (r.headers.cookie ?? "")
          .split(/;\s*/)
          .filter((pair) => /^bq_intent_[a-f0-9-]{36}=/.test(pair))
          .map((pair) => pair.split("="))
      : [];
  const valid: Intent[] = [];
  for (const [name, blob] of candidates) {
    try {
      const value: Intent = unseal(blob, "intent");
      if (
        value.expires > Date.now() &&
        sideOf(value.side) &&
        (current ||
          (value.email && value.verifier && !value.oauth && !value.resetCode))
      )
        valid.push(current ? value : { ...value, emailSource: name });
    } catch {
      continue;
    }
  }
  return valid.length === 1 ? valid[0] : undefined;
}
const opaque = (s: Session, id: string) =>
  seal({ access_token: s.access_token, refresh_token: s.refresh_token }, id);
export class IdentityFailure extends Error {}
const denied = "Sign-in failed. Check your details or start again.";
function deliveryError(error: { code?: string; status?: number } | null) {
  if (
    !error ||
    ["user_already_exists", "email_exists", "user_not_found"].includes(
      error.code || "",
    )
  )
    return;
  if (error.code === "weak_password")
    throw new IdentityFailure("Choose a stronger password.");
  if (error.status === 429)
    throw new IdentityFailure(
      "Too many requests. Please wait before trying again.",
    );
  if (error.code === "email_address_not_authorized")
    throw new IdentityFailure(
      "Email delivery is not configured for public registration yet. Please try again later.",
    );
  if (error.code === "email_address_invalid")
    throw new IdentityFailure("Check your email address.");
  throw new IdentityFailure(
    "Basqo could not send the email. Please try again later or contact support.",
  );
}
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
  // A successful link exchange in a new tab must also retire the original
  // email challenge, so it cannot interfere with the next confirmation.
  function clearIntent() {
    res.clearCookie(intentName(r), { path: "/api" });
    if (
      (resource === "callback" || resource === "reset") &&
      intent?.emailSource
    )
      res.clearCookie(intent.emailSource, { path: "/api" });
  }
  const registering =
    resource === "join" ||
    (["phone", "google", "facebook"].includes(resource) && b.signup === true);
  if (registering && b.confirmed !== true)
    throw new IdentityFailure(confirmNotice);
  const linkReset = resource === "reset" && b.fromLink === true;
  const side =
    linkReset ||
    ["callback", "phone-verify", "verify", "resend"].includes(resource)
      ? intent?.side
      : sideOf(b.side);
  if (!side)
    throw new IdentityFailure(
      "Choose a side again. Your sign-in request expired.",
    );
  const next = allowedReturn(
    side,
    ["callback", "phone-verify", "verify"].includes(resource)
      ? intent?.next
      : b.next,
  );
  const { auth, verifier } = sdk(
    resource === "callback" || linkReset ? intent?.verifier : undefined,
  );
  const redirectTo = origin + "/auth/callback";
  let session: Session | null = null;
  if (resource === "phone") {
    if (!(await providers()).phone)
      throw new IdentityFailure("Phone sign-in is unavailable.");
    const phone = phoneNumber(b.phone);
    if (!phone)
      throw new IdentityFailure(
        "Enter a mobile number with its country code, for example +263 77 123 4567.",
      );
    const signup = b.signup === true;
    const { error } = await auth.signInWithOtp({
      phone,
      options: { shouldCreateUser: signup, channel: "sms" },
    });
    if (
      error &&
      !["user_not_found", "otp_disabled", "signup_disabled"].includes(
        error.code || "",
      )
    )
      throw new IdentityFailure(
        error.status === 429
          ? "Wait before requesting another code."
          : "Could not send a text. Check your number and try again later.",
      );
    remember(r, res, side, next, {
      phone,
      signup,
      expires: Date.now() + 600000,
    });
    return { sent: true };
  }
  if (resource === "google" || resource === "facebook") {
    if (!(await providers())[resource])
      throw new IdentityFailure("This sign-in method is unavailable.");
    const { data, error } = await auth.signInWithOAuth({
      provider: resource,
      options: {
        redirectTo,
        skipBrowserRedirect: true,
        scopes: resource === "facebook" ? "email" : undefined,
      },
    });
    if (
      error ||
      !data.url ||
      !verifier() ||
      new URL(data.url).origin !== new URL(env.SUPABASE_URL!).origin
    )
      throw new IdentityFailure("This sign-in method is unavailable.");
    remember(r, res, side, next, {
      oauth: resource,
      signup: registering,
      verifier: verifier(),
    });
    return { external: data.url };
  }
  if (resource === "phone-verify") {
    if (!intent?.phone || !(await providers()).phone)
      throw new IdentityFailure("Request a new text code.");
    const token = z
      .string()
      .trim()
      .regex(/^\d{6,10}$/)
      .parse(b.code);
    session = (
      await auth.verifyOtp({ phone: intent.phone, token, type: "sms" })
    ).data.session;
    if (!session)
      throw new IdentityFailure(
        "Invalid or expired text code. Try again or request another code.",
      );
  } else if (resource === "callback") {
    if (!intent?.verifier)
      throw new IdentityFailure(
        "This link expired or belongs to another browser. Try signing in or request a new link.",
      );
    const code = z.string().min(1).max(1024).parse(b.code);
    if (intent.recovery) {
      remember(r, res, side, next, {
        ...intent,
        resetCode: code,
        expires: Math.min(intent.expires, Date.now() + 300000),
      });
      return { resetSide: side };
    }
    session = (await auth.exchangeCodeForSession(code)).data.session;
  } else {
    const email = z
      .string()
      .trim()
      .max(254)
      .pipe(z.email({ pattern: z.regexes.html5Email }))
      .parse(
        linkReset || ["resend", "verify"].includes(resource)
          ? intent?.email
          : b.email,
      )
      .toLowerCase();
    if (intent?.recovery && (resource === "verify" || resource === "resend"))
      throw new IdentityFailure("Start a new email confirmation.");
    if (resource === "recover") {
      const { error } = await auth.resetPasswordForEmail(email, { redirectTo });
      deliveryError(error);
      remember(r, res, side, next, {
        email,
        verifier: verifier(),
        recovery: true,
      });
      return { sent: true };
    }
    if (resource === "reset") {
      const password = z.string().min(10).max(128).parse(b.password);
      if (
        linkReset &&
        (!intent?.resetCode || !intent.recovery || !intent.verifier)
      )
        throw new IdentityFailure("Request a new reset link.");
      const { data, error } = linkReset
        ? await auth.exchangeCodeForSession(intent!.resetCode!)
        : await auth.verifyOtp({
            type: "recovery",
            email,
            token: z.string().trim().min(6).max(12).parse(b.code),
          });
      if (
        error ||
        !data.user ||
        !data.session ||
        data.user.email?.toLowerCase() !== email
      )
        throw new IdentityFailure("Invalid or expired recovery link or code.");
      if ((await auth.updateUser({ password })).error)
        throw new IdentityFailure(
          "Cannot update this password. Request another code.",
        );
      await auth.signOut({ scope: "global" });
      clearIntent();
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
      const { error } = await auth.resend({
        email,
        type: "signup",
        options: { emailRedirectTo: redirectTo },
      });
      deliveryError(error);
      remember(r, res, side, intent?.next, { email, verifier: verifier() });
      return { sent: true };
    } else {
      const password = z.string().min(10).max(128).parse(b.password);
      if (resource === "join") {
        // Serialize the check and reservation before sending a signup to Auth.
        await c.query("select pg_advisory_xact_lock(hashtextextended($1,41))", [
          email,
        ]);
        if (
          (await c.query("select 1 from accounts where email=$1", [email]))
            .rowCount
        )
          throw new IdentityFailure(duplicateNotice);
        const result = await auth.signUp({
          email,
          password,
          options: { emailRedirectTo: redirectTo },
        });
        deliveryError(result.error);
        session = result.data.session;
        if (session) {
          await auth.signOut({ scope: "local" });
          throw new IdentityFailure(
            "Email verification is required. Contact support.",
          );
        }
        // Persist the first selection against the real subject before email
        // confirmation. Obfuscated duplicate sign-ups have no identities.
        const signed = result.data.user;
        if (!signed?.identities?.length || signed.email_confirmed_at)
          throw new IdentityFailure(duplicateNotice);
        await c.query(
          "insert into registration_roles(subject,side) values($1,$2) on conflict do nothing",
          [signed.id, side],
        );
        const reserved = await c.query(
          "select side from registration_roles where subject=$1",
          [signed.id],
        );
        if (reserved.rows[0]?.side !== side)
          throw new IdentityFailure(duplicateNotice);
        remember(r, res, side, next, { email, verifier: verifier() });
        return { sent: true };
      } else if (resource === "login") {
        session = (await auth.signInWithPassword({ email, password })).data
          .session;
      } else throw new IdentityFailure(denied);
    }
  }
  if (!session)
    throw new IdentityFailure(
      resource === "callback" || resource === "verify"
        ? "This link or code is invalid or expired. Try signing in if you already confirmed your email."
        : denied,
    );
  const {
    data: { user },
  } = await auth.getUser(session.access_token);
  if (!user || user.id !== session.user.id) throw new IdentityFailure(denied);
  const sms = resource === "phone-verify";
  const phone = verifiedPhone(user) ?? null;
  const email = user.email_confirmed_at
    ? user.email?.trim().toLowerCase() || null
    : null;
  if (
    sms
      ? !phone || phone !== intent?.phone
      : !email ||
        (resource === "callback" && intent?.email && email !== intent.email) ||
        (resource === "callback" &&
          intent?.oauth &&
          !user.identities?.some((i) => i.provider === intent.oauth))
  ) {
    await auth.signOut({ scope: "local" });
    throw new IdentityFailure(
      sms
        ? denied
        : "A verified email from the selected sign-in method is required.",
    );
  }
  // Only a verified identity may consume a server-recorded registration.
  // Login and recovery alone cannot create a membership.
  const pending = (
    await c.query("select side from registration_roles where subject=$1", [
      user.id,
    ])
  ).rows[0];
  const social = resource === "callback" && !!intent?.oauth;
  const selected =
    pending?.side ?? ((social || sms) && intent?.signup ? side : undefined);
  if (selected && selected === side)
    await c.query(
      "insert into accounts(auth_subject,email,phone,name,verified,marketplace_role,preferred_portal) values($1,$2,$4,'Basqo member',true,$3,$3) on conflict do nothing",
      [user.id, email, selected, phone],
    );
  const account = (
    await c.query(
      "select id,role,mfa,marketplace_role from accounts where auth_subject=$1 and active and (email=$2 or phone=$3) for update",
      [user.id, email, phone],
    )
  ).rows[0];
  const registered = account?.marketplace_role || pending?.side;
  // Only a verified linked social identity can take its existing account
  // to the original portal. Never adopt a role from the callback URL.
  const destination = social && account ? account.marketplace_role : side;
  if (registered && registered !== destination) {
    await auth.signOut({ scope: "local" });
    clearIntent();
    throw new IdentityFailure(wrongPortal(registered));
  }
  if (!account) {
    clearIntent();
    await auth.signOut({ scope: "local" });
    throw new IdentityFailure(
      social && !intent?.signup
        ? "No linked Basqo account found. Choose Join free to confirm your account type."
        : "This identity requires account review. Use your original registration or contact support.",
    );
  }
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
  clearIntent();
  return { side: destination, next: destination === side ? next : "" };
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
      "select auth_subject,auth_tokens,a.email,a.phone from sessions s join accounts a on a.id=s.uid where s.id=$1 and expires>now() and active and (role is null or (s.staff and a.mfa is not null)) for update of s",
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
    !data.user ||
    data.user.id !== row.auth_subject ||
    (row.email
      ? data.user.email?.trim().toLowerCase() !== row.email ||
        !data.user.email_confirmed_at
      : !row.phone || verifiedPhone(data.user) !== row.phone)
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

export async function changePassword(
  c: PoolClient,
  uid: string,
  email: string,
  body: unknown,
) {
  const { current, password } = z
    .object({
      current: z.string().min(1).max(128),
      password: z.string().min(10).max(128),
    })
    .parse(body);
  const { auth } = sdk();
  const { data, error } = await auth.signInWithPassword({
    email,
    password: current,
  });
  if (
    error ||
    !data.user?.email_confirmed_at ||
    !(
      await c.query(
        "select 1 from accounts where id=$1 and auth_subject=$2 and active",
        [uid, data.user.id],
      )
    ).rowCount
  )
    throw new IdentityFailure("Check your current password.");
  if ((await auth.updateUser({ password })).error) {
    await auth.signOut({ scope: "local" });
    throw new IdentityFailure("Use a different, strong password.");
  }
  await auth.signOut({ scope: "global" });
  await c.query("delete from sessions where uid=$1", [uid]);
  await c.query("delete from push_devices where uid=$1", [uid]);
  return { ok: true };
}
