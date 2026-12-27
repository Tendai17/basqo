import { z } from "zod";
import {
  appointment,
  dates,
  minute,
  stamp,
  pricing,
  frequencies,
  kinds,
  starts,
  fixed,
  windowFor,
  closingLimit,
} from "./src/schedule.ts";
import { ensure } from "./matching.ts";
import type { Terms } from "./src/shared.ts";

const label = z.string().trim().min(1).max(160),
  note = z.string().trim().max(1000),
  integer = z.coerce.number().int().min(0).max(5256000);
const due = z.iso.datetime().or(z.literal(""));
const plan = z.object({
  startMode: z.enum(starts),
  responseMinutes: integer.min(1),
  durationType: z.enum(kinds),
  deliveryMinutes: integer.default(0),
  deliveryDeadline: due.default(""),
  preferred: note.default(""),
  pricing: z.enum(pricing).default("Fixed total price"),
  upper: z.number().int().nonnegative().max(100000000).default(0),
  materials: note.default(""),
  transport: note.default(""),
  inspection: z.boolean().default(false),
  answers: z
    .record(label, note)
    .refine((x) => Object.keys(x).length <= 20)
    .default({}),
  frequency: z.enum(frequencies).default("Once"),
  interval: integer.min(1).max(365).default(1),
  visits: integer.min(1).max(104).default(1),
  milestones: z
    .array(
      z.object({
        title: label,
        description: note,
        due: z.iso.datetime(),
        deliverables: note.min(1),
        value: z.number().int().nonnegative().max(100000000).optional(),
      }),
    )
    .max(40)
    .default([]),
  rehire: z.uuid().optional(),
});
function validate(t: Terms, now: number, offer = false) {
  const start = Date.parse(t.start),
    end = Date.parse(t.deliveryDeadline || "");
  ensure(
    t.durationType === "To be agreed" ? !t.duration && !offer : t.duration > 0,
    "Agree a positive work duration.",
  );
  if (t.durationType === "Project delivery") t.deliveryMinutes = t.duration;
  if (end)
    ensure(
      end > Math.max(start, now) &&
        (!appointment(t) || end >= start + t.duration * minute),
      "Delivery must follow the work.",
    );
  ensure(
    !t.milestones?.some(
      (m) =>
        Date.parse(m.due) < Math.max(start, now) ||
        (end && Date.parse(m.due) > end),
    ),
    "Check milestone dates against the start and delivery deadline.",
  );
  if (offer)
    ensure(
      (t.milestones || []).reduce((n, m) => n + (m.value || 0), 0) <= t.cents,
      "Milestone values exceed the total.",
    );
  if (t.frequency && t.frequency !== "Once") {
    ensure(
      t.visits! > 1 && appointment(t) && t.startMode === fixed,
      "Choose a scheduled appointment and at least two visits.",
    );
    const times = dates(t);
    ensure(
      times.every((at, i) => !i || at >= times[i - 1] + t.duration * minute),
      "Recurring appointments overlap.",
    );
  }
}
export function publishPlan(
  t: Terms,
  b: Record<string, unknown>,
  now = Date.now(),
) {
  if (!b.startMode) {
    const end = new Date(z.iso.datetime().parse(b.expires));
    ensure(
      +end > now && +end < Date.parse(t.start),
      "Choose a future deadline before the scheduled start.",
    );
    ensure(t.duration > 0 && t.cents > 0, "Check price and work duration.");
    return end;
  }
  const x = plan.parse(b);
  const { earliest, latest } = windowFor(x.startMode, now, t.start);
  ensure(
    Number.isFinite(earliest) && (x.startMode !== fixed || earliest > now),
    "Choose a future start in CAT.",
  );
  const max = closingLimit(
    x.startMode,
    latest,
    now,
    Date.parse(x.deliveryDeadline),
  );
  ensure(
    x.responseMinutes <= max,
    "Shorten the search to " +
      max +
      " minutes or choose a later start or delivery.",
  );
  Object.assign(t, x, {
    start: stamp(earliest),
    earliest: stamp(earliest),
    latest: latest ? stamp(latest) : "",
  });
  if (x.pricing === "Request quotations") t.cents = 0;
  else
    ensure(
      t.cents > 0 || x.pricing === "Open to negotiation",
      "Enter your budget.",
    );
  if (x.pricing === "Budget range")
    ensure(x.upper >= t.cents, "Check the budget range.");
  if (x.pricing !== "Fixed total price") t.price = "Negotiable";
  validate(t, now);
  return new Date(now + x.responseMinutes * minute);
}
const revision = z.object({
  duration: integer.min(1).optional(),
  durationType: z.enum(kinds).optional(),
  deliveryMinutes: integer.optional(),
  deliveryDeadline: due.optional(),
  materials: note.optional(),
  transport: note.optional(),
  revisions: integer.max(20).optional(),
  items: z
    .array(z.object({ label, cents: integer.max(100000000).min(1) }))
    .max(40)
    .default([]),
});
export function proposePlan(
  original: Terms,
  previous: Terms | undefined,
  b: Record<string, unknown>,
  price: number,
  expires: Date,
) {
  const prior = previous || original;
  const fields = revision.parse(b);
  const now = Date.now();
  const immediate = original.startMode === "Immediately" && !b.start;
  const start = immediate
    ? stamp(now)
    : z.iso.datetime().parse(b.start || prior.start);
  const at = Date.parse(start);
  ensure(immediate || at > now, "Propose a future start in CAT.");
  if (!original.startMode || original.startMode === fixed)
    ensure(at > +expires, "Propose a start after the search closes.");
  if (original.startMode !== fixed && original.latest)
    ensure(
      at <= Date.parse(original.latest) && at >= Date.parse(original.earliest!),
      "Start outside the requested time window.",
    );
  if (fields.items.length)
    ensure(
      fields.items.reduce((n, i) => n + i.cents, 0) === price,
      "Line items must equal the agreed total.",
    );
  else ensure(!prior.items?.length, "Confirm the itemized quotation.");
  const t = { ...prior, ...fields, start, immediate, cents: price };
  validate(t, now, true);
  return t;
}
