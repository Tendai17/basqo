import { live } from "./connection.ts";
import type { PoolClient, Pool } from "pg";
import { z } from "zod";
import { evaluate, type Point } from "./src/quick.ts";
import type { Terms } from "./src/shared.ts";

export class Failure extends Error {
  constructor(
    message: string,
    public code = 409,
  ) {
    super(message);
  }
}
export function ensure(
  ok: unknown,
  message = "This action is unavailable. Refresh and try again.",
  code = 409,
): asserts ok {
  if (!ok) throw new Failure(message, code);
}
const small = z.string().trim().max(160),
  time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const point = z
  .tuple([z.number().min(-23).max(-15), z.number().min(24).max(34)])
  .transform(([a, b]): Point => [
    Math.round(a * 100) / 100,
    Math.round(b * 100) / 100,
  ])
  .optional();
export const preferences = z.object({
  area: small.min(1),
  radius: z.coerce.number().min(1).max(500).default(25),
  point,
  categories: z.string().max(1000).default(""),
  remote: z.boolean().default(true),
  minimum: z.coerce
    .number()
    .min(0)
    .max(1000000)
    .default(0)
    .transform((n) => Math.round(n * 100)),
  capacity: z.coerce.number().int().min(1).max(20).default(1),
  from: time.default("00:00"),
  until: time.or(z.literal("24:00")).default("24:00"),
  days: z
    .array(z.number().int().min(0).max(6))
    .min(1)
    .max(7)
    .default([0, 1, 2, 3, 4, 5, 6]),
});
const config = (key: string, def: number, max: number) =>
  Math.max(1, Math.min(max, Math.floor(Number(process.env[key]) || def)));
const batch = config("QUICK_BATCH", 3, 20),
  delay = config("QUICK_WAVE_SECONDS", 60, 3600),
  threshold = config("QUICK_THRESHOLD", 65, 100);
