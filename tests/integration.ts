import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
const origin = "http://localhost:3100";
function account() {
  let cookie = "";
  const tab = crypto.randomUUID();
  return async (
    path: string,
    data?: object,
    status = 200,
    key = crypto.randomUUID(),
  ) => {
    const res = await fetch(origin + "/api/" + path, {
      method: data ? "POST" : "GET",
      headers: {
        origin,
        cookie,
        "X-Basqo": "1",
        "X-Basqo-Tab": tab,
        "Content-Type": "application/json",
        "Idempotency-Key": key,
      },
      body: JSON.stringify(data),
    });
    cookie = res.headers.get("set-cookie")?.split(";")[0] ?? cookie;
    if (res.status !== status)
      throw Error(
        path +
          " expected " +
          status +
          " got " +
          res.status +
          " " +
          (await res.text()).slice(0, 150),
      );
    return res.headers.get("content-type")?.includes("json")
      ? res.json()
      : Buffer.from(await res.arrayBuffer());
  };
}
const c = account(),
  a = account(),
  b = account(),
  other = account(),
  password = crypto.randomUUID();
const emails: string[] = [];
for (const run of [c, a, b, other]) {
  const email = crypto.randomUUID() + "@example.org";
  emails.push(email);
  const x = await run("auth/join", {
    confirmed: true,
    email,
    password,
    name: "Demo",
    side: run === c ? "client" : "provider",
  });
  await run("auth/verify", { code: x.code });
  await run("auth/verify", { code: x.code }, 409);
  const common = {
    display: "Demo",
    given: "Private",
    surname: "Example",
    town: "Harare",
    languages: "English",
    type: "Individual",
    mode: "Both",
  };
  if (run === c) await run("profile/client", common);
  if (run !== c)
    await run("profile/provider", {
      ...common,
      title: "Artist",
      services: "Portraits",
      experience: "Apprentice",
      unit: "per hour",
      area: "Harare",
      mode: "Both",
      category: "Photography",
      skills: "Photo",
      rate: 10,
      bio: "Test",
      languages: "English",
      schedule: "Day",
    });
}
const pixel =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const avatar = await a("media", { bucket: "avatars", image: pixel });
assert.ok((await c("media/" + avatar.id)).length > 5);
await c("media", { bucket: "avatars", retire: avatar.id }, 403);
await c("media", { bucket: "portfolios", image: pixel }, 403);
await a("media", { bucket: "portfolios", image: "invalid" }, 400);
const verification = await a("media", {
  bucket: "verification-documents",
  image: pixel,
});
await c("media/" + verification.id, undefined, 403);
assert.ok((await a("media/" + verification.id)).length > 5);
await a("preferences", { chime: true, buzz: false });
const device = account();
await device("auth/login", { email: emails[1], password, side: "provider" });
assert.equal((await device("state")).preferences.chime, true);
assert.ok(
  (await device("state")).assets.some(
    (asset: { id: string }) => asset.id === avatar.id,
  ),
);
await device("auth/logout", {});
console.log(
  "Media ownership, private files and preferences across authenticated sessions passed",
);
const alternate = account();
await alternate(
  "auth/login",
  { email: emails[0], password, side: "provider" },
  403,
);
assert.equal((await alternate("state")).me, null);
await alternate(
  "auth/login",
  { email: emails[1], password, side: "client" },
  403,
);
await c("profile/provider", {}, 403);
await a("profile/client/draft", {}, 403);
await a("profile/provider/prefer", {}, 404);
await c("profile/client", { marketplace_role: "provider" }, 403);
await c("availability", { minutes: 30 }, 403);
await c("offers", {}, 403);
await c("services", {}, 403);
await a("jobs", {}, 403);
await a("accept", {}, 403);
await a("requests", {}, 403);
await c("auth/login", { email: emails[1], password, side: "provider" }, 403);
await c("favorite", { id: (await a("state")).me.id });
assert.equal((await c("state")).favorites.length, 1);
console.log(
  "Account creation, wrong portal, role isolation, saved providers and endpoint checks passed",
);
const terms = {
  area: "Harare",
  category: "Photography",
  scope: "Café · photography ".repeat(280),
  title: "Portrait",
  cents: 40,
  mode: "On-site",
  revisions: 1,
  delivery: "Tomorrow",
  kind: "standard",
};
const { id: post } = await c("jobs", terms);
const pdf = await c("exports/" + post);
assert.ok((await PDFDocument.load(pdf)).getPageCount() > 1);
writeFileSync(".data/test/brief.pdf", pdf);
const bid = {
  post,
  version: 1,
  scope: "Portrait",
  delivery: "Friday",
  cents: 39,
};
const f = await a("offers", bid),
  g = await b("offers", bid);
