import { manage, retention } from "./listings.ts";
import { readFileSync } from "node:fs";
import { publishPlan, proposePlan } from "./planning.ts";
import { dates, minute, stamp, fixed, closingLimit } from "./src/schedule.ts";
import { free, fitsHours } from "./src/quick.ts";
import { tab, sessionToken, intentName } from "./tab.ts";
import {
  managed,
  providers,
  phoneNumber,
  authenticate,
  attachSession,
  checkSession,
  changePassword,
  IdentityFailure,
} from "./identity.ts";
import type { Session } from "@supabase/supabase-js";
import {
  finishProfile,
  publicProvider,
  draft,
  skillsField,
} from "./profiles.ts";
import {
  confirmNotice,
  duplicateNotice,
  sideOf,
  wrongPortal,
} from "./src/shared.ts";
import express, { type Request, type Response } from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { randomBytes, createHmac, timingSafeEqual } from "node:crypto";
import { resolve } from "node:path";
import { z } from "zod";
import argon from "argon2";
import { verify } from "otplib";

import { storage, webp, SignedFile, expireTickets } from "./storage.ts";
import { connect, env, local, live, privateStage } from "./connection.ts";
import { transition, type Terms } from "./src/shared.ts";
import { documentPDF } from "./pdf.ts";
const port = Number(env.PORT || 3000),
  origin = env.ORIGIN || env.RENDER_EXTERNAL_URL || "http://localhost:" + port;
if (
  !env.SESSION_KEY ||
  env.SESSION_KEY.length < 32 ||
  (!local &&
    (!origin.startsWith("https://") ||
      new URL(origin).origin !== origin ||
      (live
        ? !managed || env.ISOLATED_STAGING !== "false"
        : !privateStage || (env.STAGING_ACCESS_KEY?.length || 0) < 32)))
)
  throw Error(
    "Configure live Supabase Auth or isolated private staging, HTTPS and a session key",
  );
const pool = connect(),
  app = express();
const digest = (s: string) =>
  createHmac("sha256", env.SESSION_KEY!).update(s).digest("hex");
const token = () => randomBytes(32).toString("hex");
const sid = (r: Request) => digest(sessionToken(r) ?? "");
const cookie = (r: Response, value: string) =>
  r.cookie("bq_" + tab(r.req), value, {
    httpOnly: true,
    secure: origin.startsWith("https"),
    sameSite: "lax",
    path: "/api",
    // The selector lives only for the tab. Discard unreferenced cookies on browser exit.
    ...(value ? {} : { maxAge: 0 }),
  });
const text = z.string().trim().min(1).max(160),
  long = text.max(6000).or(z.string().trim().min(1).max(6000)),
  optional = z.string().trim().max(1000).default("");
const amount = z.coerce
  .number()
  .positive()
  .max(1000000)
  .transform((v) => Math.round(v * 100))
  .pipe(z.number().int().positive());
const mode = z.enum(["Remote", "On-site"]),
  id = z.uuid();
