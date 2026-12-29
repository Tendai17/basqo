import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { ensure, engine } from "./matching.ts";
import type { Side } from "./src/shared.ts";

const command = z.object({
  action: z.enum([
    "delete",
    "archive",
    "restore",
    "purge",
    "cancel",
    "pause",
    "resume",
    "duplicate",
    "package",
  ]),
  reason: z.string().trim().max(300).default(""),
  index: z.number().int().min(0).max(1).optional(),
  items: z
    .array(
      z.object({
        id: z.uuid(),
        version: z.number().int().positive(),
        autosave: z.boolean().default(false),
        responses: z.number().int().nonnegative().optional(),
      }),
    )
    .min(1)
    .max(500),
});

// Activity history and agreements reference post IDs. Purge the listing content,
// retaining only the key and lifecycle metadata needed by those records.
async function purge(c: PoolClient, id: string) {
  const result = await c.query(
    `update posts set terms='{}',purged_at=now(),expires=null,version=version+1,
 deletion_reason=null,cancellation_reason=null where id=$1 and deleted_at is not null and purged_at is null
 and not exists(select from orders where post=$1 and status not in ('completed','cancelled')) returning owner`,
    [id],
  );
  ensure(result.rowCount, "This listing cannot be permanently removed.");
  await c.query("update searches set point=null,watch=false where post=$1", [
    id,
  ]);
  await c.query(
    `update public.media_assets set retired=true where post=$1 and
 (bucket='service-images' or (bucket in ('job-images','generated-documents') and offer is null and order_id is null
 and not exists(select from orders where post=$1)))`,
    [id],
  );
}
export async function retention(pool: Pool) {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('basqo.listing_actor','retention',true)");
    const posts =
      await c.query(`select id,owner from posts where deleted_at<=now()-interval '30 days'
 and purged_at is null and not exists(select from orders where post=posts.id and status not in ('cancelled','completed'))
 order by id limit 100 for update skip locked`);
    for (const p of posts.rows) await purge(c, p.id);
    const drafts =
      await c.query(`delete from quick_drafts where draft_id in (select draft_id from quick_drafts
 where deleted_at<=now()-interval '30 days' order by draft_id limit 100 for update skip locked) returning draft_id id,uid as owner`);
    const expired = [...posts.rows, ...drafts.rows];
    for (const p of expired)
      await c.query(
        "insert into audit(uid,action,subject,reason) values($1,'listing.purge',$2,'30-day retention')",
        [p.owner, p.id],
      );
    await c.query("commit");
    return expired.map((p) => p.owner as string);
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}

// Uploaded IDs are private to the original job. Keep new local image data.
const detachedPayload = `case when payload->'photos'->>0 ~* '^[a-f0-9]{8}-[a-f0-9-]{27}$'
 then (payload-'version')||jsonb_build_object('photos','[]'::jsonb) else payload-'version' end`;