type Job = {
  id: string;
  terms: Terms;
  owner: string;
  version: number;
  expires: Date;
  status: string;
};
const terminal = ["declined", "expired", "unavailable", "closed", "hired"];
export function engine(c: PoolClient, changes: Set<string>) {
  const rows = async (sql: string, ...args: unknown[]) =>
    (await c.query(sql, args)).rows;
  const one = async (sql: string, ...args: unknown[]) =>
    (await rows(sql, ...args))[0];
  const notify = async (uid: string, body: string, id: string) => {
    await rows(
      "insert into notices(uid,body,path) values($1,$2,$3)",
      uid,
      body,
      "/jobs/" + id,
    );
    changes.add(uid);
  };
  async function rank(p: Job, provider?: string, override?: string) {
    const people = await rows(
      `select a.id,a.provider,s.settings,j.point,${live ? "basqo.kilometres(j.point,s.settings->'point')" : "null"} as geo_distance,
 (select count(*)::int from orders o where o.provider=a.id and o.status='completed' and o.terms->>'category'=$3) completed,
 (select case when count(*)>=5 then avg(rating)::float end from reviews where subject=a.id) rating,
 array(select o.terms from orders o where o.provider=a.id and o.status not in ('completed','cancelled')) bookings
 from accounts a join availability_sessions s on s.provider=a.id join searches j on j.post=$1
 where a.marketplace_role='provider' and a.active and a.verified and a.provider is not null and a.id<>$2 and ($4::uuid is null or a.id=$4)
 and a.available>clock_timestamp() and s.starts<=clock_timestamp() and s.ends>clock_timestamp()
 and s.state in ('Available now','Available later')
 and exists(select from accounts where id=$2 and marketplace_role='client' and active and verified)
 and not exists(select from blocks where (uid=$2 and target=a.id) or (target=$2 and uid=a.id))
 and not exists(select from candidates old where old.post=$1 and old.provider=a.id and old.state='declined' and not old.opted_in)
 and not exists(select from offers old where old.post=$1 and old.provider=a.id and old.status='passed')`,
      p.id,
      p.owner,
      p.terms.category,
      provider || null,
    );
    const t = { ...p.terms, start: override || p.terms.start },
      start = Date.parse(t.start);
    return people
      .flatMap((a) => {
        const conflicts = a.bookings.filter((x: Terms) => {
          const other = Date.parse(x.start);
          return (
            other < start + t.duration * 60000 &&
            other + x.duration * 60000 > start
          );
        });
        if (conflicts.length >= a.settings.capacity) return [];
        const result = evaluate(
          t,
          a.provider,
          a.settings,
          a.point,
          { completed: a.completed, rating: a.rating },
          threshold,
          a.geo_distance,
        );
        return result ? [{ ...result, provider: a.id as string }] : [];
      })
      .sort(
        (a, b) => b.score - a.score || a.provider.localeCompare(b.provider),
      );
  }
  async function close(p: Job, state: string, winner?: string) {
    for (const x of await rows(
      `update candidates set state=case when provider=$4 then 'hired' else $3 end,considering=null
 where post=$1 and version=$2 and not(state=any($5)) returning provider,notified`,
      p.id,
      p.version,
      state,
      winner || null,
      terminal,
    )) {
      if (x.notified && x.provider !== winner)
        await notify(
          x.provider,
          winner
            ? "Job filled"
            : state === "expired"
              ? "Quick job expired"
              : "Quick job changed or cancelled",
          p.id,
        );
    }
    changes.add(p.owner);
  }
  // Every caller locks the post before advancing its queue.
  async function dispatch(p: Job, force = false) {
    if (p.status !== "open" || +p.expires <= Date.now()) return;
    const search = await one(
      "select *,due<=now() ready from searches where post=$1",
      p.id,
    );
    if (!search) return;
    const candidates = await rows(
      `select *,deadline<=now() timed,considering<=now() elapsed from candidates where post=$1 and version=$2`,
      p.id,
      p.version,
    );
    const eligible = await rank(p);
    // Recheck pending revisions against their proposed slot, even if the original time was booked.
    for (const o of await rows(
      "select provider,details->>'start' proposed from offers where post=$1 and status='pending' and details->>'start'<>$2",
      p.id,
      p.terms.start,
    )) {
      const i = eligible.findIndex((a) => a.provider === o.provider);
      if (i !== -1) eligible.splice(i, 1);
      eligible.push(...(await rank(p, o.provider, o.proposed)));
    }
    const active = new Set(eligible.map((a) => a.provider));
    const prior = new Map(candidates.map((a) => [a.provider, a]));
    let slots = 0,
      waiting = 0;
    for (const a of candidates) {
      if (terminal.includes(a.state)) continue;
      if (!active.has(a.provider) || a.timed) {
        const status = a.timed ? "expired" : "unavailable";
        await rows(
          "update candidates set state=$3,considering=null where post=$1 and provider=$2 and version=$4",
          p.id,
          a.provider,
          status,
          p.version,
        );
        await rows(
          "update offers set status=$3 where post=$1 and provider=$2 and status='pending'",
          p.id,
          a.provider,
          a.timed ? "expired" : "stale",
        );
        if (a.notified) {
          slots++;
          await notify(
            a.provider,
            a.timed ? "Response window expired" : "Availability changed",
            p.id,
          );
        }
        changes.add(p.owner);
        continue;
      }
      if (a.elapsed) {
        await rows(
          "update candidates set state='viewed',considering=null where post=$1 and provider=$2 and version=$3",
          p.id,
          a.provider,
          p.version,
        );
        changes.add(p.owner);
        changes.add(a.provider);
      }
      if (a.notified) waiting++;
    }
    for (const x of await rows(
      "update offers set warned=true where post=$1 and status='pending' and expires between now() and now()+interval '2 minutes' and not warned returning provider",
      p.id,
    )) {
      for (const u of [x.provider, p.owner])
        await notify(u, "An offer expires soon", p.id);
    }
    for (const x of eligible)
      if (prior.get(x.provider)?.state === "unavailable") {
        await rows(
          "update candidates set state='queued',score=$4,reasons=$5,distance=$6,notified=null,delivered=null,viewed=null,deadline=null where post=$1 and version=$2 and provider=$3",
          p.id,
          p.version,
          x.provider,
          x.score,
          x.reasons,
          x.distance,
        );
        prior.get(x.provider)!.state = "queued";
        changes.add(p.owner);
      }
    const queue = eligible.filter(
      (x) =>
        !prior.has(x.provider) || prior.get(x.provider)?.state === "queued",
    );
    for (const x of queue)
      if (!prior.has(x.provider)) {
        await rows(
          "insert into candidates(post,version,provider,score,reasons,distance) values($1,$2,$3,$4,$5,$6)",
          p.id,
          p.version,
          x.provider,
          x.score,
          x.reasons,
          x.distance,
        );
        await rows(
          "update candidates set state='queued' where post=$1 and version=$2 and provider=$3",
          p.id,
          p.version,
          x.provider,
        );
        changes.add(p.owner);
      }
    if (!queue.length || (!force && !search.ready && !slots && waiting)) return;
    const size = search.ready || !waiting ? batch : Math.max(1, slots);
    await rows(
      "update searches set wave=wave+1,due=now()+$2*interval '1 second',watch=false where post=$1",
      p.id,
      delay,
    );
    if (search.watch)
      await notify(p.owner, "A professional is available", p.id);
    for (const x of queue.slice(0, size)) {
      await rows(
        `update candidates set state='notified',wave=$4,notified=now(),deadline=least($5::timestamptz,now()+interval '5 minutes')
 where post=$1 and version=$2 and provider=$3`,
        p.id,
        p.version,
        x.provider,
        search.wave + 1,
        p.expires,
      );
      await notify(x.provider, "New Quick Job matches your skills", p.id);
    }
    changes.add(p.owner);
  }
  return { rank, dispatch, close, notify };
}
export async function tick(pool: Pool, signal: (uid: string) => void) {
  const c = await pool.connect(),
    changes = new Set<string>();
  try {
    await c.query("begin");
    const q = engine(c, changes);
    const jobs = await c.query(
      `select p.* from posts p where kind='quick' and status='open' order by p.id for update skip locked`,
    );
    for (const p of jobs.rows) {
      if (+p.expires <= Date.now()) {
        await c.query("update posts set status='expired' where id=$1", [p.id]);
        await c.query(
          "update offers set status='expired' where post=$1 and status='pending'",
          [p.id],
        );
        await q.close(p, "expired");
      } else await q.dispatch(p);
    }
    const ended = await c.query(
      "update accounts set available=null where available<=now() returning id",
    );
    for (const x of ended.rows) changes.add(x.id);
    await c.query("commit");
    changes.forEach(signal);
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}
