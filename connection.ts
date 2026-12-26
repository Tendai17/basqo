import { Pool } from "pg";
export const env = process.env,
  local = env.NODE_ENV !== "production" && !!env.LOCAL_DB;
export const privateStage =
  !local && env.ISOLATED_STAGING === "true" && env.BASQO_STAGE === "private";
export const live = !local && env.BASQO_STAGE === "live";
function runtimeUrl() {
  if (!live) return env.SUPABASE_DB_URL;
  const url = new URL(env.SUPABASE_DB_URL!);
  const project = new URL(env.SUPABASE_URL!).hostname.split(".")[0];
  // Keep the existing TLS session pooler host, switch to a dedicated live login.
  if (
    !env.LIVE_DB_PASSWORD ||
    !project ||
    !url.hostname.endsWith(".pooler.supabase.com") ||
    !url.username.endsWith("." + project)
  )
    throw Error("Configure the live role and matching Supabase session pooler");
  url.username = "basqo_runtime." + project;
  url.password = env.LIVE_DB_PASSWORD;
  return url.href;
}
export function connect(migrate = false) {
  const connectionString = local
    ? env.LOCAL_DB
    : migrate
      ? env.MIGRATION_DB_URL
      : runtimeUrl();
  if (
    !connectionString ||
    (!local &&
      (new URL(connectionString).search ||
        !["", "5432"].includes(new URL(connectionString).port)))
  )
    throw Error("Use a dedicated PostgreSQL URI, port 5432, no query options");
  return new Pool({
    connectionString,
    ssl: local
      ? false
      : { rejectUnauthorized: true, ca: env.DB_CA?.replaceAll("\\n", "\n") },
    max: 5,
    connectionTimeoutMillis: 15000,
    onConnect: async (client) => {
      await client.query(
        privateStage ? "SET search_path=basqo_review" : "SET search_path=basqo",
      );
      await client.query("SET statement_timeout=10000");
    },
  });
}
