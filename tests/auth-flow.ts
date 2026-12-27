import type { PoolClient } from "pg";
import type { Request, Response as ServerResponse } from "express";
import assert from "node:assert/strict";
import { wrongPortal } from "../src/shared.ts";

// Drive the production Supabase SDK, PKCE and restricted SQL role with an
// isolated Auth transport. Never send an email or request real credentials.
export async function checkIdentity(c: PoolClient) {
  Object.assign(process.env, {
    IDENTITY_SOURCE: "supabase",
    SESSION_KEY: crypto.randomUUID(),
    SUPABASE_URL: "https://example.invalid",
    SUPABASE_PUBLISHABLE_KEY: "test-placeholder",
  });
  const { authenticate, changePassword, attachSession, checkSession } =
    await import("../identity.ts");
  const tab = crypto.randomUUID();
  const cleared: string[] = [];
  let sid = "";
  let cookie = "",
    uid = "";
  const res = {
    cookie(name: string, v: string) {
      cookie = name + "=" + v;
    },
    clearCookie(name: string) {
      cleared.push(name);
      cookie = "";
    },
  } as unknown as ServerResponse;
  const request = (
    path: string,
    body: Record<string, string | boolean>,
    tabId: string = tab,
  ) =>
    authenticate(
      c,
      {
        body,
        path: "/auth/" + path,
        headers: { cookie, "x-basqo-tab": tabId },
      } as unknown as Request,
      res,
      path,
      "https://basqo.example",
      async (id, _staff, session) => {
        uid = id;
        sid = crypto.randomUUID();
        assert.ok(session);
        await c.query("insert into sessions(id,uid) values($1,$2)", [sid, id]);
        await attachSession(c, sid, session);
      },
    );
  const fetchOriginal = globalThis.fetch;
  try {
    for (const side of ["client", "provider"] as const) {
      const other = side === "client" ? "provider" : "client";
      for (const kind of ["google", "facebook", "email", "phone"]) {
        uid = "";
        const user = {
          id: crypto.randomUUID(),
          email: kind === "phone" ? "" : kind + "-" + side + "@example.org",
          phone:
            kind === "phone"
              ? side === "client"
                ? "263770000001"
                : "263770000002"
              : "",
          phone_confirmed_at: "",
          email_confirmed_at: new Date().toISOString(),
          identities: [{ provider: kind }],
        };
        let create = false,
          refreshed = false;
        globalThis.fetch = async (input, init) => {
          const url = new URL(String(input));
          assert.equal(url.origin, "https://example.invalid");
          switch (url.pathname) {
            case "/auth/v1/settings":
              return Response.json({
                external: { google: true, facebook: true, phone: true },
                phone_autoconfirm: false,
                mailer_autoconfirm: false,
              });
            case "/auth/v1/otp": {
              const payload = JSON.parse(String(init?.body));
              assert.equal(payload.phone, "+" + user.phone);
              assert.equal(payload.channel, "sms");
              assert.equal(payload.create_user, create);
              return Response.json({});
            }
            case "/auth/v1/signup":
              return Response.json({ ...user, email_confirmed_at: null });
            case "/auth/v1/user":
              return Response.json(user);
            case "/auth/v1/verify":
            case "/auth/v1/token":
              if (url.searchParams.get("grant_type") === "refresh_token") {
                assert.equal(
                  JSON.parse(String(init?.body)).refresh_token,
                  "test-refresh",
                );
                refreshed = true;
              } else if (kind === "phone") {
                const payload = JSON.parse(String(init?.body));
                assert.equal(payload.type, "sms");
                assert.equal(payload.phone, "+" + user.phone);
                if (payload.token !== "123456")
                  return Response.json({ message: "expired" }, { status: 403 });
              }
              if (url.searchParams.get("grant_type") === "pkce")
                assert.ok(JSON.parse(String(init?.body)).code_verifier);
              return Response.json({
                access_token: [
                  "{}",
                  JSON.stringify({
                    exp: refreshed ? Math.floor(Date.now() / 1000) + 3600 : 1,
                  }),
                  "fixture",
                ]
                  .map((s) => Buffer.from(s).toString("base64url"))
                  .join("."),
                token_type: "bearer",
                refresh_token: refreshed ? "rotated" : "test-refresh",
                expires_in: 3600,
                user,
              });
            case "/auth/v1/logout":
              return new Response(null, { status: 204 });
            default:
              throw Error("Unexpected request " + url.pathname);
          }
        };
        const next = "/" + side + "/quick-jobs",
          login = {
            email: user.email,
            password: crypto.randomUUID(),
            side: other,
          };
        const sms = { side, next, phone: "0" + user.phone.slice(3) };
        const code = { code: "123456", side: other, phone: "+263770000009" };
        if (kind === "phone") {
          await assert.rejects(
            request("phone", { side, phone: "abc" }),
            /country code/,
          );
          await request("phone", sms);
          await assert.rejects(request("phone-verify", code), /Sign-in failed/);
          user.phone_confirmed_at = new Date().toISOString();
          await assert.rejects(request("phone-verify", code), /account review/);
          create = true;
          await request("phone", { ...sms, signup: true, confirmed: true });
          assert.ok(!cookie.includes(user.phone));
          await assert.rejects(
            request("phone-verify", code, crypto.randomUUID()),
            /expired/,
          );
          await assert.rejects(
            request("phone-verify", { code: "000000" }),
            /expired/,
          );
        } else if (kind !== "email") {
          const { external } = await request(kind, {
            side,
            next,
            signup: true,
            confirmed: true,
          });
          const url = new URL(external!);
          assert.equal(url.searchParams.get("provider"), kind);
          assert.equal(
            url.searchParams.get("redirect_to"),
            "https://basqo.example/auth/callback",
          );
          if (kind === "facebook")
            assert.equal(url.searchParams.get("scopes"), "email");
          assert.ok(url.searchParams.get("code_challenge"));
          await assert.rejects(
            request("callback", code, crypto.randomUUID()),
            /expired/,
          );
          const original = cookie;
          cookie += "x1";
          await assert.rejects(
            request("callback", { code: "fake", side: other }),
            /expired/,
          );
          cookie = original;
        } else {
          await request("join", { ...login, side, next, confirmed: true });
          assert.equal(
            (
              await c.query(
                "select side from registration_roles where subject=$1",
                [user.id],
              )
            ).rows[0].side,
            side,
          );
          await assert.rejects(request("login", login), {
            message: wrongPortal(side),
          });
          await request("join", { ...login, side, next, confirmed: true });
        }
        assert.equal(uid, "");
        const newTab = kind === "email" && side === "client";
        const callbackTab = newTab ? crypto.randomUUID() : tab;
        if (newTab) {
          const original = cookie;
          cookie += "; " + original.replace(tab, crypto.randomUUID());
          await assert.rejects(
            request("callback", code, callbackTab),
            /expired/,
          );
          cookie = original;
        }
        cleared.length = 0;
        const result = await request(
          kind === "phone"
            ? "phone-verify"
            : kind === "email" && !newTab
              ? "verify"
              : "callback",
          code,
          callbackTab,
        );
        assert.deepEqual(
          cleared,
          newTab
            ? ["bq_intent_" + callbackTab, "bq_intent_" + tab]
            : ["bq_intent_" + tab],
        );
        assert.equal(result.next, next);
        assert.equal(result.side, side);
        assert.ok(uid);
        const account = uid;
        assert.equal(await checkSession(c, sid), true);
        assert.equal(refreshed, true);
        assert.equal(await checkSession(c, sid), true);
        if (kind === "phone") {
          const original = user.phone;
          user.phone = "263770000009";
          assert.equal(await checkSession(c, sid), false);
          user.phone = original;
        }
        if (kind === "email") {
          await assert.rejects(
            request("join", {
              ...login,
              email: " " + user.email.toUpperCase() + " ",
              confirmed: true,
            }),
            /may already exist/,
          );
          // A linked Google login proves ownership through the existing UUID.
          user.identities.push({ provider: "google" });
          await request("google", {
            side: other,
            signup: true,
            confirmed: true,
          });
          const linked = await request("callback", { code: "linked" });
          assert.equal(linked.side, side);
          assert.equal(uid, account);
          const realId = user.id;
          user.id = crypto.randomUUID();
          await request("google", {
            side: other,
            signup: true,
            confirmed: true,
          });
          await assert.rejects(
            request("callback", { code: "different" }),
            /account review/,
          );
          assert.equal(
            (
              await c.query(
                "select count(*)::int n from accounts where email=$1",
                [user.email],
              )
            ).rows[0].n,
            1,
          );
          user.id = realId;
          await changePassword(c, account, user.email, {
            current: login.password,
            password: crypto.randomUUID(),
          });
          await assert.rejects(
            changePassword(c, crypto.randomUUID(), user.email, {
              current: login.password,
              password: crypto.randomUUID(),
            }),
          );
        }
        uid = "";
        await assert.rejects(request("callback", { code: "fake" }), /expired/);
        if (kind === "phone") {
          create = false;
          assert.deepEqual(
            (
              await c.query("select email,phone from accounts where id=$1", [
                account,
              ])
            ).rows,
            [{ email: null, phone: "+" + user.phone }],
          );
          await request("phone", sms);
          await request("phone-verify", code);
          assert.equal(uid, account);
          uid = "";
          await request("phone", { ...sms, side: other });
          await assert.rejects(request("phone-verify", code), {
            message: wrongPortal(side),
          });
        } else if (kind === "email")
          await assert.rejects(request("login", login), {
            message: wrongPortal(side),
          });
        else {
          await request(kind, { side: other });
          const returned = await request("callback", { code: "fake", side });
          assert.equal(returned.side, side);
          assert.equal(uid, account);
          uid = "";
        }
        assert.equal(uid, "");
        assert.deepEqual(
          (
            await c.query(
              "select id,marketplace_role from accounts where auth_subject=$1",
              [user.id],
            )
          ).rows,
          [{ id: account, marketplace_role: side }],
        );
      }
    }
    console.log(
      "Supabase SDK with simulated Auth responses passed for Google and Facebook PKCE, phone OTP, email verification, tamper protection and both wrong portals",
    );
  } finally {
    globalThis.fetch = fetchOriginal;
  }
}
