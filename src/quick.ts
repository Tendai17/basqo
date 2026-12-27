import { appointment, dates, minute, day, fixed } from "./schedule.ts";
import type { Profile, Terms } from "./shared.ts";
import { catalogue, fold, skillKey, skillList } from "./catalogue.ts";

export type Point = [number, number];
export type Preferences = {
  area: string;
  radius: number;
  point?: Point;
  categories: string;
  remote: boolean;
  minimum: number;
  capacity: number;
  from: string;
  until: string;
  days: number[];
};
export type Candidate = {
  post: string;
  provider: string;
  score: number;
  state: string;
  reasons: string[];
  distance: number | null;
  delivered: string | null;
  viewed: string | null;
  considering: string | null;
  deadline: string | null;
};
export type Details = {
  plan?: Terms;
  start?: string;
  conditions?: string;
  costs?: string;
  equipment?: string;
  note?: string;
  question?: string;
};
export const areas: Record<string, Point> = {
  harare: [-17.83, 31.05],
  avondale: [-17.8, 31.04],
  borrowdale: [-17.76, 31.1],
  "mount pleasant": [-17.77, 31.05],
  highlands: [-17.8, 31.1],
  eastlea: [-17.82, 31.08],
  bulawayo: [-20.15, 28.58],
  mutare: [-18.97, 32.67],
  gweru: [-19.45, 29.82],
  masvingo: [-20.07, 30.83],
  chitungwiza: [-18.01, 31.08],
  kwekwe: [-18.93, 29.82],
  chinhoyi: [-17.36, 30.2],
  "victoria falls": [-17.93, 25.83],
  marondera: [-18.19, 31.55],
  bindura: [-17.3, 31.33],
};
export function suggest(input: string) {
  const text = fold(input),
    photo = /\b(photo(graph\w*)?|pictures?|photos)\b/.test(text);
  const known = catalogue.flatMap((c) =>
    c.skills.filter((k) => text.includes(fold(k))),
  );
  const skills =
    photo && /menu|food|restaurant/.test(text)
      ? ["Food photography", "Product photography", "Photo editing"]
      : /plumb|leak|burst pipe/.test(text)
        ? ["Plumbing"]
        : /logo|branding|graphic design/.test(text)
          ? ["Graphic design"]
          : /website|web developer/.test(text)
            ? ["Web development"]
            : /cleaning/.test(text)
              ? ["Cleaning"]
              : known.length
                ? known
                : photo
                  ? ["Photography"]
                  : [];
  const category =
    skills[0] === "Cleaning"
      ? "Cleaning"
      : photo
        ? "Photography"
        : skills[0] === "Graphic design"
          ? "Design"
          : catalogue.find((c) => c.skills.includes(skills[0]))?.name;
  const area = Object.keys(areas).find((a) => text.includes(a));
  const name = area?.replace(/\b\w/g, (s) => s.toUpperCase());
  const suburb =
    area &&
    [
      "avondale",
      "borrowdale",
      "mount pleasant",
      "highlands",
      "eastlea",
    ].includes(area);
  return {
    skills,
    category,
    town: suburb ? "Harare" : name,
    suburb: suburb ? name : "",
    mode: /remote|online/.test(text)
      ? "Remote"
      : photo || area || skills.includes("Plumbing")
        ? "On-site"
        : "",
  };
}
export function distance(a: Point, b: Point) {
  const rad = Math.PI / 180;
  return (
    12742 *
    Math.asin(
      Math.sqrt(
        Math.sin(((a[0] - b[0]) * rad) / 2) ** 2 +
          Math.cos(a[0] * rad) *
            Math.cos(b[0] * rad) *
            Math.sin(((a[1] - b[1]) * rad) / 2) ** 2,
      ),
    )
  );
}
const key = (s: string) => (fold(s) === "photo" ? "photography" : skillKey(s));
const equivalents: Record<string, string[]> = {
  "graphic design": [
    "logo design",
    "brand identity",
    "branding",
    "branding specialist",
    "visual designer",
    "visual design",
  ],
  photography: [
    "photo",
    "portrait photography",
    "food photography",
    "product photography",
    "event photography",
    "wedding photography",
  ],
  "web development": [
    "website development",
    "frontend development",
    "wordpress",
    "e commerce development",
    "web developer",
  ],
  cleaning: ["house cleaning", "office cleaning"],
  "responsive design": ["responsive web design", "mobile responsive design"],
  "building repairs": ["general maintenance", "bricklaying"],
  seo: ["search engine optimisation", "search engine optimization"],
  plumbing: ["plumbing repairs", "pipe fitting", "leak repairs"],
};
export function evaluate(
  t: Terms,
  p: Profile,
  settings: Preferences,
  location: Point | undefined,
  history: { completed: number; rating: number | null },
  threshold = 65,
  preciseDistance?: number | null,
) {
  const requested = skillList(t.skills || t.category).map(key);
  const offered = skillList([p.skills, p.services, p.title].join(",")).map(key);
  if (!p.name || !p.skills || !p.area || !p.mode || !p.category) return;
  if (
    !requested.length ||
    !requested.every((k) =>
      offered.some((v) => v === k || equivalents[k]?.includes(v)),
    )
  )
    return;
  const onsite = t.mode === "On-site";
  if (
    (p.mode !== "Both" && p.mode !== t.mode) ||
    (!onsite && !settings.remote) ||
    (!!t.cents &&
      settings.minimum >
        (t.pricing === "Budget range" && !t.items ? t.upper! : t.cents) &&
      !["Hourly rate", "Daily rate"].includes(t.pricing || ""))
  )
    return;
  const categories = skillList(settings.categories).map(fold);
  if (categories.length && !categories.includes(fold(t.category))) return;
  if (
    t.qualification &&
    !skillList(p.qualifications).map(fold).includes(fold(t.qualification))
  )
    return;
  if (t.experience && history.completed < t.experience) return;
  if (!fitsHours(t, settings)) return;
  const reasons = ["Required skills", "Available"],
    signals = [
      [35, requested.every((k) => offered.includes(k)) ? 1 : 0.9],
      [10, 1],
    ];
  let km: number | null = null;
  if (onsite) {
    const town = fold(t.area),
      area = fold(t.suburb || t.area),
      service = skillList(settings.area).map(fold);
    const origin = location || areas[area],
      base =
        settings.point ||
        (service.length === 1 ? areas[service[0]] : undefined);
    const radius = Math.min(t.radius || 25, settings.radius);
    if (origin && base) {
      const d = preciseDistance ?? distance(origin, base);
      if (d > radius) return;
      km = d < 1 ? null : Math.round(d);
      signals.push([20, 1 - (0.65 * d) / radius]);
    } else if (!service.includes(area) && !service.includes(town)) return;
    reasons.push("Service area");
  } else reasons.push("Remote");
  if (t.category !== "Other") {
    const relevant =
      t.category === p.category || categories.includes(fold(t.category));
    signals.push([15, Number(relevant)]);
    if (relevant) reasons.push(t.category);
  }
  const preferred = skillList(t.preferred || "").map(key);
  const hits = preferred.filter((k) =>
    offered.some((v) => v === k || equivalents[k]?.includes(v)),
  ).length;
  if (hits) {
    reasons.push(
      hits + (hits === 1 ? " preferred skill" : " preferred skills"),
    );
    signals.push([(12 * hits) / preferred.length, 1]);
  }
  if (p.rate && t.cents) signals.push([10, Math.min(1, t.cents / p.rate)]);
  if (history.completed > 0)
    signals.push([5, Math.min(1, history.completed / 10)]);
  if (history.rating != null) signals.push([5, history.rating / 5]);
  const score = Math.round(
    (100 * signals.reduce((v, [w, s]) => v + w * s, 0)) /
      signals.reduce((v, [w]) => v + w, 0),
  );
  if (score >= threshold)
    return {
      score: preferred.length
        ? Math.round(score * (0.92 + (0.08 * hits) / preferred.length))
        : score,
      reasons,
      distance: km,
    };
}

