import { useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Plus,
  Search,
  X,
  ArrowUpRight,
  ArrowRight,
  Camera,
  Palette,
  Wrench,
  CodeXml,
  PenLine,
  GraduationCap,
  Brush,
  PartyPopper,
  ChartColumn,
  Store,
  Scissors,
  Leaf,
  HandHeart,
  Truck,
  ChefHat,
  Music,
  Languages,
  PawPrint,
  Hammer,
  Video,
  Sparkles,
  Sun,
  Car,
  Tractor,
  Shirt,
  BookOpen,
  Printer,
  Dumbbell,
  Paintbrush,
  Headphones,
  Monitor,
  Sprout,
  Globe,
  Building,
  Droplets,
  PencilRuler,
  Megaphone,
  BriefcaseBusiness,
  Users,
  Accessibility,
  Recycle,
  Package,
  Sofa,
  ClipboardList,
  Cpu,
  Boxes,
  Database,
  MapPin,
} from "lucide-react";
import {
  catalogue,
  categoryFor,
  categories,
  byCategory,
  knownSkills,
  families,
  skillList,
  skillText,
  skillKey,
  containsSkill,
  listingPath,
  tidy,
} from "./catalogue";

const iconMap = new Map([
  ["Photography", Camera],
  ["Design", Palette],
  ["Home repairs", Wrench],
  ["Web & tech", CodeXml],
  ["Writing", PenLine],
  ["Tutoring", GraduationCap],
  ["Cleaning", Brush],
  ["Events", PartyPopper],
  ["Business support", ClipboardList],
  ["Video & animation", Video],
  ["Music & audio", Music],
  ["Arts & crafts", Paintbrush],
  ["Printing & signage", Printer],
  ["Performing arts", Headphones],
  ["Building & finishing", Building],
  ["Woodwork & metalwork", Hammer],
  ["Electrical & solar", Sun],
  ["Water & irrigation", Droplets],
  ["Gardens & landscaping", Leaf],
  ["Architecture & interiors", Sofa],
  ["Appliance repair", Wrench],
  ["Software & apps", CodeXml],
  ["Data & AI", Database],
  ["IT & device support", Monitor],
  ["Product & UX", PencilRuler],
  ["Engineering & fabrication", Cpu],
  ["Translation & languages", Languages],
  ["Marketing & sales", Megaphone],
  ["Accounting & bookkeeping", ChartColumn],
  ["Consulting & operations", BriefcaseBusiness],
  ["Careers & recruitment", Users],
  ["Retail & e-commerce", Store],
  ["Lessons & workshops", BookOpen],
  ["Research & learning", GraduationCap],
  ["Accessibility support", Accessibility],
  ["Care & companionship", HandHeart],
  ["Community services", Globe],
  ["Food & catering", ChefHat],
  ["Hair & beauty", Scissors],
  ["Fashion & tailoring", Shirt],
  ["Sports & fitness", Dumbbell],
  ["Travel & hospitality", MapPin],
  ["Personal assistance", Package],
  ["Pet care", PawPrint],
  ["Farming & crops", Sprout],
  ["Animal husbandry", Tractor],
  ["Machinery & equipment", Boxes],
  ["Transport & delivery", Truck],
  ["Vehicle services", Car],
  ["Environment & recycling", Recycle],
]);
export function Icon({ name }: { name: string }) {
  const I = iconMap.get(name) || Sparkles;
  return (
    <span
      className={"bubble tone" + (Math.max(0, categories.indexOf(name)) % 4)}
    >
      <I />
    </span>
  );
}

