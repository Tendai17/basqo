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
await pool.end();