assert.equal((await other("state")).offers.length, 0);
await other("accept", { post, id: f.id, version: 1 }, 403);
const settled = await Promise.allSettled(
  [f, g].map((x) => c("accept", { post, id: x.id, version: 1 })),
);
assert.equal(settled.filter((x) => x.status === "fulfilled").length, 1);
const provider = settled[0].status === "fulfilled" ? a : b;
const { id } = await c("accept", {
  post,
  version: 1,
  id: provider === a ? f.id : g.id,
});
assert.equal((await c("state")).orders.length, 1);
await other("messages/" + post, undefined, 403);
await c("reviews", { id, action: "review", body: "Great", rating: 5 }, 409);
await provider("orders", { id, action: "start" });
await provider("orders", {
  id,
  action: "deliver",
  body: "Finished",
  image:
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
});
const file = (await c("messages/" + post))[1].file;
await other("files/" + file, undefined, 403);
await c("files/" + file);
await c("orders", { id, action: "revise", body: "Adjust color" });
await provider("orders", { id, action: "deliver", body: "Done" });
await c("orders", { id, action: "revise", body: "Again" }, 409);
await c("orders", { id, action: "approve" });
await c("reviews", { id, action: "review", body: "Great", rating: 5 });
await c("reviews", { id, action: "review", body: "Great", rating: 5 }, 409);
await c("payments", { id, action: "report" });
await provider("payments", { id, action: "confirm" });
console.log(
  "Concurrency, long PDF, delivery, file privacy, reviews and reports passed",
);
const later = (m: number) => new Date(Date.now() + m * 60000).toISOString();
const job = await c("jobs", {
  ...terms,
  kind: "quick",
  expires: later(5),
  start: later(10),
});
await a("offers", { ...bid, post: job.id, eta: "10 min" }, 409);
await a("availability", { minutes: 60 });
const quick = await a("offers", { ...bid, post: job.id, eta: "10 min" });
const hire = await c("accept", { post: job.id, id: quick.id, version: 1 });
await c("orders", { id: hire.id, action: "dispute", body: "Issue" });
const service = await a("services", { ...terms, kind: "service" });
const image = await a("media", {
  bucket: "service-images",
  post: service.id,
  image: pixel,
});
assert.ok((await account()("media/" + image.id)).length > 5);
await b(
  "media",
  { bucket: "service-images", post: service.id, image: pixel },
  403,
);
await a("media", { bucket: "portfolios", image: pixel });
const request = {
  id: service.id,
  version: 1,
  body: "Private",
  index: 0,
  start: later(500),
};
const req = await c("requests", request);
await a("offers", { post: req.id, version: 1 });
const inquiry = await c("requests", {
  ...request,
  start: later(800),
  quote: true,
});
const quote = await a("offers", { ...bid, post: inquiry.id });
await c("accept", { post: inquiry.id, version: 1, id: quote.id });
const job2 = await c("jobs", terms);
const stale = await a("offers", { ...bid, post: job2.id });
await c("jobs", { ...terms, id: job2.id, version: 1, cents: 70 });
await c("accept", { post: job2.id, version: 1, id: stale.id }, 409);
await c("staff", undefined, 403);
await other("auth/logout", {});
const reset = await other("auth/recover", { email: emails[3] });
await other("auth/reset", { code: reset.code, password });
assert.equal((await other("state")).me, null);
console.log(
  "Quick, package, custom quote, dispute, stale terms, staff denial and reset passed",
);
const { Pool } = await import("pg");
const { readFileSync } = await import("node:fs");
const { generateSecret, generateSync } = await import("otplib");
const db = new Pool({
  database: "postgres",
  user: "postgres",
  host: "127.0.0.1",
  port: 55433,
  password: readFileSync(".data/test/key", "utf8"),
});
try {
  for (const email of [emails[0], "  " + emails[0].toUpperCase() + "  "])
    await account()(
      "auth/join",
      { side: "provider", email, password, confirmed: true },
      409,
    );
  await account()(
    "auth/join",
    { side: "provider", email: crypto.randomUUID() + "@example.org", password },
    400,
  );
  await c("claim", {}, 403);
  await a("role", { role: "client" }, 403);
  const raceEmail = crypto.randomUUID() + "@example.org";
  const concurrent = await Promise.all(
    ["provider", "client"].map(async (side, i) => {
      const response = await fetch(origin + "/api/auth/join", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin,
          "X-Basqo": "1",
          "X-Basqo-Tab": crypto.randomUUID(),
        },
        body: JSON.stringify({
          confirmed: true,
          side,
          email: i ? raceEmail : " " + raceEmail.toUpperCase() + " ",
          password,
        }),
      });
      return response.status;
    }),
  );
  assert.deepEqual(concurrent.sort(), [200, 409]);
  assert.equal(
    (
      await db.query(
        "select count(*)::int n from basqo.accounts where email=$1",
        [raceEmail],
      )
    ).rows[0].n,
    1,
  );
  const former = account();
  const temporary = crypto.randomUUID() + "@example.org";
  const joined = await former("auth/join", {
    side: "client",
    email: temporary,
    password,
    confirmed: true,
  });
  await former("auth/verify", { code: joined.code });
  assert.ok((await former("state")).me);
  await db.query(
    "delete from basqo.sessions where uid in(select id from basqo.accounts where email=$1)",
    [temporary],
  );
  await db.query("delete from basqo.accounts where email=$1", [temporary]);
  assert.equal((await former("state")).me, null);
  await former(
    "auth/login",
    { email: temporary, password, side: "client" },
    401,
  );
  console.log(
    "Case-normalized duplicates, simultaneous signup, confirmation, deleted sessions and role denial passed",
  );
  const clientId = (await c("state")).me.id,
    providerId = (await a("state")).me.id;
  await assert.rejects(
    db.query(
      "update basqo.accounts set marketplace_role='provider' where id=$1",
      [clientId],
    ),
    /immutable/,
  );
  await assert.rejects(
    db.query("update basqo.accounts set client='{}' where id=$1", [providerId]),
    /one_profile/,
  );
  await assert.rejects(
    db.query(
      "insert into basqo.posts(owner,kind,terms) values($1,'service','{}')",
      [clientId],
    ),
    /Provider account/,
  );
  await assert.rejects(
    db.query(
      "insert into basqo.posts(owner,kind,terms) values($1,'quick','{}')",
      [providerId],
    ),
    /Client account/,
  );
  await assert.rejects(
    db.query(
      "insert into basqo.offers(post,provider,version) values($1,$2,1)",
      [post, clientId],
    ),
    /Provider account/,
  );
  const staff = account(),
    secret = generateSecret();
  await db.query(
    "update basqo.accounts set role='support',mfa=$1 where email=$2",
    [secret, emails[3]],
  );
  await staff(
    "auth/login",
    { email: emails[3], password, side: "provider", otp: "invalid" },
    403,
  );
  await staff("auth/login", {
    side: "provider",
    email: emails[3],
    password,
    otp: generateSync({ secret }),
  });
  const report = (await staff("staff")).reports.find(
    (r: { subject: string }) => r.subject === hire.id,
  );
  assert.ok(report);
  await staff(
    "staff",
    { id: report.id, reason: "Test decision", hide: true },
    403,
  );
  await staff("staff", { id: report.id, reason: "Test decision" });
  await staff("messages/" + post, undefined, 403);
  const exp = await c("jobs", {
    ...terms,
    kind: "quick",
    expires: later(4),
    start: later(120),
  });
  await db.query(
    "update basqo.posts set expires=now()-interval '1 minute' where id=$1",
    [exp.id],
  );
  await a("offers", { ...bid, post: exp.id, eta: "soon" }, 409);
  console.log("Staff MFA, privilege boundaries and server expiry passed");
  const tag = "Custom " + crypto.randomUUID();
  const pool = [a, b, staff, account(), account()];
  const clients = new Map<string, typeof a>();
  const settings = { minutes: 60, area: "Gweru", categories: "Design" };
  for (const [i, who] of pool.entries()) {
    if (i > 2) {
      const signup = await who("auth/join", {
        confirmed: true,
        side: "provider",
        email: crypto.randomUUID() + "@example.org",
        password,
        name: "Test",
      });
      await who("auth/verify", { code: signup.code });
    }
    await who("profile/provider", {
      display: "Specialist",
      given: "Test",
      surname: "Person",
      town: "Gweru",
      languages: "English",
      type: "Individual",
      title: "Designer",
      services: "Visual design",
      experience: "Experienced",
      unit: "per job",
      area: "Gweru",
      mode: "Both",
      category: "Design",
      skills: tag,
      rate: 25,
      bio: "Design",
      schedule: "All day",
    });
    await who("availability", settings);
    clients.set((await who("state")).me.id, who);
  }
  const brief = {
    ...terms,
    category: "Design",
    scope: "Logo",
    area: "Gweru",
    skills: tag,
    kind: "quick",
    expires: later(30),
    // Allow travel from the earlier Harare appointment before the Gweru wave.
    start: later(2880),
  };
  const quickPost = (await c("jobs", brief)).id;
  const candidates = async () =>
    (await c("state")).candidates.filter(
      (k: { post: string }) => k.post === quickPost,
    ) as {
      provider: string;
      state: string;
      notified: string;
      delivered: string;
    }[];
  const initial = await candidates();
  const notified = initial.filter((k) => k.notified);
  assert.equal(initial.length, 5);
  assert.equal(notified.length, 3);
  assert.equal(initial.filter((k) => k.delivered).length, 0);
  const data = {
    ...bid,
    post: quickPost,
    cents: 45,
    eta: "15 min",
    note: "Transport included",
  };
  const [one, two, three] = notified.map((k) => clients.get(k.provider)!);
  const queued = initial.filter((k) => !k.notified);
  await clients.get(queued[0].provider)!("offers", data, 409);
  await one("pass", data);
  await one("offers", data, 409);
  assert.equal((await candidates()).filter((k) => k.notified).length, 4);
  const [second, third] = await Promise.all([
    two("offers", data),
    three("offers", data),
  ]);
  await one("counter", { ...data, id: third.id }, 403);
  await c("decline", { ...data, id: second.id });
  assert.equal((await candidates()).filter((k) => k.notified).length, 5);
  const revised = await c("counter", {
    ...data,
    id: third.id,
    cents: 43,
    note: "New price",
    question: "Can you start early?",
  });
  assert.equal(revised.details.note, "New price");
  await c("accept", { ...data, id: third.id }, 409);
  await c("accept", { ...data, id: revised.id }, 409);
  await three("agree", { ...data, id: revised.id });
  await three("counter", { ...data, id: revised.id }, 409);
  const fourth = clients.get(queued[0].provider)!,
    fifth = clients.get(queued[1].provider)!;
  const quote4 = await fourth("offers", data);
  const reply4 = await c("counter", {
    ...data,
    id: quote4.id,
    cents: 44,
    note: "Private fourth",
  });
  const final = await fourth("counter", {
    ...data,
    id: reply4.id,
    cents: 42,
    note: "Confirmed fourth",
  });
  for (const [actor, privateOffer] of [
    [three, final],
    [fourth, revised],
  ] as const) {
    assert.ok(
      !(await actor("state")).offers.some(
        (o: { provider: string }) => o.provider === privateOffer.provider,
      ),
    );
    await actor("counter", { ...data, id: privateOffer.id }, 403);
  }
  const expiring = await fifth("offers", data);
  await db.query(
    "update basqo.candidates set deadline=now()-interval '1 minute' where post=$1 and provider=$2",
    [quickPost, expiring.provider],
  );
  await db.query(
    "update basqo.offers set expires=now()-interval '1 minute' where id=$1",
    [expiring.id],
  );
  await c("accept", { ...data, id: expiring.id }, 409);
  await fifth("availability", settings);
  for (
    let i = 0;
    i < 32 && !(await candidates()).some((k) => k.state === "expired");
    i++
  )
    await new Promise((r) => setTimeout(r, 200));
  assert.ok((await candidates()).some((k) => k.state === "expired"));
  const secondSession = account();
  await secondSession("auth/login", {
    email: emails[0],
    password,
    side: "client",
  });
  const winners = await Promise.allSettled(
    [revised, final].map((o, i) =>
      (i ? secondSession : c)("accept", { ...data, id: o.id }),
    ),
  );
  assert.equal(winners.filter((x) => x.status === "fulfilled").length, 1);
  const winning = winners[0].status === "fulfilled" ? revised : final;
  const result = await c("accept", { ...data, id: winning.id });
  const state = await c("state");
  assert.equal(
    state.posts.find((p: { id: string }) => p.id === quickPost).status,
    "filled",
  );
  assert.equal(
    (
      await db.query(
        "select * from basqo.agreements where order_id=$1 and snapshot->>'cents'=$2",
        [result.id, String(winning.cents)],
      )
    ).rowCount,
    1,
  );
  const chosen = winning.id === final.id ? fourth : three;
  await chosen("messages", {
    post: quickPost,
    body: "Location confirmed",
    image: pixel,
  });
  await c("messages", { post: quickPost, body: "Ready to start" });
  await chosen("orders", { id: result.id, action: "start" });
  await chosen("orders", {
    id: result.id,
    action: "deliver",
    body: "Complete",
    image: pixel,
  });
  await c("orders", { id: result.id, action: "approve" });
  await c("reviews", {
    id: result.id,
    action: "review",
    body: "Good service",
    rating: 5,
  });
  assert.equal(
    (
      await db.query(
        "select from public.orders where id=$1 and status='completed'",
        [result.id],
      )
    ).rowCount,
    1,
  );
  assert.equal(
    (
      await db.query("select from public.reviews where order_id=$1", [
        result.id,
      ])
    ).rowCount,
    1,
  );
  assert.ok(
    (await db.query("select from public.messages where post=$1", [quickPost]))
      .rowCount! >= 4,
  );
  assert.ok(
    (
      await db.query("select from public.negotiations where post=$1", [
        quickPost,
      ])
    ).rowCount! >= 4,
  );
  assert.ok(
    (
      await db.query("select from public.matching_events where post=$1", [
        quickPost,
      ])
    ).rowCount! >= 5,
  );
  assert.equal(
    (await secondSession("state")).orders.find(
      (o: { id: string }) => o.id === result.id,
    ).status,
    "completed",
  );
  await one("messages/" + quickPost, undefined, 403);
  assert.ok((await c("exports/" + result.id)).length > 100);
  await db.query(
    "update basqo.availability_sessions set ends=now() where provider=any($1::uuid[])",
    [[...clients.keys()]],
  );
  const empty = await c("jobs", brief);
  assert.ok(
    !(await c("state")).candidates.some(
      (k: { post: string }) => k.post === empty.id,
    ),
  );
  await c("quick", { post: empty.id, version: 1, action: "watch" });
  await one("availability", settings);
  assert.ok(
    (await c("state")).notices.some(
      (n: { body: string; path: string }) =>
        n.path === "/jobs/" + empty.id &&
        n.body === "A professional is available",
    ),
  );
  await one("pass", { ...data, post: empty.id });
  await c("jobs", {
    ...brief,
    id: empty.id,
    version: 1,
    price: "Fixed",
    cents: 48,
  });
  const fixed = { ...data, post: empty.id, version: 2 };
  await one("offers", fixed, 409);
  await one("quick", { ...fixed, action: "optIn" });
  await one("offers", fixed, 409);
  await one("offers", { ...fixed, cents: 48 });
  await c("status", { id: empty.id, version: 2, status: "draft" });
  console.log(
    "Quick waves, rejection, competing offers, privacy, revisions, expiry, hire and no matches passed",
  );
} finally {
  await db.end();
}
// End-to-end scheduling on isolated accounts, including quotations and immutable totals.
{
  const buyer = account(),
    worker = account();
  for (const run of [buyer, worker]) {
    const { code } = await run("auth/join", {
      confirmed: true,
      name: "Scheduling",
      side: run === buyer ? "client" : "provider",
      email: crypto.randomUUID() + "@example.org",
      password,
    });
    await run("auth/verify", { code });
  }
  const common = {
    display: "Scheduling",
    given: "Test",
    surname: "User",
    town: "Harare",
    languages: "English",
    type: "Individual",
    mode: "Both",
  };
  await buyer("profile/client", common);
  await buyer("quick-draft/new", { payload: { title: "Private draft" } });
  assert.equal((await buyer("quick-draft/new")).payload.title, "Private draft");
  await worker("quick-draft/new", undefined, 403);
  const now = Date.now(),
    day = 86400000,
    cat = new Date(now + 7200000);
  const saturday = new Date(
    Date.UTC(
      cat.getUTCFullYear(),
      cat.getUTCMonth(),
      cat.getUTCDate() + ((6 - cat.getUTCDay() + 7) % 7 || 7),
      8,
    ),
  );
  if (+saturday - now <= day) saturday.setUTCDate(saturday.getUTCDate() + 7);
  const fixed = "Choose date and time",
    next = later(7 * 1440);
  const samples = [
    {
      title: "Plumbing",
      category: "Home repairs",
      startMode: "Immediately",
      responseMinutes: 15,
      duration: 120,
    },
    {
      title: "Web development",
      category: "Web & tech",
      mode: "Remote",
      area: "Nationwide",
      startMode: "Flexible",
      responseMinutes: 2880,
      durationType: "Project delivery",
      duration: 20160,
      milestones: [
        {
          title: "Design",
          description: "Website",
          deliverables: "Prototype",
          due: later(4320),
          value: 5000,
        },
      ],
    },
    {
      title: "Photography",
      category: "Photography",
      startMode: fixed,
      start: saturday.toISOString(),
      responseMinutes: 1440,
      duration: 360,
      deliveryMinutes: 4320,
    },
    {
      title: "Graphic design",
      category: "Design",
      mode: "Remote",
      startMode: "Today",
      responseMinutes: 30,
      duration: 2880,
      durationType: "Project delivery",
      pricing: "Open to negotiation",
    },
    {
      title: "Building repairs",
      category: "Building & finishing",
      startMode: fixed,
      start: next,
      responseMinutes: 3245,
      durationType: "Estimated working hours",
      duration: 7200,
      pricing: "Request quotations",
      cents: 0,
    },
    {
      title: "House cleaning",
      category: "Cleaning",
      area: "Bulawayo",
      startMode: fixed,
      start: next,
      responseMinutes: 2880,
      duration: 240,
      frequency: "Weekly",
      visits: 3,
    },
  ];
  for (const sample of samples) {
    const area = sample.mode === "Remote" ? "Mutare" : sample.area || "Harare";
    await worker("profile/provider", {
      ...common,
      area,
      title: sample.title,
      skills: sample.title,
      category: sample.category,
      services: sample.title,
      experience: "3 years",
      unit: "per job",
      rate: 100,
      bio: "Test specialist",
      schedule: "Available daily",
    });
    await worker("availability", { minutes: 120, area });
    const todayEnd = Date.UTC(
      cat.getUTCFullYear(),
      cat.getUTCMonth(),
      cat.getUTCDate(),
      22,
    );
    const body = {
      ...terms,
      kind: "quick",
      durationType: "Appointment",
      cents: 200,
      scope: "Test scope",
      skills: sample.title,
      ...sample,
    };
    if (sample.startMode === "Today" && todayEnd - now < 31 * 60000)
      body.responseMinutes = Math.max(1, Math.floor((todayEnd - now) / 120000));
    const { id: post } = await buyer("jobs", body);
    assert.equal((await buyer("quick-draft/new")).payload, undefined);
    const visible = (await worker("state")).posts.find(
      (p: { id: string }) => p.id === post,
    );
    assert.ok(visible, sample.title + " must match");
    assert.equal(visible.terms.duration, sample.duration);
    assert.ok(
      Math.abs(
        Date.parse(visible.expires) - Date.now() - body.responseMinutes * 60000,
      ) < 10000,
    );
    if (sample.startMode === "Flexible") {
      await buyer("search-window", { post, version: 1, minutes: 4320 });
      await buyer("search-window", { post, version: 1, minutes: 2880 });
    }
    const start =
      sample.start ||
      (sample.startMode === "Immediately"
        ? ""
        : sample.startMode === "Today"
          ? new Date(Math.min(todayEnd - 1, Date.now() + 600000)).toISOString()
          : later(3200));
    const data = {
      post,
      version: 1,
      start,
      scope: "Full scope",
      delivery: "As agreed",
      cents: 220,
      items: [
        { label: "Work", cents: 20000 },
        { label: "Supplies", cents: 2000 },
      ],
    };
    await worker("offers", { ...data, cents: 225 }, 409);
    const offer = await worker("offers", data);
    assert.ok(
      (
        await PDFDocument.load(await buyer("exports/" + offer.id))
      ).getPageCount(),
    );
    const counter = await buyer("counter", {
      ...data,
      id: offer.id,
      items: [{ label: "Work", cents: 20000 }],
      cents: 200,
    });
    await buyer("accept", { post, version: 1, id: offer.id }, 409);
    const hire = { id: counter.id, version: 1, post };
    await worker("agree", hire);
    const { id } = await buyer("accept", hire);
    const order = (await buyer("state")).orders.find(
      (o: { id: string }) => o.id === id,
    );
    assert.equal(order.terms.cents, 20000);
    assert.equal(order.terms.items.length, 1);
    assert.equal(
      order.terms.deliveryMinutes,
      sample.deliveryMinutes ??
        (sample.durationType === "Project delivery" ? sample.duration : 0),
    );
    await worker("orders", { id, action: "start" });
    if (sample.milestones) {
      const f = { id, ordinal: 1 };
      await worker("orders", { id, action: "deliver", body: "Too early" }, 409);
      await worker("milestone", {
        ...f,
        action: "submit",
        status: "pending",
        body: "First",
      });
      await buyer("milestone", {
        ...f,
        action: "revise",
        status: "submitted",
        body: "Polish",
      });
      await worker("milestone", {
        ...f,
        action: "submit",
        status: "revision",
        body: "Final",
      });
      await buyer("milestone", {
        ...f,
        action: "approve",
        status: "submitted",
      });
    }
    if (sample.frequency) {
      const visits = (await buyer("state")).visits;
      assert.equal(visits.length, 3);
      assert.equal(
        Date.parse(visits[1].starts_at) - Date.parse(visits[0].starts_at),
        7 * day,
      );
      const f = { id, ordinal: 1, status: "scheduled" };
      await buyer("visit", { ...f, action: "pause" });
      await buyer("visit", { ...f, status: "paused", action: "resume" });
      const move = { ...f, action: "move", start: visits[1].starts_at };
      await buyer("visit", move);
      await worker("visit", { ...move, action: "confirm" }, 409);
      const alternative = { ...move, start: later(1440 * 9) };
      await buyer("visit", alternative);
      await worker("visit", { ...alternative, action: "confirm" });
      for (const ordinal of [1, 2, 3])
        await worker("visit", { ...f, ordinal, action: "complete" });
    }
    await worker("orders", { id, action: "deliver", body: "Complete" });
    await buyer("orders", { id, action: "approve" });
    assert.equal(
      (await worker("state")).orders.find((o: { id: string }) => o.id === id)
        .status,
      "completed",
    );
    assert.ok(
      (await PDFDocument.load(await worker("exports/" + id))).getPageCount(),
    );
    console.log(
      sample.title +
        " published, matched, quoted, negotiated, hired and completed",
    );
  }
}
