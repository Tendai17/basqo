import { connect } from "./connection.ts";
import { readFileSync } from "node:fs";
const pool = connect(true);
await pool.query(readFileSync("db/001.sql", "utf8"));
await pool.query(readFileSync("db/002-portals.sql", "utf8"));
if (
  !(await pool.query("select to_regclass('basqo.searches') as ready")).rows[0]
    .ready
)
  await pool.query(
    "BEGIN;\n" +
      readFileSync(
        "supabase/migrations/20261226172854_quick_matching.sql",
        "utf8",
      ) +
      "\nCOMMIT;",
  );
if (
  !(await pool.query("select to_regclass('basqo.registration_roles') as ready"))
    .rows[0].ready
)
  await pool.query(
    "BEGIN;\n" +
      readFileSync(
        "supabase/migrations/20261227054606_marketplace_roles.sql",
        "utf8",
      ) +
      "\nCOMMIT;",
  );
if (process.env.LOCAL_DB)
  await pool.query(
    "alter table basqo.accounts add column if not exists auth_subject uuid",
  );
if (
  !(await pool.query("select to_regclass('public.media_assets') as present"))
    .rows[0].present
) {
  for (const file of [
    "20261227070531_marketplace_dashboard.sql",
    "20261227071036_skill_catalogue.sql",
  ])
    await pool.query(
      "BEGIN;\n" +
        readFileSync("supabase/migrations/" + file, "utf8") +
        "\nCOMMIT;",
    );
}
if (process.env.LOCAL_DB)
  await pool.query(
    "create table if not exists basqo.fixture_storage(id uuid primary key references public.media_assets,data bytea not null)",
  );
if (
  !(
    await pool.query(
      "select 1 from information_schema.columns where table_schema='basqo' and table_name='accounts' and column_name='phone'",
    )
  ).rowCount
)
  await pool.query(
    readFileSync(
      "supabase/migrations/20261227121744_phone_identity.sql",
      "utf8",
    ),
  );
if (
  !(
    await pool.query(
      "select to_regclass('basqo.account_normalized_email') ready",
    )
  ).rows[0].ready
)
  await pool.query(
    "begin;" +
      readFileSync(
        "supabase/migrations/20261227141213_exclusive_portals.sql",
        "utf8",
      ) +
      "commit;",
  );
if (
  !(await pool.query("select to_regclass('basqo.quick_drafts') ready")).rows[0]
    .ready
)
  await pool.query(
    "begin;" +
      readFileSync(
        "supabase/migrations/20261227173939_flexible_scheduling.sql",
        "utf8",
      ) +
      "commit;",
  );
if (
  !(await pool.query("select to_regclass('basqo.post_retention') ready"))
    .rows[0].ready
)
  await pool.query(
    "begin;" +
      readFileSync(
        "supabase/migrations/20261229124933_listing_management.sql",
        "utf8",
      ) +
      "commit;",
  );
await pool.end();
