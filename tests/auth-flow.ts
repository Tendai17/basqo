import type { PoolClient } from "pg";
import type { Request, Response as ServerResponse } from "express";
import assert from "node:assert/strict";
import { wrongPortal } from "../src/shared.ts";

// Drive the production Supabase SDK, PKCE and restricted SQL role with an
// isolated Auth transport. Never send an email or request real credentials.
export async function checkIdentity(c: PoolClient) {
  Object.assign(process.env, {
    IDENTITY_SOURCE: "supabase",
    GOOGLE_ENABLED: "true",
    SESSION_KEY: crypto.randomUUID(),
    SUPABASE_URL: "https://example.invalid",
    SUPABASE_PUBLISHABLE_KEY: "test-placeholder",
  });
  const { authenticate, changePassword } = await import("../identity.ts");
  let cookie = "",
    uid = "";
  const res = {
    cookie(name: string, v: string) {
      cookie = name + "=" + v;
    },
    clearCookie() {
      cookie = "";
    },
  } as unknown as ServerResponse;
  const request = (path: string, body: Record<string, string>) =>
    authenticate(
      c,
      { body, headers: { cookie } } as Request,
      res,
      path,
      "https://basqo.example",
      async (id) => {
        uid = id;
      },
    );
  const fetchOriginal = globalThis.fetch;
  try {
    for (const side of ["client", "provider"] as const) {
      const other = side === "client" ? "provider" : "client";
      for (const kind of ["google", "email"]) {
        uid = "";
        const user = {
          id: crypto.randomUUID(),
          email: kind + "-" + side + "@example.org",
          email_confirmed_at: new Date().toISOString(),
          identities: [{ provider: kind }],
        };
        globalThis.fetch = async (input, init) => {
          const url = new URL(String(input));
          assert.equal(url.origin, "https://example.invalid");
          switch (url.pathname) {
            case "/auth/v1/settings":
              return Response.json({ mailer_autoconfirm: false });
            case "/auth/v1/signup":
              return Response.json({ ...user, email_confirmed_at: null });
            case "/auth/v1/user":
              return Response.json(user);
            case "/auth/v1/verify":
            case "/auth/v1/token":
              if (url.searchParams.get("grant_type") === "pkce")
                assert.ok(JSON.parse(String(init?.body)).code_verifier);
              return Response.json({
                access_token: "test-token",
                token_type: "bearer",
                refresh_token: "test-refresh",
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
        if (kind === "google") {
          const { external } = await request("google", { side, next });
          const url = new URL(external!);
          assert.equal(url.searchParams.get("provider"), "google");
          assert.ok(url.searchParams.get("code_challenge"));
          const original = cookie;
          cookie += "x1";
          await assert.rejects(
            request("callback", { code: "fake", side: other }),
            /expired/,
          );
          cookie = original;
        } else {
          await request("join", { ...login, side, next });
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
          await request("join", { ...login, side, next });
        }
        assert.equal(uid, "");
        const result = await request(
          kind === "google" ? "callback" : "verify",
          { code: "123456", side: other },
        );
        assert.equal(result.next, next);
        assert.equal(result.side, side);
        assert.ok(uid);
        const account = uid;
        if (kind === "email") {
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
        await request("google", { side: other });
        await assert.rejects(request("callback", { code: "fake", side }), {
          message: wrongPortal(side),
        });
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
      "Supabase SDK with simulated Auth responses passed for Google PKCE, email verification, tamper protection and both wrong portals",
    );
  } finally {
    globalThis.fetch = fetchOriginal;
  }
}
