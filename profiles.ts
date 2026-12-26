import { skillText } from "./src/catalogue.ts";
import { z } from "zod";
import { categories, type Side } from "./src/shared.ts";
const name = z.string().trim().min(1).max(120);
const brief = z.string().trim().max(1000).default("");
const optional = z.string().trim().max(160).default("");
const phone = optional
  .transform((v) =>
    v
      .replace(/[ ()-]/g, "")
      .replace(/^0/, "+263")
      .replace(/^263/, "+263"),
  )
  .pipe(
    z.string().regex(/^(?:\+263\d{8,10})?$/, "Enter a Zimbabwean phone number"),
  );
const common = z.object({
  type: z.enum(["Individual", "Firm"]),
  display: name,
  given: name,
  surname: name,
  town: name,
  suburb: optional,
  languages: name,
  phone,
  intro: brief,
});
const firm = z.object({
  trading: name,
  legal: optional,
  industry: name,
  description: brief.pipe(z.string().min(1)),
  coverage: name,
  position: name,
  contact: z.email().max(254),
  authority: z.literal("yes"),
  website: z.union([z.literal(""), z.url({ protocol: /^https$/ })]).default(""),
  teamSize: optional,
});
export const skillsField = brief
  .transform(skillText)
  .pipe(z.string().max(1000));
const client = z.object({
  needs: skillsField,
  mode: z.enum(["Remote", "On-site", "Both"]),
  preferences: brief,
});
const provider = z.object({
  title: name,
  services: brief.pipe(z.string().min(1)),
  category: z.enum(categories),
  experience: name,
  skills: skillsField.pipe(z.string().min(1, "Add at least one skill.")),
  bio: brief.pipe(z.string().min(1)),
  area: name,
  mode: z.enum(["Remote", "On-site", "Both"]),
  schedule: name,
  rate: z.coerce
    .number()
    .min(0.01)
    .max(1000000)
    .transform((x) => Math.round(x * 100)),
  unit: name,
  portfolio: brief,
  qualifications: brief,
});
export const draft = z.object({
  step: z.number().int().min(0).max(4),
  values: z
    .record(z.string().regex(/^[a-zA-Z]{1,32}$/), z.string().max(1200))
    .refine((x) => Object.keys(x).length <= 45),
});
export function finishProfile(side: Side, b: Record<string, unknown>) {
  const identity = common.parse(b);
  const company = identity.type === "Firm" ? firm.parse(b) : null;
  const publicName = company?.trading || identity.display;
  const organization = company
    ? {
        industry: company.industry,
        description: company.description,
        website: company.website,
        teamSize: company.teamSize,
      }
    : {};
  const display = { type: identity.type, name: publicName, ...organization };
  const completed =
    side === "provider"
      ? { ...display, ...provider.parse(b), languages: identity.languages }
      : {
          ...display,
          ...client.parse(b),
          area: identity.town,
          intro: identity.intro,
        };
  // Only owner data contains representative and business contact details.
  return { completed, privateFields: { ...identity, ...company } };
}
const visible = [
  "name",
  "type",
  "title",
  "area",
  "industry",
  "description",
  "website",
  "teamSize",
  "services",
  "category",
  "skills",
  "experience",
  "bio",
  "mode",
  "schedule",
  "rate",
  "unit",
  "portfolio",
  "languages",
  "qualifications",
];
export function publicProvider(raw: Record<string, unknown>) {
  return Object.fromEntries(
    visible
      .filter((k) => typeof raw[k] === "string" || typeof raw[k] === "number")
      .map((k) => [k, raw[k]]),
  );
}