export async function manage(
  c: PoolClient,
  uid: string,
  side: Side,
  raw: unknown,
  changes: Set<string>,
) {
  const { action, reason, items, index } = command.parse(raw);
  const q = engine(c, changes),
    run = async (sql: string, ...params: unknown[]) =>
      (await c.query(sql, params)).rows;
  const one = async (sql: string, ...params: unknown[]) =>
    (await run(sql, ...params))[0];
  const changed = "This listing changed. Refresh and try again.";
  ensure(new Set(items.map((i) => i.id)).size === items.length, changed);
  ensure(
    items.length === 1 ||
      ["delete", "archive", "restore", "purge"].includes(action),
  );
  const result: { id: string; version: number; autosave: boolean }[] = [];
  // Lock in deterministic order, also shared with acceptance and dispatch.
  for (const item of items.sort((a, b) => a.id.localeCompare(b.id))) {
    const id = item.id;
    await run(
      "insert into audit(uid,action,subject,reason) values($1,$2,$3,$4)",
      uid,
      "listing." + action,
      id,
      reason,
    );
    if (item.autosave) {
      const d = await one(
        "select *,deleted_at>now()-interval '30 days' recoverable from quick_drafts where draft_id=$1 and uid=$2 for update",
        id,
        uid,
      );
      ensure(
        side === "client" && d,
        "Only the draft owner can manage this request.",
        403,
      );
      ensure(d.version === item.version, changed);
      let next;
      if (action === "duplicate" && !d.deleted_at) {
        const copy = await one(
          "insert into quick_drafts(uid,slot,payload,draft_id) select uid,'draft-'||key,(payload-'version')||jsonb_build_object('photos','[]'::jsonb),key from quick_drafts cross join (select gen_random_uuid() key) x where draft_id=$1 returning draft_id id,version",
          id,
        );
        result.push({ ...copy, autosave: true });
        continue;
      } else if (action === "purge" && d.deleted_at) {
        await run("delete from quick_drafts where draft_id=$1", id);
      } else if (action === "restore" && (d.recoverable || d.archived_at)) {
        next = await one(
          "update quick_drafts set deleted_at=null,deleted_by=null,archived_at=null,deletion_reason=null,restored_at=now(),version=version+1 where draft_id=$1 returning version",
          id,
        );
      } else if (action === "delete" && !d.deleted_at) {
        next = await one(
          `update quick_drafts set slot='draft-'||draft_id,payload=${detachedPayload},deleted_at=now(),deleted_by=uid,deletion_reason=$2,archived_at=null,version=version+1 where draft_id=$1 returning version`,
          id,
          reason,
        );
      } else if (action === "archive" && !d.deleted_at && !d.archived_at) {
        next = await one(
          `update quick_drafts set slot='draft-'||draft_id,payload=${detachedPayload},archived_at=now(),version=version+1 where draft_id=$1 returning version`,
          id,
        );
      } else ensure(false, changed);
      if (next) result.push({ id, version: next.version, autosave: true });
      continue;
    }
    const p = await one(
      "select *,deleted_at>now()-interval '30 days' recoverable from posts where id=$1 for update",
      id,
    );
    ensure(
      p && p.owner === uid && (p.kind === "service") === (side === "provider"),
      "Only the listing owner can manage it.",
      403,
    );
    ensure(!p.purged_at && p.version === item.version, changed);
    const order = await one("select status from orders where post=$1", id);
    if (action === "duplicate") {
      ensure(
        !p.deleted_at && !p.target,
        "Duplicate a regular listing instead.",
      );
      const copy = await one(
        "insert into posts(owner,kind,terms,status) values($1,$2,$3::jsonb-'photos'-'rehire','draft') returning id,version",
        uid,
        p.kind,
        p.terms,
      );
      if (p.kind === "quick")
        await run(
          "insert into searches(post,point) select $2,point from searches where post=$1",
          id,
          copy.id,
        );
      result.push({ ...copy, autosave: false });
      continue;
    }
    ensure(
      !order || ["completed", "cancelled"].includes(order.status),
      "Open the agreement and finish cancellation before removing this listing.",
    );
    if (action === "purge") {
      ensure(p.deleted_at, changed);
      await purge(c, id);
      continue;
    }
    if (action === "restore") {
      ensure(
        p.recoverable || p.archived_at,
        "This listing is outside its recovery period.",
      );
      // Never reuse an order's post or reactivate a private booking invitation.
      if (order || p.target) {
        const copy = await one(
          `insert into posts(owner,kind,terms,status) values($1,$2,$3::jsonb-'photos'-'rehire','draft') returning id,version`,
          uid,
          p.target ? "standard" : p.kind,
          p.terms,
        );
        if (p.kind === "quick")
          await run("insert into searches(post) values($1)", copy.id);
        await run(
          "update posts set restored_at=now(),deleted_at=coalesce(deleted_at,now()),deleted_by=owner,archived_at=null,version=version+1 where id=$1",
          id,
        );
        await purge(c, id);
        result.push({ ...copy, autosave: false });
      } else {
        await run(
          "update posts set deleted_at=null,deleted_by=null,archived_at=null,restored_at=now(),deletion_reason=null,status='draft',expires=null,version=version+1 where id=$1",
          id,
        );
        result.push({ id, version: p.version + 1, autosave: false });
      }
      continue;
    }
    ensure(!p.deleted_at && (!p.archived_at || action === "delete"), changed);
    if (action === "resume") {
      ensure(
        !p.target &&
          p.status === "paused" &&
          (!p.expires || +p.expires > Date.now()),
        "Edit the schedule before restarting this listing.",
      );
      const resumed = await one(
        "update posts set status='open',version=version+1 where id=$1 returning *",
        id,
      );
      if (p.kind === "quick") {
        await run(
          "update searches set wave=0,due=now(),watch=false where post=$1",
          id,
        );
        await q.dispatch(resumed);
      }
      continue;
    }
    if (action === "cancel" || action === "pause")
      ensure(
        !order &&
          (p.status === "open" ||
            (action === "cancel" && p.status === "paused")),
        changed,
      );
    if (action === "package")
      ensure(
        p.kind === "service" &&
          index !== undefined &&
          p.terms.packages?.[index],
        "Package unavailable.",
      );
    if (
      p.kind === "quick" &&
      ["delete", "archive", "cancel"].includes(action)
    ) {
      // Preserve unpublished changes separately, without leaving an editor pointing to a removed post.
      await run(
        `update quick_drafts set slot='draft-'||draft_id,payload=${detachedPayload},version=version+1 where uid=$1 and slot in ($2,'copy-'||$2)`,
        uid,
        id,
      );
    }
    const path = (p.kind === "service" ? "/services/" : "/jobs/") + id;
    const interested = await run(
      `select provider from offers where post=$1 and status='pending' and expires>now()
 union select provider from candidates where post=$1 and version=$2 and notified is not null and state in ('notified','delivered','viewed','considering','offered')
 union select provider from public.job_invitations where post=$1`,
      id,
      p.version,
    );
    if (item.responses !== undefined) {
      const counts = await one(
        "select count(*)::int n from offers where post=$1 and status='pending' and expires>now()",
        id,
      );
      ensure(
        counts.n === item.responses,
        "Offers changed. Review the updated count first.",
      );
    }
    // Old inbox entries cannot send a push after the listing has closed.
    await run("update notices set seen=true where path=$1 and not seen", path);
    await run(
      "update push_queue set sent=now() where sent is null and notice in (select id from notices where path=$1)",
      path,
    );
    await run(
      "update offers set status='stale' where post=$1 and status='pending'",
      id,
    );
    if (p.kind === "quick") {
      await run("update searches set watch=false,due=now() where post=$1", id);
      await run(
        "update candidates set state='closed',deadline=now(),considering=null where post=$1 and version=$2 and state not in ('declined','expired','unavailable','closed','hired')",
        id,
        p.version,
      );
    }
    if (p.status === "open" || p.status === "paused") {
      const affected = new Set<string>(interested.map((x) => x.provider));
      if (p.target) affected.add(p.target);
      for (const other of affected) {
        await run(
          "insert into notices(uid,body,path) values($1,$2,$3)",
          other,
          action === "pause"
            ? "The client paused this request."
            : "The client closed this request.",
          "/provider/proposals",
        );
        changes.add(other);
      }
    }
    if (p.kind === "service") {
      // A service request has a separate owner. Lock each dependency before
      // deciding whether a booking has won the race with removal.
      const requests = await run(
        "select id,owner,status from posts where source=$1 and deleted_at is null and archived_at is null order by id for update",
        id,
      );
      for (const r of requests) {
        if (["archive", "delete"].includes(action))
          ensure(
            !(await one(
              "select from orders where post=$1 and status not in ('completed','cancelled')",
              r.id,
            )),
            "Finish or cancel the active service booking first.",
          );
        if (r.status !== "open") continue;
        await run(
          "update posts set status='closed',version=version+1 where id=$1",
          r.id,
        );
        await run(
          "update offers set status='stale' where post=$1 and status='pending'",
          r.id,
        );
        await run(
          "insert into notices(uid,body,path) values($1,'The service changed or closed. Your request has ended.','/client/jobs')",
          r.owner,
        );
        changes.add(r.owner);
      }
    }
    if (action === "package") {
      await run(
        "update posts set terms=terms #- array['packages',$2::text],version=version+1 where id=$1",
        id,
        String(index),
      );
    } else if (action === "delete") {
      await run(
        "update posts set deleted_at=now(),deleted_by=owner,deletion_reason=$2,archived_at=null,status=case when status='filled' then status else 'closed' end,version=version+1 where id=$1",
        id,
        reason || "Owner removal",
      );
    } else if (action === "archive") {
      await run(
        "update posts set archived_at=now(),status=case when status='filled' then status else 'closed' end,version=version+1 where id=$1",
        id,
      );
    } else if (action === "cancel") {
      await run(
        "update posts set status='closed',cancelled_at=now(),cancellation_reason=$2,version=version+1 where id=$1",
        id,
        reason || "Cancelled by owner",
      );
    } else {
      ensure(action === "pause" && !p.target);
      await run(
        "update posts set status='paused',version=version+1 where id=$1",
        id,
      );
    }
    result.push({ id, version: p.version + 1, autosave: false });
  }
  changes.add(uid);
  return { id: result[0]?.id, items: result };
}
