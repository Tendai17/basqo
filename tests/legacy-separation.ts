import type { PoolClient } from "pg";
import { z } from "zod";
import { ensure } from "../matching.ts";
import type { Side } from "../src/shared.ts";

type Identity = {
  id: string;
  email: string | null;
  marketplace_role: Side | null;
  verified: boolean;
};
export async function separate(
  c: PoolClient,
  me: Identity,
  body: unknown,
  generate: () => string,
  hash: (s: string) => string,
) {
  const data = z
    .object({ keep: z.enum(["client", "provider"]), email: z.email().max(254) })
    .parse(body);
  const email = data.email.toLowerCase();
  ensure(
    me.verified && !me.marketplace_role && email !== me.email,
    "Choose a different email for the second account.",
    403,
  );
  const code = generate();
  const result = await c.query(
    "update profile_separations set destination=$2,keep_side=$3,proof=$4,expires=now()+interval '30 minutes' where original=$1 and completed is null returning original",
    [me.id, email, data.keep, hash(code)],
  );
  ensure(result.rowCount);
  return { pairing: code };
}
export async function claim(
  c: PoolClient,
  me: Identity,
  code: unknown,
  hash: (s: string) => string,
) {
  ensure(
    me.verified && me.email && me.marketplace_role,
    "Verify the second account by email.",
    403,
  );
  const x = (
    await c.query(
      `select x.* from profile_separations x join accounts a on a.id=x.original
 where proof=$1 and destination=$2 and keep_side<>$3 and claimed_by is null and expires>clock_timestamp()
 and a.active and a.verified and a.marketplace_role is null and a.id<>$4 for update of x,a`,
      [
        hash(z.string().trim().length(64).parse(code)),
        me.email,
        me.marketplace_role,
        me.id,
      ],
    )
  ).rows[0];
  ensure(x, "Check your code, verified email and account type.");
  const other = (
    await c.query(
      "select id from accounts where id=$1 and email=$2 and active and verified and client is null and provider is null and role is null and onboarding='{}' for update",
      [me.id, me.email],
    )
  ).rows[0];
  ensure(other, "Use a newly verified account before starting its profile.");
  await c.query(
    "update profile_separations set claimed_by=$2,completed=now(),proof=null where original=$1",
    [x.original, me.id],
  );
  for (const side of ["client", "provider"] as const) {
    const owner = x.keep_side === side ? x.original : me.id;
    const metadata = Object.fromEntries(
      Object.entries(x.onboarding).filter(
        ([k]) => k === side + "Private" || k === side + "Draft",
      ),
    );
    await c.query(
      "update accounts set marketplace_role=$2,preferred_portal=$2,client=$3,provider=$4,onboarding=$5,available=null where id=$1",
      [
        owner,
        side,
        side === "client" ? x.client : null,
        side === "provider" ? x.provider : null,
        metadata,
      ],
    );
  }
  await c.query(
    "update posts set owner=$2 where owner=$1 and (kind='service')=$3",
    [x.original, me.id, me.marketplace_role === "provider"],
  );
  await c.query(
    "update availability_sessions set state='Offline',starts=null,ends=null,provider=$2 where provider=$1",
    [x.original, me.marketplace_role === "provider" ? me.id : x.original],
  );
  await c.query("delete from sessions where uid=$1", [x.original]);
  await c.query(
    "insert into audit(uid,action,subject,reason) values($1,'separate accounts',$2,'Both identities confirmed')",
    [me.id, x.original],
  );
  return {};
}
