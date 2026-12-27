// One-time deployment template for a verified, password-only Supabase identity.
// Replace both fingerprints at deploy time. Replace the function with the
// normal storage handler as soon as the single non-upserting import succeeds.
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
async function digest(value) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
Deno.serve(async (req) => {
  const denied = new Response(null, { status: 403 });
  try {
    if (req.method !== "POST") return denied;
    const { proof, id, email, password_hash } = await req.json();
    if (!proof || (await digest(proof)) !== "PROOF_DIGEST") return denied;
    if (!id || !email || (await digest(id + "|" + email)) !== "IDENTITY_DIGEST")
      return denied;
    const url = Deno.env.get("SUPABASE_URL");
    if (url !== "https://tuksaoukpzozvmgmoppc.supabase.co") return denied;
    const db = new URL(Deno.env.get("SUPABASE_DB_URL"));
    if (!password_hash)
      return Response.json({ host: db.hostname, ready: true });
    const auth = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), {
      auth: { persistSession: false, autoRefreshToken: false },
    }).auth;
    const { data, error } = await auth.admin.createUser({
      id,
      email,
      password_hash,
      email_confirm: true,
    });
    return Response.json(
      {
        ok: data?.user?.id === id && !!data.user.email_confirmed_at,
        code: error?.code,
      },
      { status: error ? 400 : 200 },
    );
  } catch {
    return denied;
  }
});
