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
  start?: string;
  conditions?: string;
  costs?: string;
  equipment?: string;
  note?: string;
  question?: string;
};
const areas: Record<string, Point> = {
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
          : known.length
            ? known
            : photo
              ? ["Photography"]
              : [];
  const category = photo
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
    settings.minimum > t.cents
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
  const start = Date.parse(t.start);
  if (!(start > Date.now())) return;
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
    return;
  if (
    !settings.days.includes(cat.getUTCDay()) ||
    cat.toISOString().slice(11, 16) < settings.from ||
    (settings.until !== "24:00" &&
      (end.getUTCDate() !== cat.getUTCDate() ||
        end.toISOString().slice(11, 16) > settings.until))
  )
    return;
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
  if (p.rate) signals.push([10, Math.min(1, t.cents / p.rate)]);
  if (history.completed > 0)
    signals.push([5, Math.min(1, history.completed / 10)]);
  if (history.rating != null) signals.push([5, history.rating / 5]);
  const score = Math.round(
    (100 * signals.reduce((v, [w, s]) => v + w * s, 0)) /
      signals.reduce((v, [w]) => v + w, 0),
  );
  if (score >= threshold) return { score, reasons, distance: km };
}