const terms = z.object({
  title: text,
  scope: long,
  category: text,
  area: text,
  mode,
  skills: skillsField,
  delivery: text,
  start: optional,
  duration: z.coerce.number().int().min(1).max(5256000).default(60),
  flexibility: optional,
  cents: amount,
  revisions: z.coerce.number().int().min(0).max(20),
  exclusions: optional,
  packages: z
    .array(z.object({ title: text, scope: long, cents: amount }))
    .max(2)
    .optional(),
});
import {
  engine,
  preferences,
  point,
  ensure,
  Failure,
  tick,
} from "./matching.ts";
import { pushKey, subscription, sendAlerts } from "./alerts.ts";
app.set("trust proxy", Number(env.TRUST_PROXY || 0));
app.use(
  helmet({
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    contentSecurityPolicy: {
      directives: {
        // Private downloads now fetch signed files instead of navigating to them.
        "connect-src": ["'self'", ...(live ? [env.SUPABASE_URL!] : [])],
        "img-src": [
          "'self'",
          "data:",
          "blob:",
          "https://tile.openstreetmap.org",
          ...(live ? [env.SUPABASE_URL!] : []),
        ],
        "upgrade-insecure-requests": origin.startsWith("https") ? [] : null,
      },
    },
  }),
  (_r, res, next) => {
    if (!live) res.set("X-Robots-Tag", "noindex");
    next();
  },
);
app.get("/healthz", (_r, res) => res.send("ok"));
app.get("/readyz", async (_r, res) => {
  await pool.query("select id,marketplace_role from accounts limit 1");
  if (live) {
    const check = await pool.query(
      "select value->>'project' ref from platform_settings where key='deployment'",
    );
    ensure(
      check.rows[0]?.ref === new URL(env.SUPABASE_URL!).hostname.split(".")[0],
      "Connection unavailable",
      503,
    );
    res.set("X-Basqo-Project", check.rows[0].ref);
  }
  res.send("ready");
});
// Only Render health checks are public on the separate staging deployment.
if (privateStage) {
  const expected = Buffer.from(
    digest(
      "Basic " +
        Buffer.from("basqo:" + env.STAGING_ACCESS_KEY).toString("base64"),
    ),
  );
  app.use(
    rateLimit({ windowMs: 60000, limit: 20, skipSuccessfulRequests: true }),
    (r, res, next) => {
      res.set("Cache-Control", "private,no-store");
      if (
        !timingSafeEqual(
          Buffer.from(digest(r.get("authorization") || "")),
          expected,
        )
      ) {
        res.set(
          "WWW-Authenticate",
          'Basic realm="Basqo staging", charset="UTF-8"',
        );
        res
          .status(401)
          .send(
            "Private staging. Use the access key in your Render environment.",
          );
        return;
      }
      next();
    },
  );
}
app.use(
  "/api",
  (r, res, next) => {
    res.set("Cache-Control", "private,no-store");
    if (
      (r.method === "POST" || r.headers["x-basqo-tab"] !== undefined) &&
      !tab(r)
    ) {
      res
        .status(400)
        .json({ error: "Reload Basqo to start a new tab session." });
      return;
    }
    next();
  },
  rateLimit({
    windowMs: 60000,
    limit: local && env.TEST_DB === "1" ? 900 : 300,
  }),
  express.json({ limit: "3mb" }),
);
app.use(
  "/api/auth",
  rateLimit({
    windowMs: 60000,
    limit: local && env.TEST_DB === "1" ? 100 : 25,
  }),
);
const slowDown = { error: "Wait before requesting another text code." };
app.post(
  "/api/auth/phone",
  rateLimit({ windowMs: 600000, limit: 5, message: slowDown }),
  rateLimit({
    windowMs: 60000,
    limit: 1,
    message: slowDown,
    keyGenerator: (r) => digest(phoneNumber(r.body?.phone) || "invalid"),
    skip: (r) => !phoneNumber(r.body?.phone),
  }),
);
const streams = new Map<Response, string>();
app.get("/api/events", async (r, res) => {
  if (managed) {
    const c = await pool.connect();
    try {
      await c.query("begin");
      const valid = await checkSession(c, sid(r));
      await c.query("commit");
      if (!valid) return res.sendStatus(401);
    } catch (e) {
      await c.query("rollback");
      throw e;
    } finally {
      c.release();
    }
  }
  const user = (
    await pool.query(
      "select uid from sessions s join accounts a on a.id=s.uid where s.id=$1 and expires>now() and a.active",
      [sid(r)],
    )
  ).rows[0];
  if (!user) return res.sendStatus(401);
  res.set({ "Content-Type": "text/event-stream", "X-Accel-Buffering": "no" });
  res.flushHeaders();
  streams.set(res, user.uid);
  const timer = setInterval(async () => {
    try {
      const ok = await pool.query(
        "select 1 from sessions s join accounts a on a.id=s.uid where s.id=$1 and expires>now() and active",
        [sid(r)],
      );
      if (!ok.rowCount) return res.end();
      res.write(": ping\n\n");
    } catch {
      res.end();
    }
  }, 20000);
  res.on("close", () => {
    clearInterval(timer);
    streams.delete(res);
  });
});
function signal(uid: string) {
  for (const [res, u] of streams) if (uid === u) res.write("data: refresh\n\n");
}
app.use("/api", async (r, res) => {
  const c = await pool.connect(),
    changes = new Set<string>();
  const rows = async (sql: string, ...args: unknown[]) =>
    (await c.query(sql, args)).rows;
  const one = async (sql: string, ...args: unknown[]) =>
    (await rows(sql, ...args))[0];
  const notify = async (uid: string, body: string, path: string) => {
    await rows(
      "insert into notices(uid,body,path) values($1,$2,$3)",
      uid,
      body,
      path,
    );
    changes.add(uid);
  };
  const q = engine(c, changes);
  const media = storage(c);
  let committed = false;
  const path = r.path.slice(1),
    [route, resource] = path.split("/"),
    write = r.method === "POST",
    b = r.body ?? {},
    session = sid(r);
  const run = async () => {
    ensure(write || r.method === "GET", "Unsupported method", 405);
    if (write)
      ensure(
        r.headers.origin === origin && r.headers["x-basqo"] === "1",
        "Reload from the original site.",
        403,
      );
    const me = await one(
      "select a.id,email,a.phone,name,verified,client,provider,onboarding,marketplace_role,available,case when s.staff then role end as role from sessions s join accounts a on a.id=s.uid where s.id=$1 and s.expires>now() and active",
      session,
    );
    const uid = me?.id;
    const login = async (user: string, staff = false, identity?: Session) => {
      const key = token();
      await rows("delete from sessions where id=$1", session);
      await rows(
        "insert into sessions(id,uid,device,staff) values($1,$2,$3,$4)",
        digest(key),
        user,
        (r.headers["user-agent"] || "").slice(0, 150),
        staff,
      );
      if (identity) await attachSession(c, digest(key), identity);
      cookie(res, key);
      return { ok: true };
    };
    const sendCode = async (user: string, email: string, purpose: string) => {
      const code = token();
      await rows(
        "insert into tokens(id,uid,purpose) values($1,$2,$3) on conflict(uid,purpose) do update set id=excluded.id, expires=excluded.expires",
        digest(code),
        user,
        purpose,
      );
      return {
        sent: true,
        code:
          (local && (purpose === "verify" || env.TEST_DB === "1")) ||
          (privateStage &&
            purpose === "verify" &&
            email.endsWith("@example.org"))
            ? code
            : undefined,
      };
    };
    if (
      write &&
      [
        "marketplace_role",
        "marketplaceRole",
        "role",
        "preferred_portal",
        "auth_subject",
      ].some((k) => k in Object(b))
    )
      throw new Failure("Account type is permanent.", 403);
    if (write && path === "auth/password" && managed) {
      ensure(uid && me.verified, "Please sign in.", 401);
      ensure(me.email, "Password changes require an email account.", 403);
      const result = await changePassword(c, uid, me.email, b);
      cookie(res, "");
      return result;
    }
    if (write && route === "auth") {
      if (
        uid &&
        resource !== "logout" &&
        (managed || !["verify", "resend"].includes(resource))
      )
        throw new Failure("Sign out before using another account.", 403);
      if (managed && resource !== "logout") {
        ensure(path === "auth/" + resource, "Unknown sign-in method.");
        return authenticate(c, r, res, resource, origin, login);
      }
      if (resource === "logout")
        res.clearCookie(intentName(r), { path: "/api" });
      if (resource === "logout") {
        await rows(
          "delete from sessions where id=$1 or ($2 and uid=$3)",
          session,
          b.all === true,
          uid,
        );
        if (uid)
          await rows(
            "delete from push_devices where uid=$1 and ($2 or endpoint=$3)",
            uid,
            b.all === true,
            typeof b.endpoint === "string" ? b.endpoint : "",
          );
        cookie(res, "");
        return {};
      }
      if (resource === "verify" || resource === "reset") {
        const t = await one(
          "delete from tokens where id=$1 and purpose=$2 and expires>now() returning uid",
          digest(text.parse(b.code)),
          resource,
        );
        ensure(t, "Invalid or expired code.");
        if (resource === "reset") {
          await rows(
            "update accounts set hash=$1 where id=$2",
            await argon.hash(z.string().min(10).max(128).parse(b.password)),
            t.uid,
          );
          await rows("delete from sessions where uid=$1", t.uid);
          return {};
        }
        ensure(uid === t.uid, "Sign in to this account first.", 403);
        await rows("update accounts set verified=true where id=$1", uid);
        return login(uid);
      }
      if (resource === "resend" && uid && !me.verified)
        return sendCode(uid, me.email, "verify");
      const email = z
        .string()
        .trim()
        .max(254)
        .pipe(z.email())
        .parse(b.email)
        .toLowerCase();
      if (privateStage) {
        ensure(
          email.endsWith("@example.org"),
          "Private staging accepts @example.org addresses only.",
          400,
        );
        ensure(
          resource !== "recover",
          "Email recovery is disabled on private staging.",
          403,
        );
      }
      const account = await one(
        "select * from accounts where email=$1 and active",
        email,
      );
      if (resource === "recover")
        return account ? sendCode(account.id, email, "reset") : { sent: true };
      const pass = z.string().min(10).max(128).parse(b.password);
      if (resource === "join") {
        const side = z.enum(["client", "provider"]).parse(b.side);
        ensure(b.confirmed === true, confirmNotice, 400);
        const user = await one(
          "insert into accounts(name,email,hash,marketplace_role,preferred_portal) values($1,$2,$3,$4,$4) on conflict do nothing returning id",
          text.parse(b.name ?? "Basqo member"),
          email,
          await argon.hash(pass),
          side,
        );
        ensure(user, duplicateNotice, 409);
        await login(user.id);
        return sendCode(user.id, email, "verify");
      }
      ensure(
        resource === "login" &&
          account &&
          (await argon.verify(account.hash, pass)),
        "Check your email and password.",
        401,
      );
      const loginSide = z.enum(["client", "provider"]).parse(b.side);
      if (account.marketplace_role && account.marketplace_role !== loginSide)
        throw new Failure(wrongPortal(account.marketplace_role), 403);
      if (account.role)
        ensure(
          /^\d{6}$/.test(b.otp) &&
            account.mfa &&
            (await verify({ secret: account.mfa, token: String(b.otp || "") }))
              .valid,
          "Enter your authenticator code.",
          403,
        );
      return login(account.id, !!account.role);
    }
    if (
      write &&
      ["separate", "claim", "role", "switch", "portal"].includes(route)
    )
      throw new Failure("Account type is permanent.", 403);
    if (uid)
      await rows("select set_config('basqo.listing_actor',$1,true)", uid);
    if (write && path === "listings") {
      ensure(
        uid && me.verified && me.marketplace_role,
        "Sign in to manage listings.",
        403,
      );
      return manage(c, uid, me.marketplace_role, b, changes);
    }
    if (write && path === "hide-offer") {
      ensure(
        uid && me.marketplace_role === "provider",
        "Only your own proposals can be hidden.",
        403,
      );
      ensure(
        await one(
          "update offers set provider_hidden_at=now() where id=$1 and provider=$2 and status in ('withdrawn','declined','passed','expired','stale') returning post",
          id.parse(b.id),
          uid,
        ),
        "Only concluded proposals can be hidden.",
      );
      changes.add(uid);
      return {};
    }
    if (!write && route === "media") {
      const asset = await one(
        `select m.id from public.media_assets m join accounts a on a.id=m.owner where m.id=$1 and not m.retired and a.active and (m.owner=$2 or (a.provider is not null and m.bucket in ('avatars','company-logos','portfolios')) or (m.bucket='service-images' and exists(select from posts p where p.id=m.post and p.kind='service' and p.owner=a.id and p.status='open')))`,
        id.parse(resource),
        uid,
      );
      ensure(asset, "Private file.", 403);
      res.type("image/webp");
      return media.serve(asset.id);
    }
    const publicView = await rows(
      `select p.id,p.owner,p.kind,p.terms,p.target,p.status,p.created,p.expires,p.version,p.source,(select count(*)::int from orders where buyer=p.owner and status='completed') hires,coalesce(case when p.kind='service' then a.provider->>'name' else a.client->>'name' end,a.name) as name,(select count(*)::int from offers where post=p.id and status='pending' and expires>now()) responses from posts p join accounts a on a.id=p.owner where p.deleted_at is null and p.archived_at is null and a.marketplace_role is not null and (p.owner=$1 or (p.status<>'draft' and (p.target=$1 or (active and (p.kind<>'quick' or exists(select from candidates k where k.post=p.id and k.version=p.version and k.provider=$1 and k.notified is not null and k.deadline>now() and k.state in ('notified','viewed','delivered','considering','offered'))) and p.status='open' and p.target is null and (expires is null or expires>now())) or exists(select 1 from offers where post=p.id and provider=$1 and provider_hidden_at is null and (p.kind<>'quick' or version=p.version))))) order by created desc,p.id`,
      uid,
    );
    if (!write && path === "state") {
      const people = await rows(
        "select id,name,provider,(select count(*)::int from orders where provider=accounts.id and status='completed') completed,(select round(avg(extract(epoch from (reply.time-k.notified))/60))::int from candidates k cross join lateral (select min(created) as time from offers where provider=k.provider and post=k.post and version=k.version and author=k.provider) reply where k.provider=accounts.id and reply.time>=k.notified) response,case when not exists(select from availability_sessions where provider=accounts.id and starts>now()) then available end available from accounts where active and verified and marketplace_role='provider' and provider is not null",
      );
      const reviews = await rows(
        "select subject,rating,body,created from reviews order by created desc",
      );
      const base = {
        me: me || null,
        assets: await rows(
          `select m.id,m.owner,m.bucket,m.post from public.media_assets m join accounts a on a.id=m.owner where not m.retired and a.active and ((m.owner=$1 and m.bucket in ('avatars','company-logos','portfolios','verification-documents','service-images')) or (a.provider is not null and m.bucket in ('avatars','company-logos','portfolios')) or (m.bucket='service-images' and exists(select from posts p where p.id=m.post and p.kind='service' and p.owner=m.owner and p.status='open'))) order by m.created_at desc`,
          uid,
        ),
        preferences: uid
          ? await one(
              "select chime,buzz from public.account_preferences where account=$1",
              uid,
            )
          : null,
        project: live
          ? new URL(env.SUPABASE_URL!).hostname.split(".")[0]
          : undefined,
        local,
        privateStage,
        managed,
        ...(await providers()),
        posts: publicView,
        people: people.map((p) => ({
          id: p.id,
          name: p.provider.name || p.name,
          provider: publicProvider(p.provider),
          available: p.available,
          completed: p.completed,
          response: p.response,
        })),
        reviews,
        now: Date.now(),
        orders: [],
        offers: [],
        saved: [],
        favorites: [],
        notices: [],
        sessions: [],
        reports: [],
        blocks: [],
        reviewed: [],
      };
      if (!uid || !me.marketplace_role) return base;
      return {
        ...base,
        pushKey,
        changed: await rows(
          "select distinct p.id,p.version,p.terms->>'title' title from posts p join candidates c on c.post=p.id where p.kind='quick' and p.status='open' and p.expires>now() and c.provider=$1 and c.changed and not c.opted_in and c.state='declined' and not exists(select from blocks where (uid=p.owner and target=$1) or (uid=$1 and target=p.owner))",
          uid,
        ),
        session:
          me.marketplace_role !== "provider"
            ? null
            : await one(
                "select * from availability_sessions where provider=$1",
                uid,
              ),
        candidates: await rows(
          `select k.* from candidates k join posts p on p.id=k.post and p.version=k.version where p.deleted_at is null and p.archived_at is null and (p.owner=$1 or (k.provider=$1 and k.notified is not null))`,
          uid,
        ),
        searches: await rows(
          "select j.* from searches j join posts p on p.id=j.post where p.owner=$1 and p.deleted_at is null and p.archived_at is null",
          uid,
        ),
        library: await rows(
          "select p.*,0 as responses from posts p where owner=$1 and (deleted_at is not null or archived_at is not null) and purged_at is null order by created desc",
          uid,
        ),
        draftCards: await rows(
          `select draft_id id,uid as owner,slot,version,true autosave,updated as created,deleted_at,archived_at,'draft' status,'quick' kind,0 as responses,
          jsonb_build_object('title',coalesce(nullif(payload->>'title',''),'Untitled Quick Job'),'scope',payload->>'scope','category',payload->>'category','mode',payload->>'mode','area',payload->>'area','pricing',payload->>'pricing','cents',case when payload->>'cents' ~ '^[0-9]{1,7}([.][0-9]{1,2})?$' then round((payload->>'cents')::numeric*100) else 0 end) terms
          from quick_drafts where uid=$1 order by updated desc`,
          uid,
        ),
        drafts: (
          await rows(
            "select slot from quick_drafts where uid=$1 and deleted_at is null and archived_at is null",
            uid,
          )
        ).map((x) => x.slot),
        visits: await rows(
          "select v.* from service_visits v join orders o on o.id=v.order_id where $1 in (o.buyer,o.provider) order by starts_at",
          uid,
        ),
        steps: await rows(
          "select v.* from project_steps v join orders o on o.id=v.order_id where $1 in (o.buyer,o.provider) order by ordinal",
          uid,
        ),
        orders: await rows(
          "select o.*,coalesce(a.client->>'name',a.name) as buyername,coalesce(p.provider->>'name',p.name) as providername from orders o join accounts a on a.id=o.buyer join accounts p on p.id=o.provider where buyer=$1 or o.provider=$1 order by o.created desc",
          uid,
        ),
        offers: await rows(
          "select o.*,coalesce(a.provider->>'name',a.name) as name from offers o join accounts a on a.id=o.provider join posts p on p.id=o.post where (o.provider=$1 and o.provider_hidden_at is null or p.owner=$1) and ((p.deleted_at is null and p.archived_at is null) or o.status='accepted') order by o.created desc",
          uid,
        ),
        notices: await rows(
          "select * from notices n where uid=$1 and not exists(select from posts p where n.path in ('/jobs/'||p.id,'/services/'||p.id) and (p.deleted_at is not null or p.archived_at is not null)) order by created desc limit 100",
          uid,
        ),
        favorites: (
          await rows("select provider from saved_providers where uid=$1", uid)
        ).map((x) => x.provider),
        saved: (
          await rows(
            "select post from saved join posts on posts.id=saved.post where uid=$1 and deleted_at is null and archived_at is null",
            uid,
          )
        ).map((x) => x.post),
        blocks: (await rows("select target from blocks where uid=$1", uid)).map(
          (x) => x.target,
        ),
        reviewed: (
          await rows("select order_id from reviews where author=$1", uid)
        ).map((x) => x.order_id),
        sessions: await rows(
          "select device,expires,id=$2 as current from sessions where uid=$1 and expires>now()",
          uid,
          session,
        ),
        reports: await rows(
          "select * from reports where uid=$1 order by created desc",
          uid,
        ),
      };
    }
    ensure(uid, "Please sign in.", 401);
    const member = async (post: string) => {
      const thread = await one(
        "select p.owner,coalesce(o.provider,p.target) other from posts p left join orders o on o.post=p.id where p.id=$1",
        post,
      );
      ensure(
        thread?.other && [thread.owner, thread.other].includes(uid),
        "Private conversation.",
        403,
      );
      return thread.owner === uid ? thread.other : thread.owner;
    };
    if (!write && route === "messages") {
      await member(id.parse(resource));
      await rows(
        "insert into public.message_read_receipts(message,reader) select id,$2 from messages where post=$1 and sender<>$2 on conflict do nothing",
        resource,
        uid,
      );
      return rows(
        "select m.*,coalesce(case when p.owner=m.sender then a.client->>'name' else a.provider->>'name' end,a.name) as name,f.id as file from messages m join accounts a on a.id=m.sender join posts p on p.id=m.post left join files f on f.message=m.id where m.post=$1 order by m.created",
        resource,
      );
    }
    if (!write && route === "files") {
      const file = await one(
        "select post,data,asset from files join messages on messages.id=files.message where files.id=$1",
        id.parse(resource),
      );
      ensure(file, "Missing file.", 404);
      await member(file.post);
      res.type("image/webp");
      return file.asset ? media.serve(file.asset) : file.data;
    }
    if (!write && route === "reference") {
      const file = await one(
        "select post,data,asset from references_media where id=$1",
        id.parse(resource),
      );
      ensure(
        file &&
          publicView.some(
            (p) => p.id === file.post && p.terms.photos?.includes(resource),
          ),
        "Private reference.",
        403,
      );
      res.type("image/webp");
      return file.asset ? media.serve(file.asset) : file.data;
    }
    if (!write && route === "exports") {
      const doc = await one(
        `select o.*,coalesce(a.client->>'name',a.name) as buyername,coalesce(b.provider->>'name',b.name) as providername from orders o join accounts a on a.id=o.buyer join accounts b on b.id=o.provider where o.id=$1 and $2 in(o.buyer,o.provider)`,
        id.parse(resource),
        uid,
      );
      const quote = await one(
        "select f.*,p.terms,p.owner from offers f join posts p on p.id=f.post where f.id=$1 and $2 in(f.provider,p.owner) and (p.purged_at is null or f.status='accepted')",
        resource,
        uid,
      );
      const post = publicView.find(
        (p) => p.id === resource && [p.owner, p.target].includes(uid),
      );
      ensure(doc || quote || post, "Private document.", 403);
      if (quote?.details)
        quote.terms = {
          ...(quote.details.plan || quote.terms),
          details: quote.details,
          start: quote.details.start,
        };
      if (quote?.terms)
        quote.terms = {
          ...quote.terms,
          proposal: quote.scope,
          cents: quote.cents,
        };
      const item = doc || quote || post;
      const names = await rows(
        "select coalesce(case when id=$1 then client->>'name' else provider->>'name' end,name) as name from accounts where id=$1 or id=$2",
        item.owner || item.buyer,
        item.provider || item.target,
      );
      res.type("application/pdf").attachment("Basqo-" + resource + ".pdf");
      const version_key = digest(
        JSON.stringify([resource, item, names.map((x) => x.name).sort()]),
      );
      await rows(
        "select pg_advisory_xact_lock(hashtext($1))",
        uid + version_key,
      );
      const previous = await one(
        "select id from public.media_assets where owner=$1 and version_key=$2",
        uid,
        version_key,
      );
      if (previous) return media.serve(previous.id);
      const pdf = await documentPDF(
        doc ? "Agreement" : quote ? "Quote" : "Project brief",
        item,
        names.map((x) => x.name),
        origin +
          (doc ? "/orders/" + resource : "/jobs/" + (quote?.post || resource)),
      );
      if (privateStage) return pdf;
      const record = await media.save(
        uid,
        "generated-documents",
        Buffer.from(pdf),
        {
          post: item.post || item.id,
          order_id: doc?.id,
          offer: quote?.id,
          version_key,
        },
      );
      return media.serve(record);
    }
    if (!write && path === "staff") {
      ensure(me.role, "Staff MFA required.", 403);
      return {
        reports:
          me.role === "finance"
            ? []
            : await rows("select * from reports order by created desc"),
        audit:
          me.role === "admin"
            ? await rows("select * from audit order by created desc limit 100")
            : [],
        metrics: await one(
          `select count(*) hires,count(*) filter(where status='completed') completions,count(*) filter(where status='disputed') disputes,count(*)-count(distinct buyer) repeat,(select count(*) from posts where kind in ('quick','standard') and status!='draft' and created>now()-interval '30 days') jobs from orders where created>now()-interval '30 days'`,
        ),
      };
    }
    if (route === "quick-draft") {
      ensure(me.marketplace_role === "client", "Client drafts only.", 403);
      const slot = resource?.startsWith("draft-")
        ? "draft-" + id.parse(resource.slice(6))
        : resource === "new"
          ? "new"
          : resource?.startsWith("copy-")
            ? "copy-" + id.parse(resource.slice(5))
            : id.parse(resource);
      if (slot !== "new" && !slot.startsWith("draft-"))
        ensure(
          await one(
            "select 1 from posts where kind='quick' and owner=$1 and id=$2 and deleted_at is null and archived_at is null",
            uid,
            slot.replace(/^copy-/, ""),
          ),
          "Private draft.",
          403,
        );
      if (!write)
        return (
          (await one(
            "select payload,updated,draft_id from quick_drafts where uid=$1 and slot=$2 and deleted_at is null and archived_at is null",
            uid,
            slot,
          )) || {}
        );
      ensure(!b.remove, "Use Recently deleted to remove drafts.");
      ensure(
        JSON.stringify(b.payload || {}).length < 2800000,
        "Use smaller images.",
      );
      const payload = z.record(z.string(), z.unknown()).parse(b.payload);
      const draft =
        b.draftId || slot.startsWith("draft-")
          ? await one(
              "update quick_drafts set payload=$3,updated=now(),version=version+1 where uid=$1 and slot=$2 and draft_id=$4 and deleted_at is null and archived_at is null returning draft_id",
              uid,
              slot,
              payload,
              id.parse(b.draftId),
            )
          : await one(
              "insert into quick_drafts(uid,slot,payload) values($1,$2,$3) on conflict(uid,slot) do nothing returning draft_id",
              uid,
              slot,
              payload,
            );
      ensure(draft, "Draft changed in another tab. Reopen it from My jobs.");
      changes.add(uid);
      return draft;
    }
    ensure(write, "Not found", 404);
    const requireRole = (side: "client" | "provider") =>
      ensure(
        me.marketplace_role === side,
        "This action requires a " + side + " account.",
        403,
      );
    if (["availability", "offers", "pass", "services"].includes(path))
      requireRole("provider");
    if (["jobs", "requests", "invite", "accept"].includes(path))
      requireRole("client");
    if (path === "quick")
      requireRole(b.action === "watch" ? "client" : "provider");
    if (["jobs", "services"].includes(path))
      ensure(
        (b.kind === "service") === (path === "services"),
        "Wrong publication endpoint.",
        403,
      );

    if (path === "preferences") {
      const prefs = z
        .object({ chime: z.boolean(), buzz: z.boolean() })
        .parse(b);
      await rows(
        "insert into public.account_preferences(account,chime,buzz) values($1,$2,$3) on conflict(account) do update set chime=excluded.chime,buzz=excluded.buzz,updated_at=now()",
        uid,
        prefs.chime,
        prefs.buzz,
      );
      changes.add(uid);
      return {};
    }
    if (path === "media") {
      const bucket = z
        .enum([
          "avatars",
          "company-logos",
          "portfolios",
          "service-images",
          "verification-documents",
        ])
        .parse(b.bucket);
      ensure(
        me.verified && me[me.marketplace_role],
        "Complete your profile before uploading.",
        403,
      );
      if (bucket === "portfolios" || bucket === "service-images")
        requireRole("provider");
      if (bucket === "company-logos")
        ensure(
          me[me.marketplace_role].type === "Firm",
          "Business profile required.",
          403,
        );
      const post = bucket === "service-images" ? id.parse(b.post) : undefined;
      if (post)
        ensure(
          await one(
            "select id from posts where owner=$1 and id=$2 and kind='service' and deleted_at is null and archived_at is null for update",
            uid,
            post,
          ),
          "Only the service owner can upload images.",
          403,
        );
      await rows("select id from accounts where id=$1 for update", uid);
      if (b.retire) {
        ensure(
          await one(
            "update public.media_assets set retired=true where id=$1 and owner=$2 and bucket=$3 and not retired returning id",
            id.parse(b.retire),
            uid,
            bucket,
          ),
          "File unavailable.",
          403,
        );
        changes.add(uid);
        return {};
      }
      if (bucket === "avatars" || bucket === "company-logos")
        await rows(
          "update public.media_assets set retired=true where owner=$1 and bucket=$2 and not retired",
          uid,
          bucket,
        );
      ensure(
        !(await one(
          "select id from public.media_assets where owner=$1 and bucket=$2 and post is not distinct from $3 and not retired offset 11",
          uid,
          bucket,
          post,
        )),
        "Remove a photo before adding another.",
      );
      const file = await media.save(uid, bucket, await webp(b.image), { post });
      changes.add(uid);
      return { id: file };
    }
    if (route === "profile") {
      ensure(me.verified, "Verify your account before setup.", 403);
      const side = sideOf(resource);
      ensure(side, "Choose a portal.", 400);
      ensure(
        side === me.marketplace_role,
        "You cannot edit another account type.",
        403,
      );
      if (path === "profile/provider/skills") {
        ensure(me.provider, "Complete your provider profile first.", 403);
        const skills = skillsField.parse(b.skills);
        ensure(skills, "Add at least one skill.");
        const updated = await one(
          "update accounts set provider=jsonb_set(provider,'{skills}',to_jsonb($1::text)) where id=$2 and active and provider is not null and provider->>'skills'=$3 and not (onboarding ? 'providerDraft') returning id",
          skills,
          uid,
          z.string().max(1000).parse(b.previous),
        );
        ensure(
          updated,
          "Your profile changed. Refresh or finish editing your draft first.",
        );
        return {};
      }
      if (path === "profile/" + side + "/draft") {
        const content = draft.parse(b);
        await rows(
          "update accounts set onboarding=jsonb_set(onboarding,array[$1::text],$2::jsonb) where id=$3",
          side + "Draft",
          content,
          uid,
        );
        return {};
      }
      ensure(path === "profile/" + side, "Not found", 404);
      const { completed, privateFields } = finishProfile(side, b);
      const fields =
        side === "provider" ? "provider=$1,available=null" : "client=$1";
      await rows(
        "update accounts set " +
          fields +
          ",onboarding=jsonb_set(onboarding-$2::text,array[$3::text],$4::jsonb) where id=$5",
        completed,
        side + "Draft",
        side + "Private",
        privateFields,
        uid,
      );
      if (side === "provider")
        await rows(
          "update availability_sessions set state='Offline',ends=null where provider=$1",
          uid,
        );
      return {};
    }
    if (path === "close") {
      ensure(
        !(await one(
          "select id from orders where $1 in (buyer,provider) and status not in ('cancelled','completed')",
          uid,
        )),
        "Resolve open orders first.",
      );
      await rows("update accounts set active=false where id=$1", uid);
      await rows("delete from push_devices where uid=$1", uid);
      await rows("delete from sessions where uid=$1", uid);
      cookie(res, "");
      return {};
    }
    if (path === "read") {
      await rows("update notices set seen=true where uid=$1", uid);
      return {};
    }
    if (path === "report") {
      await rows(
        "insert into reports(uid,subject,body) values($1,$2,$3)",
        uid,
        text.parse(b.subject),
        long.parse(b.body),
      );
      return {};
    }
    if (path === "block") {
      await rows(
        "insert into blocks values($1,$2) on conflict do nothing",
        uid,
        id.parse(b.id),
      );
      return {};
    }
    if (path === "staff") {
      ensure(
        ["admin", "safety", "support"].includes(me.role),
        "Permission denied.",
        403,
      );
      const report = await one(
        "update reports set decision=$1 where id=$2 and decision is null returning *",
        long.parse(b.reason),
        id.parse(b.id),
      );
      ensure(report);
      if (b.hide) {
        ensure(
          ["admin", "safety"].includes(me.role),
          "Permission denied.",
          403,
        );
        const hidden = await one(
          "update posts set status='closed' where id=$1 and status='open' returning *",
          id.parse(report.subject),
        );
        ensure(hidden);
        if (hidden.kind === "quick") {
          await rows(
            "update offers set status='stale' where post=$1 and status='pending'",
            hidden.id,
          );
          await q.close(hidden, "closed");
        }
      }
      await rows(
        "insert into audit(uid,action,subject,reason) values($1,$2,$3,$4)",
        uid,
        b.hide ? "close listing" : "resolve report",
        report.id,
        b.reason,
      );
      await notify(report.uid, "Report decision available", "/account");
      return {};
    }
    ensure(me.verified, "Verify your email first.", 403);
    const blocked = async (a: string, d: string) =>
      ensure(
        !(await one(
          "select 1 from blocks where (uid=$1 and target=$2) or (uid=$2 and target=$1)",
          a,
          d,
        )),
        "This connection is unavailable.",
        403,
      );
    if (path === "push") {
      if (b.remove)
        await rows(
          "delete from push_devices where uid=$1 and endpoint=$2",
          uid,
          z.string().parse(b.remove),
        );
      else {
        ensure(pushKey, "Device alerts are not configured.");
        const sub = subscription.parse(b);
        await rows(
          "insert into push_devices values($1,$2,$3) on conflict(endpoint) do update set uid=excluded.uid,subscription=excluded.subscription",
          uid,
          sub.endpoint,
          sub,
        );
      }
      return {};
    }
    if (path === "availability") {
      ensure(me.provider, "Complete your provider profile first.");
      const minutes = z.coerce.number().int().min(0).max(1440).parse(b.minutes);
      const state = z
        .enum(["Available now", "Busy", "Offline", "Paused", "Available later"])
        .parse(b.state || (minutes ? "Available now" : "Paused"));
      const active = state.startsWith("Available");
      const start =
        state === "Available later"
          ? new Date(z.iso.datetime().parse(b.starts))
          : new Date();
      ensure(!active || minutes >= 5, "Choose at least five minutes.");
      ensure(
        state !== "Available later" || +start > Date.now(),
        "Choose a future time.",
      );
      const end = active ? new Date(+start + minutes * 60000) : null;
      const settings = preferences.parse({
        ...b,
        until: b.until || "24:00",
        area: b.area || me.provider.area,
      });
      await rows("update accounts set available=$1 where id=$2", end, uid);
      await rows(
        `insert into availability_sessions values($1,$2,$3,$4,$5)
        on conflict(provider) do update set state=excluded.state,starts=excluded.starts,ends=excluded.ends,settings=excluded.settings`,
        uid,
        state,
        start,
        end,
        settings,
      );
      return {};
    }
    if (path === "favorite") {
      requireRole("client");
      const provider = id.parse(b.id);
      ensure(
        me.client &&
          (await one(
            "select id from accounts where id=$1 and active and verified and provider is not null and marketplace_role='provider'",
            provider,
          )),
      );
      if (
        !(await one(
          "delete from saved_providers where uid=$1 and provider=$2 returning uid",
          uid,
          provider,
        ))
      )
        await rows("insert into saved_providers values($1,$2)", uid, provider);
      return {};
    }
    if (path === "saved") {
      if (
        !(await one(
          "delete from saved where uid=$1 and post=$2 returning post",
          uid,
          id.parse(b.id),
        ))
      ) {
        ensure(
          publicView.some(
            (p) =>
              p.id === b.id &&
              ((p.kind === "quick" && p.owner === uid) ||
                (p.owner !== uid &&
                  (p.kind === "service") ===
                    (me.marketplace_role === "client"))),
          ),
          "This listing belongs to the other portal.",
          403,
        );
        await rows("insert into saved values($1,$2)", uid, b.id);
      }
      return {};
    }
    const lock = async (key: string) => {
      const p = await one(
        "select * from posts where id=$1 and deleted_at is null and archived_at is null for update",
        id.parse(key),
      );
      ensure(p, "Listing unavailable.", 404);
      return p;
    };
    const invalidate = async (key: string) => {
      for (const x of await rows(
        "update offers set status='stale' where post=$1 and status='pending' returning provider",
        key,
      ))
        await notify(x.provider, "Terms changed or job closed", "/jobs/" + key);
    };
    if (path === "jobs" || path === "services") {
      const t: Terms =
          b.kind === "quick" && b.startMode
            ? terms
                .extend({
                  duration: z.coerce.number().int().min(0).max(5256000),
                  cents: z.coerce
                    .number()
                    .min(0)
                    .max(1000000)
                    .transform((n) => Math.round(n * 100)),
                })
                .parse(b)
            : terms.parse(b),
        kind = z.enum(["quick", "standard", "service"]).parse(b.kind);
      ensure(
        kind === "service" ? me.provider : me.client,
        "Complete your profile first.",
      );
      if (kind === "quick" && t.category === "Other")
        ensure(
          t.skills,
          "Add a skill to match this quick job with a provider.",
        );
      if (kind === "standard" && b.allowSharing === "yes")
        t.allowSharing = true;
      const status = b.draft ? "draft" : "open";
      const expires = kind === "quick" ? publishPlan(t, b) : null;
      if (kind === "quick") {
        const extra = z
          .object({
            suburb: optional,
            radius: z.coerce.number().min(1).max(500).default(25),
            price: z.enum(["Fixed", "Negotiable"]).default("Negotiable"),
            urgency: optional,
            experience: z.coerce.number().int().min(0).max(9999).default(0),
            qualification: optional,
            instructions: optional,
            start: z.iso.datetime(),
          })
          .parse({ ...b, start: t.start });
        if (t.rehire)
          ensure(
            await one(
              "select 1 from orders where provider=$1 and buyer=$2 and status='completed'",
              t.rehire,
              uid,
            ),
          );
        Object.assign(t, extra, { skills: t.skills || t.category });
        if (t.pricing && t.pricing !== "Fixed total price")
          t.price = "Negotiable";
        const location = t.mode === "Remote" ? undefined : point.parse(b.point);
        let post;
        if (b.id) {
          const p = await lock(b.id);
          ensure(
            p.owner === uid &&
              p.version === b.version &&
              p.kind === "quick" &&
              ["open", "paused", "draft", "expired", "closed"].includes(
                p.status,
              ),
          );
          await rows(
            "update offers set status='stale' where post=$1 and status='pending'",
            p.id,
          );
          if (
            t.start !== p.terms.start ||
            t.cents !== p.terms.cents ||
            t.area !== p.terms.area ||
            t.mode !== p.terms.mode ||
            t.skills !== p.terms.skills ||
            extra.radius !== p.terms.radius
          )
            await rows(
              "update candidates set changed=true where post=$1 and state='declined' and not opted_in",
              p.id,
            );
          await q.close(p, "closed");
          post = await one(
            "update posts set terms=$1,status=$2,expires=$3,version=version+1 where id=$4 returning *",
            t,
            status,
            expires,
            b.id,
          );
        } else
          post = await one(
            "insert into posts(owner,kind,terms,status,expires) values($1,'quick',$2,$3,$4) returning *",
            uid,
            t,
            status,
            expires,
          );
        const photos: string[] = [];
        for (const photo of z
          .array(z.string().max(1200000))
          .max(3)
          .parse(b.photos || [])) {
          if (z.uuid().safeParse(photo).success) {
            ensure(
              await one(
                "select id from references_media where id=$1 and post=$2",
                photo,
                post.id,
              ),
            );
            photos.push(photo);
            continue;
          }
          ensure(local || live, "Uploads are disabled on this site.");
          const asset = await media.save(uid, "job-images", await webp(photo), {
            post: post.id,
          });
          const file = await one(
            "insert into references_media(post,asset) values($1,$2) returning id",
            post.id,
            asset,
          );
          photos.push(file.id);
        }
        if (photos.length)
          await rows(
            "update posts set terms=terms||$1::jsonb where id=$2",
            { photos },
            post.id,
          );
        await rows(
          "insert into searches(post,point) values($1,$2::jsonb) on conflict(post) do update set point=excluded.point,wave=0,due=now(),watch=false",
          post.id,
          location ? JSON.stringify(location) : null,
        );
        if (b.startMode) {
          const slot = b.draftSlot
            ? "draft-" + id.parse(b.draftSlot)
            : b.id || (b.copy ? "copy-" + id.parse(b.copy) : "new");
          const removed = await one(
            "delete from quick_drafts where uid=$1 and slot=$2 and deleted_at is null and archived_at is null and ($3::uuid is null or draft_id=$3) returning draft_id",
            uid,
            slot,
            b.draftId ? id.parse(b.draftId) : null,
          );
          ensure(
            !b.draftId || removed,
            "This draft changed. Reopen it from My jobs.",
          );
        }
        await q.dispatch(post);
        return { id: post.id };
      }
      if (b.id) {
        const p = await lock(b.id);
        ensure(
          p.owner === uid &&
            p.version === b.version &&
            p.status !== "filled" &&
            !p.target &&
            p.kind === kind,
        );
        await invalidate(b.id);
        if (kind === "service")
          for (const req of await rows(
            "update posts set status='closed' where source=$1 and kind='request' and status='open' returning id,owner",
            b.id,
          )) {
            await invalidate(req.id);
            await notify(
              req.owner,
              "Package changed. Request again.",
              "/services/" + b.id,
            );
          }
        return one(
          "update posts set terms=$1,status=$2,expires=$3,version=version+1 where id=$4 returning id",
          t,
          status,
          expires,
          b.id,
        );
      }
      return one(
        "insert into posts(owner,kind,terms,status,expires) values($1,$2,$3,$4,$5) returning id",
        uid,
        kind,
        t,
        status,
        expires,
      );
    }
    if (path === "status") {
      const p = await lock(b.id);
      ensure(
        p.owner === uid &&
          p.version === b.version &&
          p.status !== "filled" &&
          p.status !== "closed",
      );
      const s = z
        .enum(["paused", "open", "closed", "convert", "draft"])
        .parse(b.status);
      ensure(!p.target || s === "closed");
      if (
        s === "closed" ||
        s === "paused" ||
        (s === "open" && p.status === "paused")
      )
        return manage(
          c,
          uid,
          me.marketplace_role,
          {
            action:
              s === "closed" ? "cancel" : s === "paused" ? "pause" : "resume",
            items: [{ id: p.id, version: p.version }],
          },
          changes,
        );
      if (s === "convert" || s === "draft") ensure(p.kind === "quick");
      if (s === "open" && p.expires)
        ensure(
          +p.expires > Date.now(),
          "Deadline passed. Convert to standard.",
        );
      if (p.kind !== "quick") await invalidate(p.id);
      else
        await rows(
          "update offers set status='stale' where post=$1 and status='pending'",
          p.id,
        );
      if (p.kind === "quick") {
        await q.close(p, "closed");
        if (s === "convert") {
          ensure(
            !p.terms.milestones?.length &&
              (!p.terms.frequency || p.terms.frequency === "Once"),
            "Recurring services and milestones require a Quick Job agreement.",
          );
          await rows(
            "update posts set terms=terms-'photos'-'rehire' where id=$1",
            p.id,
          );
        }
      }
      await rows(
        "update posts set status=$1,version=version+1,kind=case when $2 then 'standard' else kind end, expires=case when $2 then null else expires end where id=$3",
        s === "convert" ? "open" : s,
        s === "convert",
        p.id,
      );
      return {};
    }
    if (path === "requests") {
      ensure(me.client, "Set up hiring first.");
      const p = await lock(b.id);
      ensure(
        p.kind === "service" &&
          p.status === "open" &&
          p.owner !== uid &&
          p.version === b.version,
      );
      await blocked(uid, p.owner);
      const pkg = [p.terms, ...(p.terms.packages || [])][
        z.number().int().min(0).max(2).parse(b.index)
      ];
      ensure(pkg);
      const t = {
        ...p.terms,
        ...pkg,
        packages: [],
        start: text.parse(b.start),
        flexibility: long.parse(b.body),
      };
      const req = await one(
        "insert into posts(owner,target,kind,terms,status,source) values($1,$2,$3,$4,'open',$5) returning id",
        uid,
        p.owner,
        b.quote ? "inquiry" : "request",
        t,
        p.id,
      );
      await notify(
        p.owner,
        b.quote ? "New private inquiry" : "New booking request",
        "/jobs/" + req.id,
      );
      return req;
    }
    if (path === "invite") {
      const p = await lock(b.id);
      ensure(
        p.owner === uid &&
          p.kind === "standard" &&
          p.status === "open" &&
          b.target !== uid,
      );
      await blocked(uid, id.parse(b.target));
      ensure(
        await one(
          "select id from accounts where id=$1 and active and verified and marketplace_role='provider' and provider is not null",
          b.target,
        ),
        "Provider unavailable.",
      );
      await rows(
        "insert into public.job_invitations(post,provider) values($1,$2) on conflict do nothing",
        p.id,
        b.target,
      );
      await notify(b.target, "You were invited to propose", "/jobs/" + p.id);
      return {};
    }
    const bookings = async (
      provider: string,
      order?: string,
      ordinal?: number,
    ) => {
      const a = await one(
        "select provider from accounts where id=$1 and active and verified for update",
        provider,
      );
      ensure(a?.provider, "Provider unavailable.");
      return (
        await rows(
          `select case when v.order_id is null then o.terms else o.terms||jsonb_build_object('start',v.starts_at) end terms from orders o left join service_visits v on v.order_id=o.id where o.provider=$1 and o.status not in ('completed','cancelled') and (v.order_id is null or (v.status in ('scheduled','paused') and ($2::uuid is null or (v.order_id,v.ordinal)<>($2,$3::int))))`,
          provider,
          order || null,
          ordinal || null,
        )
      ).map((x) => x.terms);
    };
    const schedule = async (provider: string, t: Terms) => {
      const booked = await bookings(provider);
      if (t.start)
        ensure(free(t, booked), "This time conflicts with another booking.");
    };
    async function propose(
      p: {
        id: string;
        terms: Terms;
        expires: Date;
        version: number;
        owner: string;
      },
      provider: string,
      other: string,
      previous?: Terms,
    ) {
      const price = amount.parse(b.cents);
      ensure(
        p.terms.price !== "Fixed" || p.terms.cents === price,
        "This price is fixed.",
      );
      const plan = proposePlan(p.terms, previous, b, price, p.expires);
      plan.scope = long.parse(b.scope);
      plan.delivery = text.parse(b.delivery);
      const details = {
        ...z
          .object({
            conditions: optional,
            costs: optional,
            equipment: optional,
            note: optional,
            question: optional,
          })
          .parse(b),
        start: plan.start,
        plan,
      };
      ensure(
        (await q.rank({ ...p, status: "open" }, provider, plan)).length,
        "Check skills, availability and working hours.",
      );
      const offer = await one(
        `insert into offers(post,version,provider,author,cents,scope,delivery,eta,details,status,expires)
        values($1,$2,$3,$4,$5,$6,$7,$8,$9,'pending',least($10::timestamptz,now()+$11*interval '1 minute')) returning *`,
        p.id,
        p.version,
        provider,
        uid,
        price,
        plan.scope,
        plan.delivery,
        optional.parse(b.eta),
        details,
        plan.immediate
          ? p.expires
          : new Date(Math.min(+p.expires, Date.parse(plan.start))),
        z.coerce
          .number()
          .int()
          .min(1)
          .max(5256000)
          .parse(b.valid || 5256000),
      );
      await rows(
        "update candidates set state='offered',considering=null,deadline=$4,delivered=coalesce(delivered,now()),viewed=coalesce(viewed,now()) where post=$1 and version=$2 and provider=$3",
        p.id,
        p.version,
        provider,
        offer.expires,
      );
      await q.notify(
        other,
        path === "counter" ? "New counteroffer" : "A new offer has arrived",
        p.id,
      );
      return offer;
    }
    if (path === "search-window") {
      const p = await lock(b.post);
      ensure(
        p.owner === uid &&
          p.kind === "quick" &&
          p.version === b.version &&
          p.status === "open" &&
          +p.expires > Date.now(),
        "Search ended or changed.",
      );
      const n = z.coerce.number().int().min(1).max(5256000).parse(b.minutes),
        now = Date.now(),
        end = new Date(now + n * minute);
      const t = p.terms;
      ensure(
        n <=
          closingLimit(
            t.startMode || fixed,
            Date.parse(t.latest || (t.startMode ? "" : t.start)),
            now,
            Date.parse(t.deliveryDeadline),
          ),
        "Choose a shorter search before the scheduled start or delivery.",
      );
      ensure(
        !(await one(
          "select from offers where post=$1 and status='pending' and expires>now() and (details->>'start')::timestamptz<=$2 and $3",
          p.id,
          end,
          !t.startMode || t.startMode === fixed,
        )),
        "A proposed start limits this extension.",
      );
      await rows(
        "update posts set expires=$1,terms=terms||$2::jsonb where id=$3",
        end,
        { responseMinutes: n },
        p.id,
      );
      await rows(
        "update offers set expires=least(expires,$1) where post=$2 and status='pending'",
        end,
        p.id,
      );
      for (const x of await rows(
        "update candidates set deadline=case when state='offered' then least(deadline,$1) else $1 end where post=$2 and version=$3 and deadline>now() and state in ('offered','notified','delivered','viewed','considering') returning provider",
        end,
        p.id,
        p.version,
      ))
        changes.add(x.provider);
      return {};
    }
    if (path === "quick") {
      const p = await lock(b.post);
      ensure(
        p.kind === "quick" &&
          p.version === b.version &&
          p.status === "open" &&
          +p.expires > Date.now(),
        "This search has changed or ended.",
      );
      if (b.action === "optIn") {
        ensure(
          await one(
            "update candidates set opted_in=true where post=$1 and provider=$2 and changed and not opted_in and state='declined' returning post",
            p.id,
            uid,
          ),
        );
        await q.dispatch(p);
        return {};
      }
      if (b.action === "watch") {
        ensure(uid === p.owner);
        await rows("update searches set watch=true where post=$1", p.id);
        return {};
      }
      const a = await one(
        "select * from candidates where post=$1 and version=$2 and provider=$3 and notified is not null and deadline>now() and state in ('notified','delivered','viewed','considering')",
        p.id,
        p.version,
        uid,
      );
      ensure(a, "Request is no longer available.");
      const action = z
        .enum(["delivered", "viewed", "considering"])
        .parse(b.action);
      if (
        (action === "delivered" && a.delivered) ||
        (action === "viewed" && a.viewed) ||
        (action === "considering" && a.considering)
      )
        return {};
      await rows(
        `update candidates set state=$4,delivered=coalesce(delivered,now()),viewed=case when $4='delivered' then viewed else coalesce(viewed,now()) end,
        considering=case when $4='considering' then least(deadline,now()+interval '2 minutes') end where post=$1 and version=$2 and provider=$3`,
        p.id,
        p.version,
        uid,
        action,
      );
      if (action === "considering")
        await q.notify(p.owner, "A provider is considering your job", p.id);
      changes.add(p.owner);
      return {};
    }
    if (path === "counter" || path === "agree") {
      const p = await lock(b.post);
      ensure(
        p.kind === "quick" &&
          p.version === b.version &&
          p.status === "open" &&
          +p.expires > Date.now(),
      );
      const last = await one(
        "select * from offers where id=$1 and post=$2 and status='pending' and expires>clock_timestamp() and version=$3 for update",
        id.parse(b.id),
        p.id,
        p.version,
      );
      ensure(
        !last || [p.owner, last.provider].includes(uid),
        "Private negotiation.",
        403,
      );
      ensure(
        last && !last.agreed,
        "The offer changed. Review the latest terms.",
      );
      ensure(
        uid !== (last.author || last.provider),
        "Wait for the other participant.",
        403,
      );
      await blocked(p.owner, last.provider);
      const other = uid === p.owner ? last.provider : p.owner;
      if (path === "agree") {
        ensure(
          (
            await q.rank(
              p,
              last.provider,
              last.details?.plan || {
                ...p.terms,
                start: last.details?.start || p.terms.start,
              },
            )
          ).length,
          "Provider unavailable.",
        );
        await rows(
          "update offers set agreed=clock_timestamp() where id=$1",
          last.id,
        );
        await q.notify(other, "Terms accepted · awaiting final hire", p.id);
        return {};
      }
      await rows("update offers set status='stale' where id=$1", last.id);
      return propose(p, last.provider, other, last.details?.plan);
    }
    if (["offers", "accept", "withdraw", "decline", "pass"].includes(path)) {
      const p = await lock(b.post);
      if (path === "accept" || (path === "offers" && p.kind === "request")) {
        const existing = await one(
          "select id,offer from orders where post=$1 and $2 in (buyer,provider)",
          p.id,
          uid,
        );
        if (existing && (existing.offer === b.id || p.kind === "request"))
          return existing;
      }
      ensure(
        p.kind !== "service" &&
          p.status === "open" &&
          (!p.expires || +p.expires > Date.now()) &&
          p.version === b.version,
        "Listing changed or expired. Refresh to see the latest terms.",
      );
      const buyer = uid === p.owner;
      ensure(!p.target || buyer || uid === p.target, "Private request.", 403);
      if (p.kind === "quick" && path !== "accept") {
        let provider = uid;
        if (path === "decline" || path === "withdraw") {
          const last = await one(
            "select * from offers where id=$1 and post=$2 and status='pending' and expires>clock_timestamp()",
            id.parse(b.id),
            p.id,
          );
          ensure(last && !last.agreed, "The offer is no longer open.");
          provider = last.provider;
          ensure(
            [provider, p.owner].includes(uid) &&
              ((last.author || provider) === uid) === (path === "withdraw"),
            "This offer belongs to another participant.",
            403,
          );
          await rows(
            "update offers set status=$1 where id=$2",
            path === "withdraw" ? "withdrawn" : "declined",
            last.id,
          );
        } else {
          ensure(!buyer && me.provider, "Use a provider account.", 403);
          const a = await one(
            "select state from candidates where provider=$1 and post=$2 and version=$3 and notified is not null and deadline>now()",
            uid,
            p.id,
            p.version,
          );
          ensure(
            a &&
              ["notified", "delivered", "viewed", "considering"].includes(
                a.state,
              ),
            "No active invitation.",
          );
          if (path === "offers") return propose(p, uid, p.owner);
        }
        await rows(
          "update candidates set state='declined',considering=null where post=$1 and version=$2 and provider=$3",
          p.id,
          p.version,
          provider,
        );
        await q.notify(
          buyer ? provider : p.owner,
          path === "withdraw" ? "Offer withdrawn" : "Request declined",
          p.id,
        );
        await q.dispatch(p, true);
        return {};
      }
      if (path === "withdraw" || path === "decline") {
        ensure(buyer === (path === "decline"));
        ensure(
          await one(
            "update offers set status=$1 where id=$2 and post=$3 and (provider=$4 or $5) and status='pending' returning id",
            buyer ? "declined" : "withdrawn",
            id.parse(b.id),
            p.id,
            uid,
            buyer,
          ),
        );
        return {};
      }
      const request = p.kind === "request";
      let offer;
      if (path === "accept") {
        ensure(buyer && !request, "Only the client can accept.", 403);
        offer = await one(
          "select * from offers where id=$1 and post=$2 and version=$3 and status='pending' and expires>clock_timestamp() for update",
          id.parse(b.id),
          p.id,
          p.version,
        );
        ensure(offer, "Offer no longer available.");
      } else {
        ensure(!buyer && me.provider, "Use a separate provider account.", 403);
        await blocked(uid, p.owner);
        await schedule(uid, p.terms);
        await rows(
          "update offers set status='withdrawn' where post=$1 and provider=$2 and status='pending'",
          p.id,
          uid,
        );
        if (path === "pass") {
          await rows(
            "insert into offers(post,provider,version,status) values($1,$2,$3,'passed')",
            p.id,
            uid,
            p.version,
          );
          return {};
        }
        const terms = request
          ? p.terms
          : {
              cents: amount.parse(b.cents),
              scope: long.parse(b.scope),
              delivery: text.parse(b.delivery),
            };
        const eta = "";
        offer = await one(
          "insert into offers(post,provider,version,status,cents,scope,delivery,eta,expires) values($1,$2,$3,'pending',$4,$5,$6,$7,coalesce($8,now()+interval '7 days')) returning *",
          p.id,
          uid,
          p.version,
          terms.cents,
          terms.scope,
          terms.delivery,
          eta,
          p.expires,
        );
        if (!request) {
          await notify(p.owner, "New proposal received", "/jobs/" + p.id);
          return offer;
        }
      }
      await blocked(offer.provider, p.owner);
      ensure(
        await one(
          "select id from accounts where id=$1 and active and verified for update",
          p.owner,
        ),
      );
      if (p.kind === "quick") {
        ensure(
          offer.author !== uid || offer.agreed,
          "The provider must accept your counteroffer.",
        );
        ensure(
          await one(
            "select id from accounts where id=$1 and active and verified for update",
            offer.provider,
          ),
        );
        ensure(
          (
            await q.rank(
              p,
              offer.provider,
              offer.details?.plan || {
                ...p.terms,
                start: offer.details?.start || p.terms.start,
              },
            )
          ).length,
          "This provider is no longer available.",
        );
        ensure(
          await one(
            "select from candidates where post=$1 and version=$2 and provider=$3 and state='offered' and deadline>clock_timestamp()",
            p.id,
            p.version,
            offer.provider,
          ),
          "Offer expired.",
        );
      } else await schedule(offer.provider, p.terms);
      ensure(
        await one(
          "update offers set status='accepted' where id=$1 and expires>clock_timestamp() returning id",
          offer.id,
        ),
      );
      for (const lost of await rows(
        "update offers set status='declined' where post=$1 and status='pending' returning provider",
        p.id,
      ))
        if (p.kind !== "quick")
          await notify(lost.provider, "Job filled", "/work");
      ensure(
        await one(
          "update posts set status='filled' where id=$1 and status='open' and (expires is null or expires>clock_timestamp()) returning id",
          p.id,
        ),
        "Job expired.",
      );
      const snapshot = {
        ...(offer.details?.plan || p.terms),
        start: offer.details?.plan?.immediate
          ? stamp(Date.now())
          : offer.details?.start || p.terms.start,
        details: offer.details
          ? { ...offer.details, plan: undefined }
          : undefined,
        proposal: offer.scope,
        cents: offer.cents,
        delivery: offer.delivery,
        eta: offer.eta,
      };
      const order = await one(
        "insert into orders(post,offer,buyer,provider,terms) values($1,$2,$3,$4,$5) returning id",
        p.id,
        offer.id,
        p.owner,
        offer.provider,
        snapshot,
      );
      if (p.kind === "quick") {
        await rows(
          `insert into agreements values($1,$2,case when $3 then $4::timestamptz else coalesce($5::timestamptz,clock_timestamp()) end,case when $3 then $5::timestamptz else $4::timestamptz end,$6)`,
          order.id,
          offer.id,
          offer.author === uid,
          offer.created,
          offer.agreed,
          snapshot,
        );
        if (snapshot.frequency && snapshot.frequency !== "Once") {
          for (const [i, at] of dates(snapshot).entries())
            await rows(
              "insert into service_visits(order_id,ordinal,starts_at,ends_at) values($1,$2,$3,$4)",
              order.id,
              i + 1,
              new Date(at),
              new Date(at + snapshot.duration * minute),
            );
        }
        for (const [i, step] of (snapshot.milestones || []).entries())
          await rows(
            "insert into project_steps(order_id,ordinal,due_at) values($1,$2,$3)",
            order.id,
            i + 1,
            step.due,
          );
        await q.close(p, "closed", offer.provider);
      }
      for (const u of [p.owner, offer.provider])
        await notify(u, "Agreement ready", "/orders/" + order.id);
      return order;
    }
    const message = async (post: string, kind: string, body: string) => {
      const m = await one(
        "insert into messages(post,sender,kind,body) values($1,$2,$3,$4) returning id",
        post,
        uid,
        kind,
        body,
      );
      if (b.image) {
        ensure(local || live, "Uploads are disabled on this site.");
        ensure(
          !(await one(
            "select 1 from files f join messages m on m.id=f.message where post=$1 offset 19",
            post,
          )),
          "Attachment limit reached.",
        );
        const bucket =
          kind === "deliver"
            ? "delivery-files"
            : kind === "dispute"
              ? "dispute-evidence"
              : "message-attachments";
        const asset = await media.save(uid, bucket, await webp(b.image), {
          post,
          message: m.id,
        });
        await rows(
          "insert into files(message,asset) values($1,$2)",
          m.id,
          asset,
        );
      }
    };
    if (path === "messages") {
      const other = await member(id.parse(b.post));
      await blocked(uid, other);
      await message(b.post, "message", long.parse(b.body));
      await notify(other, "New message", "/jobs/" + b.post);
      return {};
    }
    if (
      ["orders", "payments", "reviews", "visit", "milestone"].includes(path)
    ) {
      const o = await one(
        "select * from orders where id=$1 and $2 in(buyer,provider) for update",
        id.parse(b.id),
        uid,
      );
      ensure(o, "Private agreement.", 403);
      const buyer = uid === o.buyer,
        other = buyer ? o.provider : o.buyer,
        action = text.parse(b.action);
      if (path === "visit" || path === "milestone") {
        ensure(["agreed", "active", "revision requested"].includes(o.status));
        const i = z.number().int().positive().parse(b.ordinal);
        if (path === "milestone") {
          const step = await one(
            "select * from project_steps where order_id=$1 and ordinal=$2 for update",
            o.id,
            i,
          );
          ensure(step && step.status === b.status);
          if (
            !buyer &&
            action === "submit" &&
            ["pending", "revision"].includes(step.status)
          )
            await rows(
              "update project_steps set submission=$3,status='submitted' where order_id=$1 and ordinal=$2",
              o.id,
              i,
              long.parse(b.body),
            );
          else {
            ensure(
              buyer &&
                step.status === "submitted" &&
                ["approve", "revise"].includes(action),
            );
            await rows(
              "update project_steps set feedback=$3,status=$4 where order_id=$1 and ordinal=$2",
              o.id,
              i,
              action === "approve" ? "" : long.parse(b.body),
              action === "approve" ? "approved" : "revision",
            );
          }
        } else {
          const visit = await one(
            "select * from service_visits where order_id=$1 and ordinal=$2 for update",
            o.id,
            i,
          );
          ensure(
            visit &&
              ["scheduled", "paused"].includes(visit.status) &&
              visit.status === b.status,
          );
          if (action === "move") {
            const at = new Date(z.iso.datetime().parse(b.start));
            ensure(+at > Date.now(), "Choose a future appointment.");
            await rows(
              "update service_visits set proposed=$3,proposed_by=$4 where order_id=$1 and ordinal=$2",
              o.id,
              i,
              at,
              uid,
            );
          } else if (action === "confirm") {
            ensure(
              visit.proposed &&
                visit.proposed_by === other &&
                +visit.proposed > Date.now() &&
                visit.proposed.toISOString() === b.start,
            );
            const slot = { ...o.terms, frequency: "Once", start: b.start };
            const otherVisits = await bookings(o.provider, o.id, i);
            const prefs = await one(
              "select settings from availability_sessions where provider=$1",
              o.provider,
            );
            ensure(
              free(slot, otherVisits) &&
                (!prefs || fitsHours(slot, prefs.settings)),
              "This visit conflicts with another booking or working hours.",
            );
            await rows(
              "update service_visits set starts_at=$3,ends_at=$4,proposed=null,proposed_by=null,status='scheduled' where order_id=$1 and ordinal=$2",
              o.id,
              i,
              visit.proposed,
              new Date(+visit.proposed + o.terms.duration * minute),
            );
          } else {
            const next =
              action === "pause"
                ? "paused"
                : action === "resume"
                  ? "scheduled"
                  : action === "cancel"
                    ? "cancelled"
                    : action === "complete" &&
                        !buyer &&
                        visit.status === "scheduled"
                      ? "completed"
                      : null;
            ensure(next);
            await rows(
              "update service_visits set status=$3,proposed=null,proposed_by=null where order_id=$1 and ordinal=$2",
              o.id,
              i,
              next,
            );
          }
        }
        await message(
          o.post,
          path,
          action +
            " · " +
            i +
            " " +
            (b.start || b.body || "").toString().slice(0, 6000),
        );
      } else if (path === "reviews") {
        ensure(o.status === "completed", "Complete the order first.");
        await rows(
          "insert into reviews(order_id,author,subject,rating,body) values($1,$2,$3,$4,$5)",
          o.id,
          uid,
          other,
          z.coerce.number().int().min(1).max(5).parse(b.rating),
          long.parse(b.body),
        );
      } else if (path === "payments") {
        const next =
          buyer && action === "report" && o.payment === "unpaid"
            ? "buyer reported"
            : !buyer && action === "confirm" && o.payment === "buyer reported"
              ? "both confirmed"
              : action === "challenge" && o.payment !== "unpaid"
                ? "disputed"
                : null;
        ensure(next && o.status !== "cancelled");
        await rows("update orders set payment=$1 where id=$2", next, o.id);
        await message(o.post, "Direct payment", next + " (self-reported)");
      } else {
        ensure(!["completed", "cancelled", "disputed"].includes(o.status));
        if (action === "deliver") {
          ensure(
            !(await one(
              "select from project_steps where order_id=$1 and status<>'approved'",
              o.id,
            )),
            "Complete milestone reviews first.",
          );
          ensure(
            !(await one(
              "select from service_visits where order_id=$1 and status in ('scheduled','paused')",
              o.id,
            )),
            "Complete or cancel remaining visits first.",
          );
        }
        let next = transition(
          o.status,
          action,
          buyer,
          o.terms.revisions - o.revisions,
        );
        if (action === "dispute") {
          next = "disputed";
          await rows(
            "insert into reports(uid,subject,body) values($1,$2,$3)",
            uid,
            o.id,
            long.parse(b.body),
          );
        } else if (action === "cancel" && !o.cancel_by) {
          await rows("update orders set cancel_by=$1 where id=$2", uid, o.id);
          next = o.status;
        } else if (
          action === "agree cancellation" &&
          o.cancel_by &&
          o.cancel_by !== uid
        )
          next = "cancelled";
        else if (action === "keep working" && o.cancel_by) {
          await rows("update orders set cancel_by=null where id=$1", o.id);
          next = o.status;
        }
        ensure(next);
        if (next === "cancelled")
          await rows(
            "update service_visits set status='cancelled',proposed=null,proposed_by=null where order_id=$1 and status in ('scheduled','paused')",
            o.id,
          );
        await rows(
          "update orders set status=$1,revisions=revisions+$2 where id=$3",
          next,
          action === "revise" ? 1 : 0,
          o.id,
        );
        await message(
          o.post,
          action,
          ["deliver", "revise", "dispute", "cancel"].includes(action)
            ? long.parse(b.body)
            : next,
        );
      }
      await notify(
        other,
        path === "milestone"
          ? "Milestone " + action
          : path === "visit"
            ? "Service calendar updated"
            : action === "approve"
              ? "Job completed"
              : "Order updated",
        "/orders/" + o.id,
      );
      return {};
    }
    throw new Failure("Not found", 404);
  };
  try {
    await c.query("begin");
    if (managed && sessionToken(r)) {
      if (write)
        ensure(
          r.headers.origin === origin && r.headers["x-basqo"] === "1",
          "Invalid origin",
          403,
        );
      const valid = await checkSession(
        c,
        session,
        path === "auth/logout" && write
          ? b.all === true
            ? "global"
            : "local"
          : undefined,
      );
      if (!valid) {
        await c.query("delete from sessions where id=$1", [session]);
        cookie(res, "");
      }
    }
    const key = r.headers["idempotency-key"];
    const user =
      write && key
        ? await one(
            "select uid from sessions where id=$1 and expires>now() for update",
            session,
          )
        : null;
    let result;
    if (user) {
      ensure(
        r.headers.origin === origin && r.headers["x-basqo"] === "1",
        "Invalid origin",
        403,
      );
      const prior = await one(
        "select * from retries where uid=$1 and key=$2",
        user.uid,
        id.parse(key),
      );
      if (prior) {
        ensure(prior.path === path);
        result = prior.result;
      }
    }
    if (!result) {
      result = await run();
      if (user && !route.startsWith("auth") && route !== "quick-draft")
        await rows(
          "insert into retries values($1,$2,$3,$4)",
          user.uid,
          key,
          path,
          result,
        );
    }
    await c.query("commit");
    committed = true;
    if (result instanceof SignedFile) {
      res.removeHeader("Content-Disposition");
      res.removeHeader("Content-Type");
      res.set("Referrer-Policy", "no-referrer");
      res.json({ signedUrl: result.url });
      return;
    }
    if (write && ["listings", "status"].includes(path))
      for (const u of streams.values()) changes.add(u);
    changes.forEach(signal);
    if (
      write &&
      [
        "availability",
        "visit",
        "block",
        "orders",
        "profile",
        "status",
        "accept",
        "staff",
        "close",
      ].includes(route)
    )
      await worker().catch(() => console.error("Dispatch refresh failed"));
    res.send(result);
  } catch (e) {
    await c.query("rollback");
    if (!committed) await media.abort();
    if (e instanceof IdentityFailure) throw new Failure(e.message, 403);
    throw e;
  } finally {
    c.release();
  }
});
app.get("/auth/callback", (_r, res) =>
  res
    .set({
      "Cache-Control": "private,no-store",
      "Referrer-Policy": "no-referrer",
    })
    .sendFile(resolve("dist/index.html")),
);
// Only fixed branding and a public listing URL go into social previews.
app.get(/^\/(jobs|services)\/([a-f0-9-]{36})$/, async (r, res, next) => {
  if (!id.safeParse(r.params[1]).success) return next();
  const kind = r.params[0] === "services" ? "service" : "standard";
  const publicListing = await pool.query(
    "select 1 from posts p join accounts a on a.id=p.owner where a.active and p.id=$1 and p.kind=$2 and p.target is null and p.status='open' and (p.kind='service' or p.terms->>'allowSharing'='true')",
    [r.params[1], kind],
  );
  if (!publicListing.rowCount) return next();
  const label = kind === "service" ? "Explore a service" : "View a public job";
  const html = readFileSync(resolve("dist/index.html"), "utf8").replace(
    /<meta property="og:title"[^>]*>/,
    `<meta property="og:title" content="Basqo · ${label}"><meta property="og:description" content="Connect with clients and professionals across Zimbabwe on Basqo."><meta property="og:image" content="${origin}/512.png"><meta property="og:url" content="${origin}${r.path}">`,
  );
  res.set("Cache-Control", "no-store").type("html").send(html);
});
app.use(express.static("dist", { index: false }));
app.get(
  /^\/(?:$|(?:quick-jobs|client|provider|signup|enter|services|categories|people|how-it-works|jobs|work|hire|me|join|verify|login|recover|account|saved|orders|inbox|notifications|documents|staff|install|safety|help|legal|pricing|privacy|accessibility)(?:\/[a-zA-Z0-9-]+){0,3}$)/,
  (_r, res) => res.sendFile(resolve("dist/index.html")),
);
app.use((_r, res) => res.status(404).send("Page not found"));
const errors: express.ErrorRequestHandler = (e, _r, res, _next) => {
  if (env.TEST_DB === "1" && !(e instanceof Failure || e instanceof z.ZodError))
    console.error(e.code, e.name, e.stack?.split("\n")[1]);
  if (
    /^(08|57P|ECONN|ETIMEDOUT|ENOTFOUND|EAI_AGAIN)/.test(e.code || "") ||
    /connection terminated|connection timeout|fetch failed/i.test(
      e.message || "",
    )
  ) {
    res
      .status(503)
      .json({ error: "Supabase is unavailable. Reconnect and retry." });
    return;
  }
  const invalid = e instanceof z.ZodError;
  res
    .status(
      e instanceof Failure
        ? e.code
        : invalid
          ? 400
          : e.code === "23505"
            ? 409
            : 500,
    )
    .json({
      error:
        e instanceof Failure
          ? e.message
          : invalid
            ? "Check " + e.issues[0].path.join(".") + ": " + e.issues[0].message
            : e.code === "23505"
              ? "Already registered or submitted."
              : "Something went wrong. Please retry.",
    });
};
app.use(errors);
let nextRetention = 0;
let working = false;
async function worker() {
  if (working) return;
  working = true;
  try {
    await tick(pool, signal);
    if (Date.now() >= nextRetention) {
      nextRetention = Date.now() + 3600000;
      (await retention(pool)).forEach(signal);
    }
    await pool.query(
      "update offers set status='expired' where status='pending' and expires<=now()",
    );
  } finally {
    working = false;
  }
}
try {
  await pool.query("select id,onboarding from accounts limit 1");
  await pool.query("select post from searches limit 1");
  await pool.query("select uid,deleted_at from quick_drafts limit 1");
  if (live) {
    const role = await pool.query(
      "select current_user as login,current_schema as namespace",
    );
    if (
      role.rows[0].login !== "basqo_runtime" ||
      role.rows[0].namespace !== "basqo"
    )
      throw Error("Unexpected live database");
    const boot = await pool.query(
      "select value->>'project' ref from platform_settings where key='deployment'",
    );
    if (boot.rows[0]?.ref !== new URL(env.SUPABASE_URL!).hostname.split(".")[0])
      throw Error("Unexpected live database");
    await pool.query("select auth_subject from accounts limit 1");
    await pool.query("select id from public.media_assets limit 1");
  }
} catch (error) {
  const code = (error as { code?: string }).code;
  const message = error instanceof Error ? error.message : "";
  const category = /tenant or user not found/i.test(message)
    ? "Unknown pooler tenant"
    : /password authentication/i.test(message)
      ? "Database login rejected"
      : /timeout/i.test(message)
        ? "Database timeout"
        : "Database unavailable";
  console.error(category, code?.match(/^[A-Z0-9_]+$/)?.[0] || "");
  process.exit(1);
}
if (live)
  setInterval(
    () =>
      void expireTickets().catch(() =>
        console.error("Storage maintenance unavailable"),
      ),
    60000,
  ).unref();
if (pushKey)
  setInterval(
    () =>
      void sendAlerts(pool).catch(() =>
        console.error("Background alerts unavailable"),
      ),
    10000,
  );
pool.on("error", () => console.error("PostgreSQL connection interrupted"));
setInterval(
  () => worker().catch(() => console.error("Background task failed")),
  5000,
);
app.listen(port, env.HOST || "0.0.0.0", () =>
  console.log("Basqo listening on", port),
);
