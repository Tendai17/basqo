import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { account } from "./account.ts";
import { retention } from "../listings.ts";
const db = new Pool({
  host: "127.0.0.1",
  port: 55433,
  database: "postgres",
  user: "postgres",
  password: readFileSync(".data/test/key", "utf8"),
  options: "-c search_path=basqo",
});
const client = account(),
  other = account(),
  provider = account(),
  device = account();
const email = crypto.randomUUID() + "@example.org",
  password = crypto.randomUUID(),
  tag = "Test " + crypto.randomUUID();
type Entry = {
  id: string;
  version: number;
  status?: string;
  autosave?: boolean;
};
const find = (list: Entry[], id: string) => list.find((x) => x.id === id);
const item = (id: string, version = 1) => ({ id, version });
const job = {
  title: "Website developer",
  scope: "Website brief",
  category: "Web & tech",
  area: "Harare",
  mode: "Remote",
  kind: "standard",
  skills: tag,
  cents: 250,
  delivery: "14 days",
  revisions: 1,
};
const quick = {
  ...job,
  kind: "quick",
  startMode: "Flexible",
  responseMinutes: 2880,
  duration: 20160,
  durationType: "Project delivery",
};
const bid = (post: string) => ({
  post,
  version: 1,
  cents: 250,
  scope: job.scope,
  delivery: job.delivery,
  start: new Date(Date.now() + 3 * 86400000).toISOString(),
});
const command = (action: string, ...items: Entry[]) => ({ action, items });
const manage = (action: string, ...items: Entry[]) =>
  client("listings", command(action, ...items));
