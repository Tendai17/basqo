import { checkIdentity } from "./auth-flow.ts";
// Exercise a populated migration and both owner choices without touching
// other schemas. The entire fixture (including roles) is rolled back.
import { Pool } from "pg";
import { readFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import { claim, separate } from "./legacy-separation.ts";
const pool = new Pool({
  user: "postgres",
  host: "127.0.0.1",
  port: 55433,
  database: "postgres",
  password: readFileSync(".data/test/key", "utf8"),
});
const c = await pool.connect();
const sql = (file: string) =>
  readFileSync(file, "utf8")
    .replace(/^BEGIN;|^COMMIT;/gm, "")
    .replaceAll("basqo", "migration_trial");
try {
  await c.query("begin");
  await c.query("create role anon;create role authenticated");
  for (const f of [
    "db/001.sql",
    "db/002-portals.sql",
    "db/003-identity.sql",
    "db/004-live.sql",
    "supabase/migrations/20261226172854_quick_matching.sql",
  ])
    await c.query(sql(f));
  const old = [];
  for (const keep of ["client", "provider"] as const) {
    const row = (
      await c.query(
        `insert into accounts(email,auth_subject,name,verified,client,provider,preferred_portal,onboarding)
 values($1,gen_random_uuid(),'Example',true,'{"name":"Client"}','{"name":"Provider"}','provider','{"clientPrivate":{"town":"Harare"},"providerPrivate":{"town":"Gweru"}}') returning id,email,verified`,
        [keep + "@example.org"],
      )
    ).rows[0];
    const job = (
      await c.query(
        "insert into posts(owner,kind,terms,status) values($1,'standard','{}','open') returning id",
        [row.id],
      )
    ).rows[0];
    await c.query(
      "insert into availability_sessions(provider,state,settings) values($1,'Available','{}')",
      [row.id],
    );
    old.push({ keep, row, job });
  }
  await c.query(
    sql("supabase/migrations/20261227054606_marketplace_roles.sql"),
  );
  assert.equal(
    (
      await c.query(
        "select from account_backup_31 where client is not null and provider is not null",
      )
    ).rowCount,
    2,
  );
  assert.equal(
    (
      await c.query(
        "select from accounts where marketplace_role is null and client is null and provider is null",
      )
    ).rowCount,
    2,
  );
  await c.query(sql("supabase/migrations/20261227121744_phone_identity.sql"));
  await c.query("set local role migration_trial_runtime");
  assert.equal(
    (
      await c.query(
        "select has_table_privilege('account_backup_31','select') as allowed",
      )
    ).rows[0].allowed,
    false,
  );
  for (const { keep, row, job } of old) {
    const side = keep === "client" ? "provider" : "client",
      email = side + "-new@example.org";
    const { pairing } = await separate(
      c,
      row,
      { keep, email },
      () => crypto.randomUUID().replaceAll("-", "").repeat(2),
      (s) => s,
    );
    const second = (
      await c.query(
        "insert into accounts(email,auth_subject,name,verified,marketplace_role,preferred_portal) values($1,gen_random_uuid(),'Example',true,$2,$2) returning id,verified,email,marketplace_role",
        [email, side],
      )
    ).rows[0];
    await assert.rejects(
      claim(
        c,
        { ...second, email: "not-owner@example.org" },
        pairing,
        (s) => s,
      ),
    );
    await assert.rejects(
      claim(c, { ...second, verified: false }, pairing, (s) => s),
    );
    await claim(c, second, pairing, (s) => s);
    await assert.rejects(claim(c, second, pairing, (s) => s));
    const provider = keep === "provider" ? row.id : second.id;
    assert.equal(
      (
        await c.query(
          "select from availability_sessions where provider=$1 and state='Offline'",
          [provider],
        )
      ).rowCount,
      1,
    );
    const buyer = keep === "client" ? row.id : second.id;
    assert.equal(
      (
        await c.query(
          "select from posts where id=$1 and owner=$2 and status='open'",
          [job.id, buyer],
        )
      ).rowCount,
      1,
    );
    for (const id of [row.id, second.id]) {
      const a = (await c.query("select * from accounts where id=$1", [id]))
        .rows[0];
      assert.equal(a.marketplace_role, id === row.id ? keep : side);
      assert.ok(a[a.marketplace_role]);
      assert.deepEqual(Object.keys(a.onboarding), [
        a.marketplace_role + "Private",
      ]);
    }
  }
  await c.query("reset role");
  await c.query(
    sql("supabase/migrations/20261227141213_exclusive_portals.sql"),
  );
  await c.query("set local role migration_trial_runtime");
  await checkIdentity(c);
  console.log(
    "Migration passed under restricted runtime permissions for both owner choices, backup isolation, verified identities, replay denial and job ownership",
  );
} finally {
  await c.query("rollback");
  c.release();
  await pool.end();
}