export function fitsHours(t: Terms, settings: Preferences) {
  if (!appointment(t)) return true;
  return dates(t).every((start) => {
    const cat = new Date(start + 7200000),
      end = new Date(+cat + t.duration * 60000);
    if (
      end.toISOString().slice(0, 10) !== cat.toISOString().slice(0, 10) &&
      !(
        settings.days.length === 7 &&
        settings.from === "00:00" &&
        settings.until === "24:00"
      ) &&
      !(
        settings.until === "24:00" &&
        t.duration <= 1440 &&
        end.toISOString().slice(11, 16) === "00:00"
      )
    )
      return false;
    if (
      !settings.days.includes(cat.getUTCDay()) ||
      cat.toISOString().slice(11, 16) < settings.from ||
      (settings.until !== "24:00" &&
        (end.getUTCDate() !== cat.getUTCDate() ||
          end.toISOString().slice(11, 16) > settings.until))
    )
      return false;

    return true;
  });
}
// Town/suburb centres are approximate. Allow travel between known physical
// bookings at an estimated 40 km/h. Never expose a provider's other stops.
function travelTime(a: Terms, b: Terms) {
  if (a.mode !== "On-site" || b.mode !== "On-site") return 0;
  const point = (t: Terms) =>
    areas[fold(t.suburb || "")] || areas[fold(t.area || "")];
  const from = point(a),
    to = point(b);
  return from && to ? Math.ceil((distance(from, to) * 60) / 40) * minute : 0;
}
export function free(t: Terms, bookings: Terms[], capacity = 1) {
  if (!appointment(t)) {
    const end = (job: Terms) =>
      job.deliveryDeadline
        ? Date.parse(job.deliveryDeadline)
        : job.durationType === "Project delivery"
          ? Date.parse(job.start) + job.duration * minute
          : Infinity;
    const projects = bookings.filter(
      (x) =>
        !appointment(x) &&
        end(x) > Date.parse(t.start) &&
        Date.parse(x.start) < end(t),
    );
    return (
      projects.length < capacity &&
      (!t.deliveryDeadline ||
        Date.parse(t.deliveryDeadline) > Date.parse(t.start))
    );
  }
  return dates(t).every(
    (start) =>
      Number.isFinite(start) &&
      !bookings.some((x) => {
        const at = Date.parse(x.start),
          travel = travelTime(t, x);
        return (
          appointment(x) &&
          at < start + t.duration * minute + travel &&
          at + x.duration * minute + travel > start
        );
      }),
  );
}
// A request may cover a range. Find a viable slot without changing the client's terms.
export function availableSlot(
  t: Terms,
  settings: Preferences,
  bookings: Terms[],
  exact: boolean,
  now = Date.now(),
) {
  const from = Date.parse(t.start);
  const immediate = t.immediate || (!exact && t.startMode === "Immediately");
  const locked = exact || !t.startMode || t.startMode === fixed;
  if (locked && !immediate && from <= now) return;
  if (t.deliveryDeadline && Date.parse(t.deliveryDeadline) <= now) return;
  if (t.milestones?.some((m) => Date.parse(m.due) <= now)) return;
  const first = immediate ? now : locked ? from : Math.max(now, from);
  const limit =
    locked || immediate
      ? first
      : Math.min(
          Date.parse(t.latest || "") || first + 8 * day,
          Date.parse(t.deliveryDeadline || "") || Infinity,
          first + 8 * day,
        );
  const [h, m] = settings.from.split(":").map(Number);
  const open =
    Math.floor((first + 7200000) / day) * day - 7200000 + (60 * h + m) * minute;
  const times = [
    first,
    ...Array.from({ length: 9 }, (_, i) => open + i * day),
    ...bookings.map(
      (x) => Date.parse(x.start) + x.duration * minute + travelTime(t, x),
    ),
  ];
  for (const at of times) {
    if (!(at >= first && at <= limit)) continue;
    const slot = { ...t, start: new Date(at).toISOString() };
    if (
      slot.deliveryDeadline &&
      appointment(slot) &&
      Date.parse(slot.deliveryDeadline) < at + slot.duration * minute
    )
      continue;
    if (free(slot, bookings, settings.capacity) && fitsHours(slot, settings))
      return slot;
  }
}
