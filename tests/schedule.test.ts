import { test } from "node:test";
import assert from "node:assert/strict";
import {
  windowFor,
  closingLimit,
  minute,
  day,
  dates,
  durationText,
  stamp,
  fixed,
} from "../src/schedule.ts";
import { publishPlan } from "../planning.ts";
import { free, evaluate, availableSlot } from "../src/quick.ts";
import { preferences } from "../matching.ts";
import type { Terms, Profile } from "../src/shared.ts";
const now = Date.parse("2026-01-31T08:00:00Z");
const job = {
  duration: 120,
  start: stamp(now + day),
  cents: 20000,
  category: "Web & tech",
  skills: "Web development",
  mode: "Remote",
} as Terms;
test("CAT boundaries, month ends, suggested deadline and mixed durations", () => {
  assert.deepEqual(windowFor("Today", now, ""), {
    earliest: now,
    latest: Date.parse("2026-01-31T21:59:59.999Z"),
  });
  assert.equal(
    windowFor("Tomorrow", now, "").earliest,
    Date.parse("2026-01-31T22:00:00Z"),
  );
  assert.deepEqual(
    dates({ frequency: "Monthly", visits: 3, start: stamp(now) }).map(stamp),
    [
      "2026-01-31T08:00:00.000Z",
      "2026-02-28T08:00:00.000Z",
      "2026-03-31T08:00:00.000Z",
    ],
  );
  assert.equal(closingLimit(fixed, now + 61 * minute, now), 60);
  assert.equal(durationText(4590), "3 days, 4 hours and 30 minutes");
});
test("expired and conflicting searches fail, older minute terms and multi-day offers work", () => {
  assert.throws(() =>
    publishPlan({ ...job }, { expires: stamp(now - 1) }, now),
  );
  assert.throws(() =>
    publishPlan(
      { ...job },
      { startMode: fixed, responseMinutes: 1440, durationType: "Appointment" },
      now,
    ),
  );
  assert.equal(
    +publishPlan(
      { ...job, start: stamp(now + 5 * day) },
      { expires: stamp(now + 3 * day) },
      now,
    ),
    now + 3 * day,
  );
  assert.ok(!free(job, [job]));
  assert.ok(free({ ...job, durationType: "Project delivery" }, [job]));
  assert.ok(
    !free({ ...job, visits: 4, frequency: "Weekly" }, [
      { ...job, start: stamp(now + 15 * day) },
    ]),
  );
});
test("remote preferred skills improve rank without exclusion, project sessions and physical hours differ", () => {
  const p = {
    name: "Tester",
    mode: "Remote",
    area: "Mutare",
    category: job.category,
    skills: "Web developer",
  } as Profile;
  const settings = preferences.parse({
    area: p.area,
    from: "09:00",
    until: "15:00",
  });
  const t = {
    ...job,
    durationType: "Project delivery",
    duration: 20160,
    preferred: "React",
  } as Terms;
  const score = (profile: Profile) =>
    evaluate(t, profile, settings, undefined, { completed: 0, rating: null })
      ?.score;
  assert.ok(
    score(p)! > 0 && score({ ...p, skills: p.skills + ",React" })! > score(p)!,
  );
  assert.ok(availableSlot(t, settings, [], true, now));
  assert.ok(
    !availableSlot({ ...job, duration: 1440 }, settings, [], true, now),
  );
  assert.ok(!availableSlot(t, settings, [t], true, now));
});
test("consecutive physical bookings allow travel while remote work has no travel penalty", () => {
  const first = { ...job, area: "Harare", mode: "On-site" };
  const next = {
    ...first,
    area: "Bulawayo",
    start: stamp(Date.parse(first.start) + first.duration * minute),
  };
  assert.equal(free(next, [first]), false);
  assert.equal(free({ ...next, mode: "Remote" }, [first]), true);
});
