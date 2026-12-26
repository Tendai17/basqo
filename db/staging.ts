// Generate an additive migration for a fresh isolated namespace only.
import { readFileSync } from "node:fs";
const tables = readFileSync("db/001.sql", "utf8")
  .replace(/^BEGIN;|^COMMIT;/gm, "")
  .replaceAll("basqo", "basqo_review")
  .replace("CREATE SCHEMA IF NOT EXISTS", "CREATE SCHEMA");
const portals = readFileSync("db/002-portals.sql", "utf8").replaceAll(
  "basqo.",
  "basqo_review.",
);
const grants = readFileSync("db/grants.sql", "utf8").replaceAll(
  "basqo",
  "basqo_review",
);
console.log(
  tables +
    portals +
    "\nCREATE ROLE basqo_review_runtime NOLOGIN NOINHERIT NOCREATEDB NOCREATEROLE;\n" +
    grants +
    "\nSET LOCAL search_path=public;",
);
