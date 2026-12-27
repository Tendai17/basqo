import type { Terms } from "./shared.ts";
export const starts = [
  "Immediately",
  "Within 30 minutes",
  "Within 1 hour",
  "Within 3 hours",
  "Today",
  "Tomorrow",
  "This week",
  "Choose date and time",
  "Flexible",
] as const;
export const fixed = starts[7];
export const kinds = [
  "Appointment",
  "Estimated working hours",
  "Project delivery",
  "To be agreed",
] as const;
export const pricing = [
  "Fixed total price",
  "Hourly rate",
  "Daily rate",
  "Budget range",
  "Request quotations",
  "Open to negotiation",
] as const;
export const frequencies = [
  "Once",
  "Daily",
  "Weekly",
  "Every two weeks",
  "Monthly",
  "Custom",
] as const;
export const minute = 60000,
  day = 1440 * minute;
export type Milestone = {
  title: string;
  description: string;
  due: string;
  deliverables: string;
  value?: number;
};
export type Schedule = {
  startMode: (typeof starts)[number];
  earliest: string;
  latest: string;
  responseMinutes: number;
  durationType: (typeof kinds)[number];
  deliveryMinutes: number;
  deliveryDeadline: string;
  preferred: string;
  pricing: (typeof pricing)[number];
  upper: number;
  materials: string;
  transport: string;
  inspection: boolean;
  answers: Record<string, string>;
  frequency: (typeof frequencies)[number];
  interval: number;
  visits: number;
  milestones: Milestone[];
  rehire?: string;
  items?: { label: string; cents: number }[];
  immediate?: boolean;
};
export function durationText(n: number) {
  const parts = [Math.floor(n / 1440), Math.floor((n % 1440) / 60), n % 60]
    .map((x, i) =>
      x ? x + " " + ["day", "hour", "minute"][i] + (x === 1 ? "" : "s") : "",
    )
    .filter(Boolean);
  return parts.length > 1
    ? parts.slice(0, -1).join(", ") + " and " + parts.at(-1)
    : parts[0] || "To be agreed";
}
export const stamp = (n: number) => new Date(n).toISOString();
export function windowFor(mode: string, now: number, start: string) {
  const midnight = Math.floor((now + 7200000) / day) * day - 7200000;
  const next = midnight + day;
  const at = Date.parse(start);
  const limit: Record<string, number> = {
    "Within 30 minutes": now + 30 * minute,
    "Within 1 hour": now + 60 * minute,
    "Within 3 hours": now + 180 * minute,
    Today: next - 1,
    Tomorrow: next + day - 1,
    "This week":
      next + ((7 - new Date(midnight + 7200000).getUTCDay()) % 7) * day - 1,
    [fixed]: at,
  };
  return {
    earliest: mode === fixed ? at : mode === "Tomorrow" ? next : now,
    latest: limit[mode] || 0,
  };
}
export function closingLimit(
  mode: string,
  latest: number,
  now: number,
  deadline = 0,
) {
  const ends = [latest, deadline].filter(Boolean);
  if (!ends.length) return Infinity;
  return Math.max(
    0,
    Math.floor(
      (Math.min(...ends) - now - (mode === fixed ? minute : 1)) / minute,
    ),
  );
}
export function dates(t: Partial<Terms>, start = Date.parse(t.start || "")) {
  if (!t.frequency || t.frequency === "Once") return [start];
  return Array.from({ length: t.visits || 1 }, (_, i) => {
    if (t.frequency === "Monthly") {
      const d = new Date(start + 7200000),
        n = d.getUTCDate();
      d.setUTCMonth(d.getUTCMonth() + i + 1, 0);
      d.setUTCDate(Math.min(n, d.getUTCDate()));
      return +d - 7200000;
    }
    return (
      start +
      i *
        (t.frequency === "Daily"
          ? 1
          : t.frequency === "Weekly"
            ? 7
            : t.frequency === "Every two weeks"
              ? 14
              : t.interval || 1) *
        day
    );
  });
}
export const appointment = (t: Partial<Terms>) =>
  !t.durationType || t.durationType === "Appointment";
export function workText(t: Terms) {
  return t.durationType === "To be agreed"
    ? "To be agreed"
    : (t.durationType || "Appointment") + " · " + durationText(t.duration);
}
export function budget(t: Terms) {
  const usd = (n: number) => "USD " + (n / 100).toFixed(2);
  if (!t.cents) return t.pricing || "Request quotations";
  if (t.proposal) return usd(t.cents);
  return (
    usd(t.cents) +
    (t.pricing === "Budget range"
      ? " – " + usd(t.upper!)
      : t.pricing === "Hourly rate"
        ? " / hour"
        : t.pricing === "Daily rate"
          ? " / day"
          : "")
  );
}
export function startText(t: Terms, date: (v: string) => string) {
  return t.startMode && t.startMode !== fixed && !t.proposal
    ? t.startMode
    : t.immediate && !t.proposal
      ? "Immediately"
      : t.start
        ? date(t.start)
        : "Flexible";
}
export function conditions(t: Terms) {
  return [
    t.preferred && "Preferred skills · " + t.preferred,
    t.materials,
    t.transport,
    t.inspection && "Site inspection required",
    t.frequency &&
      t.frequency !== "Once" &&
      (t.frequency === "Custom"
        ? "Every " + t.interval + " days"
        : t.frequency) +
        " · " +
        t.visits +
        " visits",
    ...Object.entries(t.answers || {}).map(([k, v]) => k + " · " + v),
  ].filter(Boolean) as string[];
}