type PickerProps = {
  initial?: string;
  category?: string;
  label?: string;
  required?: boolean;
  preferred?: string;
  onChange?: (text: string) => void;
  browsing?: boolean;
};
export function SkillPicker({
  initial = "",
  category = "",
  label = "Skills",
  required = false,
  preferred = "",
  onChange,
  browsing,
}: PickerProps) {
  const id = useId(),
    input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState(() => skillList(initial)),
    [query, setQuery] = useState("");
  const list = items.filter((v) => !browsing || v !== "Just browsing");
  const combined = skillText([...list, query].join(", "));
  const value =
    browsing && !combined && !query && items.includes("Just browsing")
      ? "Just browsing"
      : combined;
  const keys = new Set(list.map(skillKey));
  const suggestions = skillList(
    [
      ...skillList(preferred),
      ...(byCategory.get(category) || [
        "Plumbing",
        "Tailoring",
        "Data entry",
        "Maths tutoring",
        "Catering",
        "Gardening",
      ]),
      ...knownSkills,
    ].join(","),
  )
    .filter((s) => !keys.has(skillKey(s)) && containsSkill(query, s))
    .slice(0, 6);
  const invalid =
    value.length > 1000
      ? "Keep your skills under 1,000 characters."
      : required && !combined && query
        ? "Enter at least one skill."
        : "";
  function update(selected: string[], text = "") {
    setItems(selected);
    setQuery(text);
    onChange?.(skillText([...selected, text].join(", ")));
  }
  function add(text: string) {
    if (!skillText(text)) return;
    update(skillList([...list, text].join(", ")));
    input.current?.focus();
  }
  return (
    <div className="skillPicker">
      <label htmlFor={id}>
        {label}
        {required ? "" : " (optional)"}
      </label>
      <small id={id + "-hint"}>
        Pick a suggestion or type a custom skill. Press Enter or Add. Separate
        multiple skills with commas.
      </small>
      <div className="skillTags" aria-live="polite">
        {items.map((item) => (
          <button
            type="button"
            className="skillChip active"
            key={item}
            aria-label={"Remove " + item}
            onClick={() => {
              update(
                items.filter((v) => v !== item),
                query,
              );
              input.current?.focus();
            }}
          >
            {item}
            <X />
          </button>
        ))}
      </div>
      <div className="skillInput">
        <input
          id={id}
          ref={(el) => {
            input.current = el;
            el?.setCustomValidity(invalid);
          }}
          autoComplete="off"
          value={query}
          aria-describedby={id + "-hint"}
          placeholder="Search or add a custom skill"
          required={required && !list.length}
          maxLength={1000}
          onChange={(e) => update(list, e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add(query);
            }
          }}
        />
        <button
          type="button"
          className="btn"
          onClick={() => add(query)}
          disabled={!skillText(query) || !!invalid}
        >
          <Plus /> Add
        </button>
      </div>
      <input type="hidden" name={browsing ? "needs" : "skills"} value={value} />
      {invalid ? <small role="alert">{invalid}</small> : null}
      {suggestions.length > 0 && (
        <div className="skillTags">
          {suggestions.map((skill) => (
            <button
              type="button"
              className="skillChip"
              key={skill}
              onClick={() => add(skill)}
            >
              <Plus />
              {skill}
            </button>
          ))}
        </div>
      )}
      {query.trim() && !suggestions.length && !invalid && (
        <small>
          {keys.has(skillKey(query))
            ? "Already added."
            : "Your own wording is welcome. Add this skill to your list."}
        </small>
      )}
      {browsing && (
        <button
          className="more"
          type="button"
          onClick={() => update(["Just browsing"])}
        >
          I’m just browsing
        </button>
      )}
    </div>
  );
}

const featured = [
  "Photography",
  "Design",
  "Home repairs",
  "Web & tech",
  "Farming & crops",
  "Food & catering",
  "Fashion & tailoring",
  "Tutoring",
];
export function Categories() {
  return (
    <div className="categories">
      {featured.map((n) => (
        <Link
          key={n}
          to={"/services?category=" + encodeURIComponent(n)}
          className="card"
        >
          <div className="between">
            <Icon name={n} />
            <ArrowUpRight />
          </div>
          <h3>{n}</h3>
        </Link>
      ))}
    </div>
  );
}

