import { Client } from "pg";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
const cfg = {
  host: "127.0.0.1",
  port: 55433,
  password: readFileSync(".data/test/key", "utf8"),
  user: "postgres",
};
const admin = new Client({ ...cfg, database: "postgres" });
const database = "trial" + Date.now();
await admin.connect();
await admin.query("create database " + database);
const db = new Client({ ...cfg, database });
await db.connect();
try {
  await db.query(
    "begin;create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,created_at timestamptz);create function auth.uid() returns uuid language sql as $$select null::uuid$$; create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);",
  );
  for (const f of [
    "db/001.sql",
    "db/002-portals.sql",
    "db/003-identity.sql",
    "db/004-live.sql",
    ...readdirSync("supabase/migrations")
      .filter((f) => f.endsWith(".sql"))
      .sort()
      .map((f) => "supabase/migrations/" + f),
  ]) {
    console.log(f);
    if (f.endsWith("marketplace_roles.sql")) {
      await db.query(`insert into auth.users(id) values(gen_random_uuid());
 insert into basqo.accounts(email,auth_subject,name,verified,client,provider) select 'fixture@example.org',id,'Owner',true,'{}','{}' from auth.users;
 insert into basqo.posts(owner,kind,terms,status) select id,'standard','{}','open' from basqo.accounts;`);
    }
    const sql = readFileSync(f, "utf8")
      .replace(/^BEGIN;|^COMMIT;/gm, "")
      .split("create schema if not exists geo;")[0];
    await db.query(sql);
  }
  await db.query(
    "insert into auth.users(id) values(gen_random_uuid()),(gen_random_uuid())",
  );
  assert.equal((await db.query("select * from public.profiles")).rowCount, 3);
  assert.equal((await db.query("select * from public.jobs")).rowCount, 1);
  assert.equal(
    (await db.query("select * from basqo.profile_separations")).rowCount,
    1,
  );
  assert.equal(
    (await db.query("select from storage.buckets where not public")).rowCount,
    10,
  );
  const users = (
    await db.query(
      "select id from auth.users where id not in(select auth_subject from basqo.accounts)",
    )
  ).rows;
  await db.query("set local role basqo_runtime;set search_path=basqo");
  for (const [i, side] of ["client", "provider"].entries()) {
    await db.query(
      `insert into accounts(auth_subject,email,name,verified,marketplace_role,preferred_portal) values($1,$2,'test',true,$3,$3)`,
      [users[i].id, side + "@example.org", side],
    );
    await db.query(
      "update accounts set " + side + "='{}' where marketplace_role=$1",
      [side],
    );
  }
  await db.query(`insert into posts(owner,kind,terms,status) select id,'standard','{}','open' from accounts where marketplace_role='client';
 insert into public.account_preferences(account) select id from accounts where marketplace_role is not null;`);
  assert.equal(
    (await db.query("select from public.activity_history")).rowCount,
    2,
  );
  const grant = (
    await db.query(
      "insert into storage_grants(operation,bucket,object_key) values('upload','avatars',gen_random_uuid()::text||'/'||gen_random_uuid()::text||'.webp') returning ticket",
    )
  ).rows[0];
  await db.query("set local role service_role");
  for (const count of [1, 0])
    assert.equal(
      (
        await db.query("select * from public.redeem_basqo_ticket($1)", [
          grant.ticket,
        ])
      ).rowCount,
      count,
    );
  await db.query("set local role authenticated");
  assert.equal((await db.query("select * from public.profiles")).rowCount, 0);
  assert.equal(
    (
      await db.query(
        "select has_table_privilege('public.messages','select') access",
      )
    ).rows[0].access,
    false,
  );
  console.log(
    "Populated upgrade, auth provisioning, restricted runtime, history, media grants, replay rejection and private views passed",
  );
} finally {
  await db.query("rollback");
  await db.end();
  await admin.query("drop database " + database);
  await admin.end();
}
