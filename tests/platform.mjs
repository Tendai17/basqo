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
    "begin;create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,created_at timestamptz,email text,phone text,phone_confirmed_at timestamptz,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql as $$select null::uuid$$; create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);",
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
 insert into basqo.accounts(email,auth_subject,name,verified,client,provider) select 'fixture@example.org',id,'Owner',true,'{}',null from auth.users;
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
    0,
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
  await db.query(`insert into posts(owner,kind,terms,status) select id,'standard','{}','open' from accounts where marketplace_role='client' and name='test';
 insert into public.account_preferences(account) select id from accounts where name='test';`);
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
  await db.query("reset role");
  for (const [i, side] of ["client", "provider"].entries()) {
    const result = await db.query(
      "select user_id from public." +
        side +
        "_profiles where user_id=$1 and profile is not null",
      [users[i].id],
    );
    assert.equal(result.rowCount, 1);
    assert.equal(
      (await db.query("select id from auth.users where id=$1", [users[i].id]))
        .rowCount,
      1,
    );
  }
  await db.query("update auth.users set phone='263770000001' where id=$1", [
    users[0].id,
  ]);
  assert.equal(
    (
      await db.query("select phone from basqo.accounts where auth_subject=$1", [
        users[0].id,
      ])
    ).rows[0].phone,
    null,
  );
  await db.query("update auth.users set phone_confirmed_at=now() where id=$1", [
    users[0].id,
  ]);
  assert.equal(
    (
      await db.query("select phone from basqo.accounts where auth_subject=$1", [
        users[0].id,
      ])
    ).rows[0].phone,
    "+263770000001",
  );
  assert.equal(
    (
      await db.query(
        "select has_column_privilege('basqo_runtime','basqo.accounts','marketplace_role','update') allowed",
      )
    ).rows[0].allowed,
    false,
  );
  for (const table of ["service_visits", "project_steps", "quick_drafts"]) {
    const { rows } = await db.query(
      "select relrowsecurity,has_table_privilege('basqo_runtime',oid,'insert') writable,has_table_privilege('authenticated',oid,'select') exposed,has_table_privilege('anon',oid,'select') anonymous from pg_class where oid=$1::regclass",
      ["basqo." + table],
    );
    assert.deepEqual(rows[0], {
      relrowsecurity: true,
      writable: true,
      exposed: false,
      anonymous: false,
    });
  }
  await db.query("set local role basqo_runtime");
  const post = (
    await db.query(
      "select id,owner from basqo.posts where status='open' limit 1",
    )
  ).rows[0];
  const remove =
    "update basqo.posts set status='closed',deleted_at=now(),deleted_by=owner where id=$1";
  await db.query("savepoint unauthorized");
  await assert.rejects(db.query(remove, [post.id]), { code: "42501" });
  await db.query("rollback to unauthorized");
  await db.query("select set_config('basqo.listing_actor',$1,true)", [
    post.owner,
  ]);
  assert.equal((await db.query(remove, [post.id])).rowCount, 1);
  await db.query(
    "insert into basqo.quick_drafts(uid,slot,payload) values($1,'new','{}')",
    [post.owner],
  );
  await db.query(
    "select set_config('basqo.listing_actor',gen_random_uuid()::text,true)",
  );
  assert.equal(
    (await db.query("select * from basqo.quick_drafts")).rowCount,
    0,
  );
  const restore =
    "update basqo.posts set status='draft',deleted_at=null,deleted_by=null,restored_at=now() where id=$1";
  assert.equal((await db.query(restore, [post.id])).rowCount, 0);
  await db.query("select set_config('basqo.listing_actor',$1,true)", [
    post.owner,
  ]);
  assert.equal((await db.query(restore, [post.id])).rowCount, 1);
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