export function Directory({
  side,
  community,
  services,
}: {
  side?: "client" | "provider";
  community: string[];
  services: string[];
}) {
  const [search, setSearch] = useState(""),
    [family, setFamily] = useState("");
  const q = tidy(search);
  const results = catalogue
    .filter((c) => !family || c.group === family)
    .map((c) => ({
      ...c,
      skills: containsSkill(q, c.name, c.group)
        ? c.skills
        : c.skills.filter((s) => containsSkill(q, s)),
    }))
    .filter((c) => c.skills.length);
  const existing = new Set(knownSkills.map(skillKey));
  const offered = new Set(skillList(services.join(",")).map(skillKey));
  const extra = skillList([...community, ...services].join(","))
    .filter(
      (s) =>
        s.length <= 100 && !existing.has(skillKey(s)) && containsSkill(q, s),
    )
    .sort((a, b) => a.localeCompare(b));
  const matching = categoryFor(q) || "Other";
  return (
    <>
      <div className="card stack catalogueSearch">
        <label htmlFor="searchSkills">Find a category or skill</label>
        <div className="skillInput">
          <input
            type="search"
            id="searchSkills"
            placeholder="Try braiding, solar or SEO"
            maxLength={100}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Link className="btn" to={"/services?q=" + encodeURIComponent(q)}>
            <Search /> Services
          </Link>
        </div>
        <div className="skillTags">
          {["", ...families].map((group) => (
            <button
              key={group}
              type="button"
              className={"skillChip" + (family === group ? " active" : "")}
              aria-pressed={family === group}
              onClick={() => setFamily(group)}
            >
              {group || "All categories"}
            </button>
          ))}
        </div>
      </div>
      <div className="skillCallout">
        <div className="grow">
          <h3>{q ? "Work with “" + q + "”" : "Have a skill of your own?"}</h3>
          <small>
            {q
              ? "Start with this skill and set your own price."
              : "Choose Other and add your own skill, service and price."}
          </small>
        </div>
        <div className="actions">
          {side !== "client" && (
            <Link className="btn" to={listingPath(true, matching, q)}>
              List a service <ArrowRight />
            </Link>
          )}
          {side !== "provider" && (
            <Link className="btn outline" to={listingPath(false, matching, q)}>
              Post a job
            </Link>
          )}
        </div>
      </div>
      {q && (
        <div className="actions">
          <Link to={"/people?q=" + encodeURIComponent(q)}>
            Find providers <ArrowUpRight />
          </Link>
          {side !== "client" && (
            <Link to={"/jobs?q=" + encodeURIComponent(q)}>
              Find work <ArrowUpRight />
            </Link>
          )}
        </div>
      )}
      {!family && extra.length > 0 && (
        <section className="card stack">
          <h3>Skills added by providers</h3>
          <div className="skillTags">
            {extra.slice(0, 24).map((s) => (
              <Link
                className="skillChip"
                key={s}
                to={
                  (offered.has(skillKey(s)) ? "/services?q=" : "/people?q=") +
                  encodeURIComponent(s)
                }
              >
                {s}
                <ArrowUpRight />
              </Link>
            ))}
          </div>
        </section>
      )}
      <p role="status">
        {results.length
          ? results.length +
            (results.length === 1 ? " category" : " categories")
          : "No preset matches. Try another search or use your own skill above."}
      </p>
      <div className="catalogueGrid">
        {results.map((c) => (
          <section className="card stack" key={c.name}>
            <Link
              className="row categoryTitle"
              to={"/services?category=" + encodeURIComponent(c.name)}
            >
              <Icon name={c.name} />
              <h3 className="grow">{c.name}</h3>
              <ArrowUpRight />
            </Link>
            <div className="skillTags">
              {c.skills.map((s) => (
                <Link
                  className="skillChip"
                  key={s}
                  to={"/services?q=" + encodeURIComponent(s)}
                >
                  {s}
                </Link>
              ))}
            </div>
            {side !== "client" && (
              <div className="between">
                <Link
                  to={listingPath(
                    true,
                    c.name,
                    q && c.skills.length === 1 ? c.skills[0] : "",
                  )}
                >
                  Offer a service
                </Link>
                <Link to={"/jobs?category=" + encodeURIComponent(c.name)}>
                  Find work <ArrowRight />
                </Link>
              </div>
            )}
          </section>
        ))}
      </div>
    </>
  );
}
