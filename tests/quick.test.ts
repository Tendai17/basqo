import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate, suggest } from "../src/quick.ts";
import { preferences } from "../matching.ts";
import type { Terms, Profile } from "../src/shared.ts";
const t = {
  skills: "Plumber",
  category: "Home repairs",
  mode: "On-site",
  radius: 25,
  area: "Harare",
  cents: 5000,
  start: new Date(Date.now() + 86400000).toISOString(),
  duration: 60,
} as Terms;
const p = {
  name: "Provider",
  area: "Harare",
  skills: "Plumbing",
  category: t.category,
  mode: "Both",
  rate: 5000,
} as Profile;
const s = preferences.parse({ area: "Avondale" });
const history = { completed: 0, rating: null };
test("Zimbabwean briefs produce editable suggestions", () => {
  assert.deepEqual(suggest("Photograph my restaurant menu in Avondale"), {
    town: "Harare",
    suburb: "Avondale",
    mode: "On-site",
    category: "Photography",
    skills: ["Food photography", "Product photography", "Photo editing"],
  });
});
test("all required skills, mode, schedule, qualification and budget gate ranking", () => {
  assert.ok(evaluate(t, p, s, undefined, history));
  for (const skills of ["Photography", "Plumbing, Welding"])
    assert.equal(
      evaluate({ ...t, skills }, p, s, undefined, history),
      undefined,
    );
  for (const rule of [
    { days: [] },
    { minimum: 5100 },
    { categories: "Design" },
    { area: "Mutare" },
  ])
    assert.equal(
      evaluate(t, p, { ...s, ...rule }, undefined, history),
      undefined,
    );
  assert.equal(
    evaluate({ ...t, qualification: "Licence" }, p, s, undefined, history),
    undefined,
  );
  assert.equal(
    evaluate(t, { ...p, mode: "Remote" }, s, undefined, history),
    undefined,
  );
  assert.equal(evaluate(t, p, s, undefined, history, 101), undefined);
});
test("nearby professional ranks higher and remote work drops distance and missing history", () => {
  const far = evaluate(t, p, { ...s, area: "Borrowdale" }, undefined, history)!;
  assert.ok(evaluate(t, p, s, undefined, history)!.score > far.score);
  assert.equal(
    evaluate(
      { ...t, mode: "Remote" },
      p,
      { ...s, area: "Mutare" },
      undefined,
      history,
    )?.score,
    100,
  );
});
test("design equivalents cover appropriate specialisms only", () => {
  for (const skills of [
    "Branding specialist",
    "Visual designer",
    "Logo designer",
  ]) {
    assert.ok(
      evaluate(
        { ...t, category: "Design", skills: "Graphic designer" },
        { ...p, category: "Design", skills },
        s,
        undefined,
        history,
      ),
    );
  }
});