try {
  for (const run of [client, other, provider]) {
    const side = run === provider ? "provider" : "client";
    const { code } = await run("auth/join", {
      name: "Listing test",
      email: run === client ? email : crypto.randomUUID() + "@example.org",
      password,
      confirmed: true,
      side,
    });
    await run("auth/verify", { code });
    const common = {
      display: "Owner",
      given: "Test",
      surname: "User",
      town: "Harare",
      languages: "English",
      type: "Individual",
      mode: "Both",
    };
    if (run === provider) {
      await run("profile/provider", {
        ...common,
        area: "Harare",
        title: "Developer",
        skills: tag,
        category: job.category,
        services: tag,
        experience: "3 years",
        unit: "per job",
        rate: 120,
        bio: "Example",
        schedule: "Daily",
      });
      await run("availability", { minutes: 120 });
    } else await run("profile/client", common);
  }
  const { id } = await client("jobs", job);
  const post = item(id);
  for (const run of [other, provider])
    await run("listings", command("delete", post), 403);
  await manage("delete", post);
  await device("auth/login", { email, password, side: "client" });
  assert.ok(find((await device("state")).library, id));
  assert.ok(!find((await device("state")).posts, id));
  assert.ok(!find((await account()("state")).posts, id));
  await provider("offers", bid(id), 404);
  await manage("restore", item(id, 2));
  assert.equal(find((await client("state")).posts, id)?.status, "draft");
  await manage("archive", item(id, 3));
  await manage("delete", item(id, 4));
  await manage("purge", item(id, 5));
  assert.ok(!find((await client("state")).library, id));
  assert.deepEqual(
    (await db.query("select terms from posts where id=$1", [id])).rows[0].terms,
    {},
  );
  await client("listings", command("restore", item(id, 6)), 409);
  console.log(
    "Owner checks, cross-device recovery, private drafts, archive and purge passed",
  );
  const cancelled = (await client("jobs", quick)).id;
  await manage("cancel", item(cancelled));
  await manage("delete", item(cancelled, 2));
  const exp = (await client("jobs", quick)).id;
  await db.query(
    "update posts set expires=now()-interval '2 minutes',status='expired' where id=$1",
    [exp],
  );
  const draft = (await client("jobs", { ...job, draft: true })).id;
  const unauthorized = (await other("jobs", job)).id;
  await client(
    "listings",
    command("delete", item(draft), item(unauthorized)),
    403,
  );
  assert.ok(find((await client("state")).posts, draft));
  await manage("delete", item(exp), item(draft));
  await manage("restore", item(exp, 2), item(draft, 2));
  assert.ok(find((await client("state")).posts, exp)?.status === "draft");
  const auto = await client("quick-draft/new", {
    payload: { title: "Saved draft" },
  });
  await manage("delete", { ...item(auto.draft_id), autosave: true });
  assert.ok(!(await client("quick-draft/new")).payload);
  await manage("restore", { ...item(auto.draft_id, 2), autosave: true });
  assert.equal(
    (await client("quick-draft/draft-" + auto.draft_id)).payload.title,
    "Saved draft",
  );
  const active = (await client("jobs", quick)).id;
  const offer = await provider("offers", bid(active));
  await client(
    "listings",
    { action: "delete", items: [{ ...item(active), responses: 0 }] },
    409,
  );
  await manage("delete", item(active));
  const state = await provider("state");
  assert.ok(!find(state.posts, active));
  assert.ok(!find(state.offers, offer.id));
  assert.ok(
    state.notices.some(
      (n: { body: string }) => n.body === "The client closed this request.",
    ),
  );
  await provider("offers", bid(active), 404);
  await client("accept", { ...bid(active), id: offer.id }, 404);
  assert.equal(
    (await db.query("select status from offers where id=$1", [offer.id]))
      .rows[0].status,
    "stale",
  );
  assert.equal(
    (
      await db.query(
        "select count(*)::int n from candidates where post=$1 and state in ('notified','offered','queued','considering')",
        [active],
      )
    ).rows[0].n,
    0,
  );
  await manage("restore", item(active, 2));
  assert.ok(!find((await provider("state")).posts, active));
  assert.equal(find((await client("state")).posts, active)?.status, "draft");
  console.log(
    "Cancelled, expired, bulk rollback, autosaved drafts, live offers and stale responses passed",
  );
  const service = await provider("services", {
    ...job,
    kind: "service",
    packages: [{ title: "Extra", scope: "Additional work", cents: 350 }],
  });
  await provider("listings", {
    ...command("package", item(service.id)),
    index: 0,
  });
  await provider("listings", command("pause", item(service.id, 2)));
  await provider("listings", command("resume", item(service.id, 3)));
  await provider("listings", command("delete", item(service.id, 4)));
  assert.ok(!find((await client("state")).posts, service.id));
  await provider("listings", command("restore", item(service.id, 5)));
  assert.equal(
    find((await provider("state")).posts, service.id)?.status,
    "draft",
  );
  for (const action of ["withdraw", "decline"]) {
    const ref = (await client("jobs", job)).id;
    const { id } = await provider("offers", bid(ref));
    await (action === "withdraw" ? provider : client)(action, {
      post: ref,
      id,
      version: 1,
    });
    await provider("hide-offer", { id });
    assert.ok(!find((await provider("state")).offers, id));
    assert.ok(find((await client("state")).offers, id));
  }
  console.log(
    "Service package removal, pause, resume, service deletion, withdrawal and personal history passed",
  );
  const accepted = (await client("jobs", job)).id;
  const quote = await provider("offers", bid(accepted));
  const order = await client("accept", {
    post: accepted,
    id: quote.id,
    version: 1,
  });
  await client("listings", command("delete", item(accepted)), 409);
  await client("orders", {
    id: order.id,
    action: "cancel",
    body: "Please cancel.",
  });
  await client("listings", command("delete", item(accepted)), 409);
  await provider("orders", { id: order.id, action: "agree cancellation" });
  await manage("delete", item(accepted));
  await manage("purge", item(accepted, 2));
  assert.equal(
    find((await provider("state")).orders, order.id)?.status,
    "cancelled",
  );
  assert.equal(
    (await provider("exports/" + order.id)).subarray(0, 5).toString(),
    "%PDF-",
  );
  const race = (await client("jobs", quick)).id;
  const competing = await provider("offers", bid(race));
  const results = await Promise.allSettled([
    manage("delete", item(race)),
    device("accept", { post: race, id: competing.id, version: 1 }),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const record = (
    await db.query(
      "select deleted_at,(select count(*)::int from orders where post=$1) hires from posts where id=$1",
      [race],
    )
  ).rows[0];
  assert.equal(Number(!!record.deleted_at) + record.hires, 1);
  await db.query(
    "select set_config('basqo.listing_actor',(select owner::text from posts where id=$1),false)",
    [cancelled],
  );
  await db.query(
    "update posts set deleted_at=now()-interval '31 days' where id=$1",
    [cancelled],
  );
  await retention(db);
  assert.ok(!find((await client("state")).library, cancelled));
  console.log(
    "Active agreement, cancellation, saved PDF, concurrent acceptance and 30-day retention passed",
  );
} finally {
  await db.end();
}
