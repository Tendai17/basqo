import {
  Management,
  OwnerMenu,
  Library,
  Proposals,
  statusOf,
} from "./Listings";
import { Display, translate } from "./display";
import { Progress, type Visit, type Step } from "./Progress";
import {
  workText,
  startText,
  budget,
  conditions,
  durationText,
} from "./schedule";
import { prepareTab, tabFetch, subscribe, TabImage, TabDownload } from "./tab";
import {
  PublicLayout,
  ClientLayout,
  ProviderLayout,
  PublicQuick,
  Hub,
  activity,
} from "./Portals";
import { duplicateNotice, wrongPortal } from "./shared";
import {
  QuickJob,
  QuickEditor,
  Availability,
  LiveNotices,
  AlertSettings,
  Extras,
} from "./QuickJobs";
import type { Candidate, Preferences, Point } from "./quick";
import { Categories, Directory, Icon, SkillPicker } from "./skills";
import {
  catalogue,
  containsSkill,
  listingPath,
  knownSkills,
  skillList,
  skillText,
  categoryFor,
} from "./catalogue";
import {
  Auth,
  Choices,
  Enter,
  Callback,
  Setup,
  route,
  type DraftData,
} from "./entry";
import { sideOf, homeFor, type Side } from "./shared";
import { Navigate } from "react-router-dom";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Link,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import {
  lazy,
  Suspense,
  useLayoutEffect,
  useEffect,
  useState,
  createContext,
  useContext,
  type ReactNode,
} from "react";
import {
  Plus,
  BriefcaseBusiness,
  ArrowUpRight,
  ArrowRight,
  ArrowLeft,
  Search,
  Store,
  FileText,
  Zap,
  ChevronRight,
  Sparkles,
  Bookmark,
  MapPin,
  Check,
  Download,
  MessageCircle,
  Clock,
} from "lucide-react";
import {
  categories,
  date,
  money,
  match,
  type Post,
  type Profile,
  type Terms,
  type Order,
  type Offer,
} from "./shared";
import "@fontsource-variable/manrope";
import "@fontsource-variable/dm-sans";
import "./style.css";
const Legacy = lazy(() => import("./legacy"));
type Person = {
  completed: number;
  response: number | null;
  id: string;
  name: string;
  provider: Profile;
  available: string;
};
type State = {
  library: Post[];
  draftCards: Post[];
  visits: Visit[];
  steps: Step[];
  drafts: string[];
  assets: { id: string; owner: string; bucket: string; post: string | null }[];
  preferences?: { chime: boolean; buzz: boolean };
  changed: { title: string; id: string; version: number }[];
  candidates: Candidate[];
  searches: { post: string; point?: Point; watch: boolean }[];
  session?: {
    settings: Preferences;
    starts: string;
    ends: string;
    state: string;
  };
  pushKey?: string;
  managed: boolean;
  google: boolean;
  facebook: boolean;
  phone: boolean;
  local: boolean;
  privateStage: boolean;
  now: number;
  me:
    | (Person & {
        onboarding: DraftData;
        marketplace_role: Side;
        email: string | null;
        phone: string | null;
        verified: boolean;
        role: string;
        client: {
          name: string;
          area: string;
          type: string;
          preferences: string;
        };
      })
    | null;
  people: Person[];
  posts: Post[];
  orders: (Order & { buyername: string; providername: string })[];
  offers: Offer[];
  reviews: { body: string; rating: number; subject: string }[];
  saved: string[];
  favorites: string[];
  reviewed: string[];
  blocks: string[];
  notices: {
    id: string;
    path: string;
    body: string;
    seen: boolean;
    created: string;
  }[];
  sessions: { device: string; expires: string; current: boolean }[];
  reports: Report[];
};
type Report = { id: string; subject: string; body: string; decision: string };
type Data = Record<string, unknown>;
type Fields = Record<string, string>;
const cache = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchInterval: () =>
        document.documentElement.dataset.low ? 90000 : 20000,
    },
  },
});
export async function api(path: string, body?: Data) {
  const res = await tabFetch(
    path,
    body
      ? {
          method: "POST",
          body: JSON.stringify(body),
          headers: {
            "Content-Type": "application/json",
            "X-Basqo": "1",
            "Idempotency-Key": crypto.randomUUID(),
          },
        }
      : {},
  );
  if (!res.ok)
    throw Error(
      (await res.json().catch(() => ({}))).error ||
        "Unable to connect. Try again.",
    );
  return res.json();
}
const C = createContext<{
  s: State;
  act: (p: string, d?: Data, to?: string) => Promise<boolean>;
  error: string;
  busy: boolean;
}>(null!);
export const useApp = () => useContext(C);
function A({
  to,
  children,
  tone = "",
}: {
  to: string;
  children: ReactNode;
  tone?: string;
}) {
  return (
    <Link className={"btn " + tone} to={to}>
      {children}
    </Link>
  );
}
export function Action({
  path,
  data,
  to,
  ask,
  children,
  tone = "outline",
}: {
  path: string;
  data?: Data;
  to?: string;
  ask?: string;
  children: ReactNode;
  tone?: string;
}) {
  const { act, busy } = useApp();
  return (
    <button
      type="button"
      disabled={busy}
      className={"btn " + tone}
      onClick={() => {
        if (!ask || confirm(ask)) void act(path, data, to);
      }}
    >
      {children}
    </button>
  );
}
export function Field({
  name,
  label,
  type = "text",
  val,
  options,
  hint,
  optional,
  min,
  max,
}: {
  name: string;
  label: string;
  type?: string;
  val?: string | number;
  options?: string[];
  hint?: string;
  optional?: boolean;
  min?: number;
  max?: number;
}) {
  const attrs = {
    name,
    defaultValue: val,
    required: !optional,
    placeholder: hint,
  };
  return (
    <label>
      {label}
      {options ? (
        <select {...attrs}>
          {options.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      ) : type === "area" ? (
        <textarea {...attrs} maxLength={6000} />
      ) : (
        <input
          {...attrs}
          min={min ?? (type === "number" ? 0.01 : undefined)}
          max={max}
          step={type === "number" ? (min === undefined ? 0.01 : 1) : undefined}
          type={type}
          minLength={type === "password" ? 10 : undefined}
          maxLength={type === "password" ? 128 : 160}
        />
      )}
    </label>
  );
}
export function Form({
  children,
  label,
  submit,
  ask,
}: {
  children: ReactNode;
  label: string;
  submit: (v: Fields) => unknown;
  ask?: string;
}) {
  const { busy } = useApp();
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ask || confirm(ask))
          submit(Object.fromEntries(new FormData(e.currentTarget)) as Fields);
      }}
    >
      {children}
      <button disabled={busy} className="btn">
        {label}
        <ArrowRight />
      </button>
    </form>
  );
}
export function Page({
  title,
  sub,
  children,
  wide = false,
}: {
  title: string;
  sub?: string;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    document.title = title + " · Basqo";
  }, [title]);
  return (
    <section className={wide ? "page" : "page narrow"}>
      <h1>{title}</h1>
      {sub && <p>{sub}</p>}
      {children}
    </section>
  );
}
function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
export function Logo() {
  return (
    <Link className="logo" to="/">
      <svg viewBox="0 0 40 42" width="34" height="36" aria-hidden>
        <path
          d="M6 4v20a14 14 0 1 0 14-14"
          stroke="currentColor"
          strokeWidth="8"
          strokeLinecap="round"
          fill="none"
        />
        <path d="m14 27 6-9 6 5-6 9z" fill="currentColor" />
      </svg>
      basqo
    </Link>
  );
}
const ways = [
  ["Book a service", "Pick a package and request a date.", "/services", Store],
  [
    "Compare proposals",
    "Post a brief and choose a provider.",
    "/jobs/new/standard",
    FileText,
  ],
  [
    "Quick Jobs",
    "Get time-limited offers from available people.",
    "/quick-jobs",
    Zap,
  ],
] as const;
function Ways() {
  return (
    <div className="stack">
      {ways.map(([title, desc, to, I]) => (
        <Link className="card row" key={title} to={to}>
          <span className="bubble">
            <I />
          </span>
          <div className="grow">
            <h3>{title}</h3>
            <small>{desc}</small>
          </div>
          <ChevronRight />
        </Link>
      ))}
    </div>
  );
}
function Welcome() {
  const { s } = useApp();
  useEffect(() => {
    document.title = "Basqo · Find help. Find work.";
    if (
      matchMedia("(prefers-reduced-motion: reduce)").matches ||
      navigator.hardwareConcurrency < 4 ||
      (navigator as Navigator & { connection?: { saveData: boolean } })
        .connection?.saveData
    )
      return;
    const shift = () =>
      document.documentElement.style.setProperty(
        "--shift",
        Math.min(scrollY * 0.04, 12) + "px",
      );
    shift();
    window.addEventListener("scroll", shift, { passive: true });
    return () => window.removeEventListener("scroll", shift);
  }, []);
  const recent = s.posts.filter(
    (p) => p.kind === "service" && p.status === "open",
  );
  return (
    <>
      <section className="hero">
        <div className="pitch">
          <span className="over">Services across Zimbabwe</span>
          <h1>
            Find help.
            <br />
            <em>Find work.</em>
          </h1>
          <p>
            Book local talent or work remotely, from a quick repair to your next
            brand launch.
          </p>
          <form className="search" action="/services">
            <Search />
            <input
              name="q"
              aria-label="Search services by skill or town"
              placeholder="What do you need done?"
            />
            <button className="btn">
              Search <ArrowRight />
            </button>
          </form>
          <div className="actions">
            <A to="/quick-jobs">
              <Zap /> Quick Jobs
            </A>
            <A to="/jobs/new" tone="dark">
              <Plus /> Post a job
            </A>
            <A to="/jobs" tone="outline">
              <BriefcaseBusiness /> Find work
            </A>
          </div>
        </div>
        <div className="photo">
          <picture>
            <source media="(max-width:480px)" srcSet="/mobile.webp" />
            <img
              src="/studio.webp"
              alt="Photographer in a yellow jacket with her camera"
              fetchPriority="high"
            />
          </picture>
          <span className="spark">
            <Sparkles />
          </span>
          <Link className="tag row" to="/services?category=Photography">
            <Icon name="Photography" />
            <div>
              <strong>Photography</strong>
              <small>On site · Harare</small>
            </div>
          </Link>
        </div>
      </section>
      {!s.me && <Choices home />}
      <div className="between">
        <h2>Explore services</h2>
        <Link className="more" to="/categories">
          <ArrowUpRight /> All categories
        </Link>
      </div>
      <Categories />
      {recent.length > 0 && (
        <>
          <h2>Recent services</h2>
          <Cards posts={recent.slice(0, 4)} />
        </>
      )}
      <h2>Three ways to hire</h2>
      <Ways />
    </>
  );
}
function Cards({ posts }: { posts: Post[] }) {
  const {
    s: { me, candidates },
  } = useApp();
  return posts.length ? (
    <div className="grid">
      {posts.map((p) => {
        const t = p.terms,
          m =
            me?.provider &&
            p.kind !== "service" &&
            (p.kind === "quick"
              ? candidates.find((x) => x.provider === me.id && x.post === p.id)
              : match(t, me.provider, +new Date(me.available) > Date.now()));
        return (
          <div className="managedCard" key={p.id}>
            <Link
              className="card stack"
              to={(p.kind === "service" ? "/services/" : "/jobs/") + p.id}
            >
              <div className="between">
                <Icon name={t.category} />
                <span className="pill">
                  {p.kind} · {p.status}
                </span>
              </div>
              <h3>{t.title}</h3>
              <small>
                {p.name} · {t.mode} · {t.area}
              </small>
              <p className="clip">{t.scope}</p>
              {p.kind === "quick" && (
                <small>
                  {startText(t, date)} · {workText(t)}
                </small>
              )}
              {!!t.skills && (
                <div className="skillTags">
                  {skillList(t.skills)
                    .slice(0, 3)
                    .map((skill) => (
                      <span key={skill} className="skillChip active">
                        {skill}
                      </span>
                    ))}
                </div>
              )}
              {m && (
                <small>
                  {m.score}% match · {m.reasons.join(" · ")}
                </small>
              )}
              <div className="between">
                <strong>{budget(t)}</strong>
                <ArrowUpRight />
              </div>
            </Link>
            <OwnerMenu p={p} />
          </div>
        );
      })}
    </div>
  ) : (
    <Empty>No listings here yet.</Empty>
  );
}
function Browse({ jobs = false }: { jobs?: boolean }) {
  const { s } = useApp(),
    q = new URLSearchParams(location.search),
    get = (k: string) => q.get(k) || "",
    profile = s.me?.provider;
  const filterCategory = categories.includes(get("category"))
    ? get("category")
    : categoryFor(get("q"));
  const offer = listingPath(true, filterCategory, get("q"));
  const hire = listingPath(false, filterCategory, get("q"));
  const posts = s.posts.filter((p) => {
    const t = p.terms;
    return (
      p.status === "open" &&
      !p.target &&
      (jobs ? p.kind !== "service" : p.kind === "service") &&
      (!p.expires || Date.parse(p.expires) > Date.now()) &&
      containsSkill(
        get("q"),
        t.title,
        t.category,
        t.skills,
        t.area,
        t.scope,
        p.name,
        ...(t.packages || []).map((pkg) => pkg.title),
      ) &&
      t.area.toLowerCase().includes(get("area").toLowerCase()) &&
      (!get("category") ||
        get("category") === "All categories" ||
        t.category === get("category")) &&
      (!get("max") || t.cents <= Number(get("max")) * 100) &&
      (!get("remote") || t.mode === "Remote") &&
      (!get("now") ||
        (jobs
          ? p.kind === "quick"
          : Date.parse(
              s.people.find((a) => a.id === p.owner)?.available || "",
            ) > Date.now()))
    );
  });
  if (jobs && profile && !get("recent"))
    posts.sort(
      (a, b) => match(b.terms, profile).score - match(a.terms, profile).score,
    );
  return (
    <Page
      wide
      title={jobs ? "Find work" : "Find services"}
      sub={
        jobs
          ? "Explore open jobs across Zimbabwe and remote opportunities."
          : "Compare scope, timing and prices before you book."
      }
    >
      <div className="actions">
        <Link to="/categories">
          All categories <ArrowUpRight />
        </Link>
        {jobs || s.me?.marketplace_role === "provider" ? (
          <>
            <A to="/work">Provider dashboard</A>
            <A to={offer} tone="outline">
              List a service
            </A>
          </>
        ) : (
          <>
            <A to={get("q") || filterCategory ? hire : "/jobs/new"}>
              <Plus /> Post a job
            </A>
            <A
              tone="outline"
              to={"/people?q=" + encodeURIComponent(get("q") || filterCategory)}
            >
              Browse providers
            </A>
            {!s.me && (
              <A tone="outline" to={offer}>
                List a service
              </A>
            )}
          </>
        )}
      </div>
      <div className="split">
        <form className="card stack">
          <Field name="q" val={get("q")} label="Keyword or skill" optional />
          <Field
            name="area"
            val={get("area")}
            label="Town or area"
            hint="e.g. Mutare"
            optional
          />
          <Field
            name="category"
            label="Category"
            val={get("category")}
            options={["All categories", ...categories]}
          />
          <Field
            name="max"
            label="Maximum USD"
            val={get("max")}
            type="number"
            optional
          />
          {["remote", "now", ...(jobs ? ["recent"] : [])].map((k) => (
            <label className="row" key={k}>
              <input type="checkbox" name={k} defaultChecked={!!get(k)} />
              {k === "remote"
                ? "Remote only"
                : k === "now"
                  ? jobs
                    ? "Quick jobs"
                    : "Available now"
                  : "Newest first"}
            </label>
          ))}
          <button className="btn">Apply filters</button>
          <Link to={location.pathname}>Clear filters</Link>
        </form>
        <div>
          {posts.length ? (
            <Cards posts={posts} />
          ) : (
            <Empty>
              <h3>
                {q.size
                  ? "No matches for these filters"
                  : jobs
                    ? "No open jobs yet"
                    : "No services published yet"}
              </h3>
              <p>
                {q.size
                  ? "Try another area or category."
                  : jobs
                    ? "New jobs will appear here as clients post them. You can also list your own service."
                    : "Post a job to tell professionals what you need, where and when."}
              </p>
              <A
                to={
                  jobs || s.me?.marketplace_role === "provider"
                    ? offer
                    : get("q") || filterCategory
                      ? hire
                      : "/jobs/new"
                }
              >
                {jobs || s.me?.marketplace_role === "provider"
                  ? "List a service"
                  : "Post a job"}
              </A>
            </Empty>
          )}
        </div>
      </div>
    </Page>
  );
}
export const iso = (s: string) =>
  s ? new Date(s + ":00+02:00").toISOString() : "";
export const localDate = (s?: string) =>
  s ? new Date(Date.parse(s) + 7200000).toISOString().slice(0, 16) : "";
function Editor({ kind, post }: { kind: string; post?: Post }) {
  const { act, s } = useApp(),
    t = post?.terms,
    service = kind === "service",
    quick = kind === "quick";
  const preset = new URLSearchParams(location.search);
  const requested = preset.get("category") || "";
  const [category, setCategory] = useState(
    t?.category ||
      (categories.includes(requested)
        ? requested
        : (service && s.me?.provider?.category) || "Other"),
  );
  const [review, set] = useState<Fields>(),
    [count, setCount] = useState(t?.packages?.length || 0);
  const save = (v: Fields, draft: boolean) =>
    act(
      service ? "services" : "jobs",
      {
        ...v,
        id: post?.id,
        version: post?.version,
        kind,
        draft,
        start: iso(v.start),
        expires: iso(v.expires),
        packages: Array.from({ length: count }, (_, i) => ({
          title: v["title" + i],
          scope: v["scope" + i],
          cents: v["cents" + i],
        })),
      },
      (service ? "/services/" : "/jobs/") + ":id",
    );
  return (
    <Page
      title={
        review
          ? "Review your listing"
          : service
            ? "List a service"
            : quick
              ? "Find help today"
              : "Post a standard job"
      }
      sub="Use general areas only. Keep phone numbers, addresses and private details out of listings."
    >
      <div hidden={!!review}>
        <form
          className="card stack"
          onSubmit={(e) => {
            e.preventDefault();
            const v = Object.fromEntries(
              new FormData(e.currentTarget),
            ) as Fields;
            if ((e.nativeEvent as SubmitEvent).submitter?.id === "draft")
              void save(v, true);
            else {
              set(v);
              window.scrollTo(0, 0);
            }
          }}
        >
          <Field
            name="title"
            label="Title"
            val={
              t?.title ??
              (service ? (preset.get("skill") || "").slice(0, 100) : "")
            }
            hint="e.g. Café menu photography"
          />
          <label>
            Category
            <select
              name="category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {(!categories.includes(category)
                ? [category, ...categories]
                : categories
              ).map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <SkillPicker
            initial={
              t?.skills ?? skillText((preset.get("skill") || "").slice(0, 100))
            }
            required={quick && category === "Other"}
            category={category}
            preferred={service ? s.me?.provider?.skills : undefined}
          />
          <Field
            name="scope"
            label="Scope and deliverables"
            type="area"
            val={t?.scope}
          />
          <button
            type="button"
            className="more"
            onClick={(e) => {
              const field = e.currentTarget.form!.elements.namedItem(
                "scope",
              ) as HTMLTextAreaElement;
              field.value += "\nGoal: \nDeliverables: \nWhat’s included: ";
              field.focus();
            }}
          >
            <Sparkles /> Add writing prompts
          </button>
          <div className="grid">
            <Field
              name="mode"
              label="Location"
              options={["On-site", "Remote"]}
              val={t?.mode}
            />
            <Field
              name="area"
              label="Area or Remote"
              val={t?.area || s.me?.client?.area}
            />
          </div>
          {!service && (
            <>
              <Field
                name="start"
                label={"Start · CAT" + (quick ? "" : " (optional)")}
                type="datetime-local"
                optional={!quick}
                val={localDate(t?.start)}
              />
              <Field
                name="duration"
                label="Duration in minutes"
                type="number"
                min={5}
                max={5256000}
                val={t?.duration || 60}
              />
              <Field
                name="flexibility"
                optional
                label="Timing flexibility (optional)"
                val={t?.flexibility}
              />
            </>
          )}
          <Field
            name="delivery"
            label="Delivery deadline or turnaround"
            val={t?.delivery}
          />
          <Field
            name="cents"
            type="number"
            label={
              service
                ? "Base package price · USD"
                : quick
                  ? "Offer · USD"
                  : "Budget · USD"
            }
            val={t && t.cents / 100}
          />
          <Field
            name="revisions"
            type="number"
            min={0}
            max={20}
            label="Included revisions"
            val={t?.revisions ?? 1}
          />
          <Field
            name="exclusions"
            label="Exclusions (optional)"
            optional
            val={t?.exclusions}
          />
          {!service && (
            <label className="qday">
              <input
                type="checkbox"
                name="allowSharing"
                value="yes"
                defaultChecked={t?.allowSharing}
              />
              Allow sharing this public job on WhatsApp
            </label>
          )}
          {service && (
            <>
              {Array.from({ length: count }, (_, i) => (
                <fieldset className="stack" key={i}>
                  <legend>Package {i + 2}</legend>
                  <Field
                    name={"title" + i}
                    label="Package title"
                    val={t?.packages?.[i]?.title}
                  />
                  <Field
                    name={"scope" + i}
                    label="Scope"
                    type="area"
                    val={t?.packages?.[i]?.scope}
                  />
                  <Field
                    name={"cents" + i}
                    label="Price · USD"
                    type="number"
                    val={t?.packages?.[i] && t.packages[i].cents / 100}
                  />
                </fieldset>
              ))}
              <div className="actions">
                {count < 2 && (
                  <button type="button" onClick={() => setCount(count + 1)}>
                    + Add package
                  </button>
                )}
                {count > 0 && (
                  <button type="button" onClick={() => setCount(count - 1)}>
                    Remove last package
                  </button>
                )}
              </div>
            </>
          )}
          <div className="actions">
            <button className="btn">
              Preview <ArrowRight />
            </button>
            <button id="draft" className="btn outline">
              Save draft
            </button>
          </div>
        </form>
      </div>
      {review && (
        <div className="card stack">
          {Object.entries(review)
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k}>
                <small>{k.replace("cents", "Price in USD")}</small>
                <strong>{v}</strong>
              </div>
            ))}
          <Fees />
          <button className="btn" onClick={() => void save(review, false)}>
            Confirm and publish
          </button>
          <button onClick={() => set(undefined)}>Edit</button>
        </div>
      )}
    </Page>
  );
}
function Fees() {
  return (
    <small>
      Basqo fee USD 0.00 · Settle directly with each other. Basqo holds no
      funds.
    </small>
  );
}
export function Summary({ t }: { t: Terms }) {
  return (
    <div className="stack">
      <div className="between">
        <span className="pill">{t.category}</span>
        <h3>{budget(t)}</h3>
      </div>
      <p>{t.scope}</p>
      {t.proposal && t.proposal !== t.scope && (
        <p>
          <b>Agreed proposal</b>
          <br />
          {t.proposal}
        </p>
      )}
      <small>
        <MapPin /> {t.mode} · {t.area}
      </small>
      {t.start && (
        <small>
          <Clock /> {startText(t, date)} · {workText(t)}
        </small>
      )}
      {t.pricing && (
        <small>
          {t.pricing}
          {t.proposal ? " · Agreed total" : ""}
        </small>
      )}
      {t.deliveryDeadline && <small>Due · {date(t.deliveryDeadline)}</small>}
      {conditions(t).map((v, i) => (
        <small key={i}>{v}</small>
      ))}
      {t.items?.map((item, i) => (
        <div className="between" key={i}>
          <span>{item.label}</span>
          <b>{money(item.cents)}</b>
        </div>
      ))}
      {t.milestones?.map((m, i) => (
        <small key={i}>
          {m.title} · {date(m.due)} · {m.description} · {m.deliverables}{" "}
          {m.value ? money(m.value) : ""}
        </small>
      ))}
      {t.proposal && t.instructions && <p>{t.instructions}</p>}
      {t.flexibility && <p>{t.flexibility}</p>}
      <strong>Delivery · {t.delivery}</strong>
      <small>
        {t.revisions} revisions {t.eta && " · ETA " + t.eta}
      </small>
      {t.skills && <small>Skills · {t.skills}</small>}
      {t.exclusions && <small>Excluded · {t.exclusions}</small>}
      <Extras d={t.details} />
      <Fees />
    </div>
  );
}
function PDF({ id }: { id: string }) {
  return (
    <TabDownload path={"exports/" + id} filename={"Basqo-" + id + ".pdf"}>
      <Download /> Download PDF
    </TabDownload>
  );
}
function Reviews({ uid }: { uid: string }) {
  const list = useApp().s.reviews.filter((x) => x.subject === uid);
  return (
    <>
      <h3>Completed work reviews</h3>
      {list.length ? (
        list.map((r, i) => (
          <p key={i}>
            {r.rating}/5 · {r.body}
          </p>
        ))
      ) : (
        <small>No reviews yet</small>
      )}
    </>
  );
}
export function ReportForm({ subject }: { subject: string }) {
  const { act } = useApp();
  return (
    <details>
      <summary>Report or request support</summary>
      <Form
        label="Send to support"
        submit={(v) => act("report", { subject, ...v }, "/account")}
      >
        <Field name="body" type="area" label="Describe the issue" />
      </Form>
    </details>
  );
}
export function Timer({ expires }: { expires: string }) {
  const { s } = useApp();
  const [left, set] = useState(0);
  useEffect(() => {
    const start = performance.now(),
      tick = () =>
        set(
          Math.ceil(
            (Date.parse(expires) - s.now - performance.now() + start) / 1000,
          ),
        );
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [expires, s.now]);
  return (
    <div className="pill pulse">
      {left > 0
        ? left >= 3600
          ? durationText(Math.ceil(left / 60)) + " left"
          : Math.floor(left / 60) + "m " + (left % 60) + "s left"
        : "Response time ended"}
    </div>
  );
}
function Listing({ p }: { p: Post }) {
  const { s, act } = useApp(),
    { me } = s,
    t = p.terms,
    own = me?.id === p.owner,
    service = p.kind === "service",
    quick = p.kind === "quick",
    request = p.kind === "request",
    open = p.status === "open" && (!p.expires || Date.parse(p.expires) > s.now),
    order = s.orders.find((x) => x.post === p.id),
    offers = s.offers.filter((o) => o.post === p.id),
    mine = offers.find((o) => o.provider === me?.id && o.status === "pending");
  const [index, choose] = useState(0),
    [quote, setQuote] = useState(false);
  const data = { post: p.id, version: p.version },
    pkg = [t, ...(t.packages || [])][index] || t;
  const manage = (status: string, label: string) => (
    <Action
      path="status"
      data={{ id: p.id, version: p.version, status }}
      ask={
        status === "open"
          ? "Publish these terms?"
          : "This voids pending proposals. Continue?"
      }
    >
      {label}
    </Action>
  );
  return (
    <Page wide title={t.title} sub={p.name + " · " + p.kind + " · " + p.status}>
      <div className="split even">
        <div className="card stack">
          {own && (
            <div className="between">
              <strong>
                {statusOf(p, s) === "Drafts" ? "Draft" : statusOf(p, s)}
              </strong>
              <OwnerMenu p={p} />
            </div>
          )}
          <Summary t={t} />
          {p.status === "open" &&
            !p.target &&
            (service || (t.allowSharing && p.kind === "standard")) && (
              <a
                href={
                  "https://wa.me/?text=" +
                  encodeURIComponent(
                    translate(
                      "en",
                      service
                        ? "Explore this service on Basqo"
                        : "View this public job on Basqo",
                    ) +
                      " " +
                      location.origin +
                      (service ? "/services/" : "/jobs/") +
                      p.id,
                  )
                }
                rel="noopener noreferrer"
                target="_blank"
              >
                Share on WhatsApp
              </a>
            )}
          {quick && <Timer expires={p.expires} />}
          {service && (
            <>
              <Gallery
                owner={p.owner}
                post={p.id}
                edit={own && !s.privateStage}
              />
              <Link to={"/people/" + p.owner}>View provider profile</Link>
              <Reviews uid={p.owner} />
            </>
          )}
          {me && (
            <div className="actions">
              {(own || p.target) && <PDF id={p.id} />}
              {!own && (
                <Action path="saved" data={{ id: p.id }}>
                  <Bookmark />
                  {s.saved.includes(p.id) ? "Unsave" : "Save"}
                </Action>
              )}
            </div>
          )}
          {me && !own && <ReportForm subject={p.id} />}
        </div>
        <div className="stack">
          {order ? (
            <A to={"/orders/" + order.id}>
              Open workspace <ArrowRight />
            </A>
          ) : own ? (
            <div className="card stack">
              <h3>Manage {service ? "service" : "job"}</h3>
              {!p.target && !["closed", "filled"].includes(p.status) && (
                <>
                  <A to={location.pathname + "/edit"} tone="outline">
                    Edit terms
                  </A>
                  {open
                    ? manage("paused", "Pause")
                    : p.status !== "expired" && manage("open", "Publish")}
                  {quick && manage("convert", "Convert to standard")}
                </>
              )}

              {p.status === "closed" && !p.target && (
                <A to={location.pathname + "/repost"}>Repost</A>
              )}
              {open && p.kind === "standard" && (
                <Link to={"/people?job=" + p.id}>Invite providers</Link>
              )}
              {!service && <h3>{p.responses} pending proposals</h3>}
              {open && !service && !p.responses && (
                <small>
                  Waiting for responses. You can edit the brief or try another
                  delivery time.
                </small>
              )}
            </div>
          ) : !open ? (
            <Empty>This listing is {p.status}.</Empty>
          ) : !me ? (
            <Gate role={service ? "client" : "provider"} />
          ) : me.marketplace_role !==
            (service ? "client" : "provider") ? null : !me.verified ? (
            <Gate role={service ? "client" : "provider"} />
          ) : service ? (
            !me.client ? (
              <Gate role="client" />
            ) : (
              <div className="card stack">
                <h3>Choose a package</h3>
                {[t, ...(t.packages || [])].map((v, i) => (
                  <button
                    key={i}
                    className={"option " + (i === index ? "selected" : "")}
                    onClick={() => choose(i)}
                  >
                    {v.title} · {money(v.cents)}
                    <small>{v.scope}</small>
                  </button>
                ))}
                <label className="row">
                  <input
                    type="checkbox"
                    checked={quote}
                    onChange={() => setQuote(!quote)}
                  />{" "}
                  Ask for a custom quote instead
                </label>
                <Form
                  label={
                    quote ? "Send inquiry" : "Request for " + money(pkg.cents)
                  }
                  ask={
                    quote
                      ? undefined
                      : "Send booking request? The provider must confirm."
                  }
                  submit={(v) =>
                    act(
                      "requests",
                      {
                        ...v,
                        start: iso(v.start),
                        quote,
                        index,
                        id: p.id,
                        version: p.version,
                      },
                      "/jobs/:id",
                    )
                  }
                >
                  <Field
                    name="start"
                    type="datetime-local"
                    label="Preferred start · CAT"
                  />
                  <Field name="body" type="area" label="Project details" />
                </Form>
              </div>
            )
          ) : !me.provider ? (
            <Gate role="provider" />
          ) : request ? (
            <div className="card stack">
              <Action
                tone=""
                path="offers"
                data={data}
                to="/orders/:id"
                ask="Confirm this package and start an agreement?"
              >
                Confirm package
              </Action>
            </div>
          ) : (
            <div className="card stack">
              <h3>
                {mine
                  ? "Update proposal"
                  : quick
                    ? "Respond now"
                    : "Send a proposal"}
              </h3>
              {quick && <Link to="/work">Manage availability</Link>}
              <Form
                label={mine ? "Replace proposal" : "Send offer"}
                submit={(v) => act("offers", { ...data, ...v }, "/work")}
              >
                <Field
                  name="cents"
                  label="Your price · USD"
                  type="number"
                  val={(mine?.cents || t.cents) / 100}
                />
                <Field
                  name="delivery"
                  label="Delivery date or turnaround"
                  val={mine?.delivery || t.delivery}
                />
                {quick && <Field name="eta" label="Arrival time" />}
                <Field
                  name="scope"
                  type="area"
                  label="Scope and note"
                  val={mine?.scope}
                />
                <Fees />
                <small>
                  {quick ? "Valid until job deadline" : "Valid for 7 days"}
                </small>
              </Form>
              {!mine && (
                <Action path="pass" data={data} to="/jobs">
                  Pass
                </Action>
              )}
            </div>
          )}
          {offers.map((o) => (
            <div className="card stack arrival" key={o.id}>
              <Link to={"/people/" + o.provider}>{o.name}</Link>
              <strong>
                {o.status} {o.cents ? money(o.cents) : ""}
              </strong>
              <p>{o.scope}</p>
              <small>
                {o.delivery} {o.eta}
              </small>
              {o.expires && <small>Valid until {date(o.expires)}</small>}
              {o.cents && <PDF id={o.id} />}
              {open &&
                o.status === "pending" &&
                (own ? (
                  <>
                    <Reviews uid={o.provider} />
                    <Action
                      path="accept"
                      tone=""
                      ask={
                        "Hire " +
                        o.name +
                        " for " +
                        money(o.cents) +
                        "? Other offers will close."
                      }
                      data={{ ...data, id: o.id }}
                      to="/orders/:id"
                    >
                      Confirm hire
                    </Action>
                    <Action path="decline" data={{ ...data, id: o.id }}>
                      Decline
                    </Action>
                  </>
                ) : (
                  <Action path="withdraw" data={{ ...data, id: o.id }}>
                    Withdraw
                  </Action>
                ))}
            </div>
          ))}
        </div>
      </div>
      {p.target && !order && <Chat post={p.id} />}
    </Page>
  );
}
function Attachment({
  set,
  required = false,
}: {
  set: (v: string) => void;
  required?: boolean;
}) {
  const { s } = useApp();
  return s.local || s.managed ? (
    <label>
      {required ? "Image" : "Optional image"} · up to 2 MB
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => {
          const file = e.target.files?.[0];
          set("");
          if (!file) return;
          if (file.size > 2000000) {
            e.target.value = "";
            alert("Use an image under 2 MB.");
            return;
          }
          const r = new FileReader();
          r.onload = () => set(String(r.result).split(",")[1]);
          r.readAsDataURL(file);
        }}
      />
    </label>
  ) : null;
}
function Chat({ post }: { post: string }) {
  const { act, s } = useApp(),
    [image, set] = useState(""),
    [key, update] = useState(0);
  const { data, error } = useQuery<
    {
      id: string;
      name: string;
      body: string;
      created: string;
      kind: string;
      file: string;
      sender: string;
    }[]
  >({
    queryKey: ["messages", post],
    queryFn: () => api("messages/" + post),
    refetchInterval: 6000,
  });
  return (
    <div className="card stack">
      <h3>
        <MessageCircle /> Private conversation
      </h3>
      {error && <small>Unable to load messages.</small>}
      {data?.map((m) => (
        <div
          className={"message " + (m.sender === s.me?.id ? "mine" : "")}
          key={m.id}
        >
          <strong>
            {m.name} · {m.kind}
          </strong>
          <p>{m.body}</p>
          {m.file && (
            <TabDownload
              path={"files/" + m.file}
              filename={"Basqo-" + m.file + ".webp"}
            >
              Download image
            </TabDownload>
          )}
          <small>{date(m.created)}</small>
        </div>
      ))}
      <Form
        key={key}
        label="Send message"
        submit={async (v) => {
          if (await act("messages", { post, ...v, image })) {
            update(key + 1);
            set("");
          }
        }}
      >
        <Field name="body" label="Message" type="area" />
        <Attachment set={set} />
      </Form>
    </div>
  );
}
function Workspace({ o }: { o: State["orders"][number] }) {
  const { act, s } = useApp(),
    buyer = o.buyer === s.me?.id,
    id = o.id,
    [image, set] = useState(""),
    closed = ["cancelled", "completed", "disputed"].includes(o.status);
  function action(k: string, label: string, path = "orders") {
    return (
      <Action path={path} data={{ id, action: k }} ask={label + "?"} tone="">
        {label}
      </Action>
    );
  }
  function note(k: string, label: string) {
    return (
      <details key={k}>
        <summary>{label}</summary>
        <Form
          label={label}
          submit={(v) => act("orders", { id, action: k, ...v, image })}
        >
          <Field name="body" type="area" label="Details" />
          {(k === "deliver" || k === "dispute") && <Attachment set={set} />}
        </Form>
      </details>
    );
  }
  return (
    <Page
      wide
      title={o.terms.title}
      sub={o.buyername + " and " + o.providername + " · " + date(o.created)}
    >
      {o.terms.details && (
        <div className="actions">
          {o.status === "agreed" && (
            <span className="pill qcheck">
              <Check /> Hire confirmed
            </span>
          )}
          <Link to={"/jobs/" + o.post}>Negotiation history</Link>
          {buyer && o.status === "cancelled" && (
            <Link to={"/jobs/" + o.post + "/repost"}>Search again</Link>
          )}
        </div>
      )}
      <div className="split even">
        <div className="stack">
          <section className="card stack">
            <span className="pill">{o.status}</span>
            <Summary t={o.terms} />
            <Progress o={o} />
            {buyer && o.status === "completed" && o.terms.details && (
              <Link to={"/jobs/" + o.post + "/repost?rehire=" + o.provider}>
                Rehire this provider
              </Link>
            )}
            <PDF id={id} />
            {!buyer && o.status === "agreed" && action("start", "Start work")}
            {!buyer &&
              ["active", "revision requested"].includes(o.status) &&
              note("deliver", "Submit delivery")}
            {buyer && ["delivered", "redelivered"].includes(o.status) && (
              <>
                {action("approve", "Approve completion")}
                {o.revisions < o.terms.revisions &&
                  note("revise", "Request revision")}
              </>
            )}
            {!closed && (
              <>
                {o.cancel_by ? (
                  <>
                    <small>Cancellation requested</small>
                    {o.cancel_by !== s.me?.id &&
                      action("agree cancellation", "Agree to cancel")}
                    {action("keep working", "Keep working")}
                  </>
                ) : (
                  note("cancel", "Request cancellation")
                )}
                {note("dispute", "Open dispute")}
              </>
            )}
            {o.status === "completed" && !s.reviewed.includes(id) && (
              <Form
                label="Publish review"
                submit={(v) => act("reviews", { id, action: "review", ...v })}
              >
                <Field
                  name="rating"
                  label="Stars"
                  options={["5", "4", "3", "2", "1"]}
                />
                <Field name="body" type="area" label="Public review" />
              </Form>
            )}
            <ReportForm subject={id} />
          </section>
          {o.status !== "cancelled" && (
            <section className="card stack">
              <h3>Direct payment</h3>
              <strong>{o.payment} · self-reported</strong>
              <small>
                These reports do not transfer money or verify a payment.
              </small>
              {buyer &&
                o.payment === "unpaid" &&
                action("report", "Report payment sent", "payments")}
              {!buyer &&
                o.payment === "buyer reported" &&
                action("confirm", "Confirm receipt", "payments")}
              {["buyer reported", "both confirmed"].includes(o.payment) &&
                action("challenge", "Dispute payment", "payments")}
            </section>
          )}
        </div>
        <Chat post={o.post} />
      </div>
    </Page>
  );
}
function Gate({ role }: { role?: Side }) {
  const {
    s: { me },
  } = useApp();
  if (me && role && role !== me.marketplace_role)
    return <Navigate replace to={homeFor(me.marketplace_role)} />;
  const action = (mode: string) =>
    role
      ? route(role, mode, location.pathname + location.search)
      : "/" + mode + "?next=" + encodeURIComponent(location.pathname);
  const draft =
    role === "client"
      ? me?.onboarding?.clientDraft
      : me?.onboarding?.providerDraft;
  return (
    <div className="card stack">
      <h3>
        {!me
          ? "Sign in to continue"
          : !me.verified
            ? "Confirm your account"
            : draft
              ? "Resume your profile"
              : role === "client"
                ? "Set up your client portal"
                : "Set up your provider portal"}
      </h3>
      {!me ? (
        <div className="actions">
          <A to={action("login")}>Sign in</A>
          <A to={action("signup")} tone="outline">
            Join free
          </A>
        </div>
      ) : (
        <A to={action(me.verified ? "join" : "verify")}>
          {draft ? "Resume setup" : "Continue"}
        </A>
      )}
    </div>
  );
}
function Orders({
  provider,
  active,
}: {
  provider?: boolean;
  active?: boolean;
}) {
  const { s } = useApp(),
    orders = s.orders.filter(
      (o) =>
        (!active || !["completed", "cancelled"].includes(o.status)) &&
        (provider === undefined || (o.provider === s.me?.id) === provider),
    );
  return (
    <div className="stack">
      {orders.length ? (
        orders.map((o) => (
          <Link className="card between" to={"/orders/" + o.id} key={o.id}>
            <div>
              <strong>{o.terms.title}</strong>
              <small>
                {o.status} · {money(o.terms.cents)}
              </small>
            </div>
            <ChevronRight />
          </Link>
        ))
      ) : (
        <Empty>No agreements yet.</Empty>
      )}
    </div>
  );
}
export function ProviderSkills({ profile }: { profile: Profile }) {
  const { act, busy, s } = useApp();
  const [editing, setEditing] = useState(false);
  const hasDraft = !!s.me?.onboarding?.providerDraft;
  return (
    <section className="card stack">
      <div className="between">
        <h3>Your skills</h3>
        {hasDraft ? (
          <Link to="/join/provider">Resume profile edit</Link>
        ) : (
          <button type="button" onClick={() => setEditing(!editing)}>
            {editing ? "Cancel" : "Add or edit skills"}
          </button>
        )}
      </div>
      {editing && !hasDraft ? (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget);
            if (
              await act("profile/provider/skills", {
                skills: fields.get("skills"),
                previous: profile.skills,
              })
            )
              setEditing(false);
          }}
        >
          <SkillPicker
            required
            initial={profile.skills}
            category={profile.category}
            label="Public skills"
          />
          <small>
            Clients can find these skills on your profile. Existing listings and
            agreements keep their original terms.
          </small>
          <button className="btn" disabled={busy}>
            Save public skills
          </button>
        </form>
      ) : (
        <>
          <small>
            Choose a skill to list it as a service. Set your price and describe
            what you’ll deliver.
          </small>
          <div className="skillTags">
            {skillList(profile.skills).map((skill) => (
              <Link
                className="skillChip active"
                key={skill}
                to={listingPath(
                  true,
                  categoryFor(skill) || profile.category,
                  skill,
                )}
              >
                <Plus />
                {skill}
              </Link>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
function Dashboard({ work }: { work: boolean }) {
  const { s } = useApp(),
    me = s.me!,
    side = work ? "provider" : "client";
  const current = work ? me.provider : me.client;
  const recommendations = work
    ? s.posts
        .filter(
          (p) =>
            p.kind === "standard" &&
            p.status === "open" &&
            p.owner !== me.id &&
            !p.target,
        )
        .sort(
          (a, b) =>
            match(b.terms, me.provider, Date.parse(me.available) > s.now)
              .score -
            match(a.terms, me.provider, Date.parse(me.available) > s.now).score,
        )
        .slice(0, 4)
    : [];
  return (
    <Page
      wide
      title={work ? "Provider portal" : "Client portal"}
      sub={
        "Welcome, " +
        (current.name || me.name) +
        " · " +
        (current.type || "Individual")
      }
    >
      <div className="actions">
        {work ? (
          <>
            <A to="/jobs">Find work</A>
            <A tone="outline" to="/me/services/new">
              List a service
            </A>
          </>
        ) : (
          <>
            <A to="/jobs/new">
              <Plus /> Post a job
            </A>
            <A to="/people" tone="outline">
              <Search /> Find providers
            </A>
          </>
        )}
        <A tone="outline" to={"/join/" + (work ? "provider" : "client")}>
          Edit profile
        </A>
      </div>
      <Link className="shortcut" to={"/" + side + "/quick-jobs"}>
        <Zap />
        <div className="grow">
          <b>Quick Jobs</b>
          <small>
            {work
              ? "Availability and incoming requests"
              : "Find help now and compare offers"}
          </small>
        </div>
        {activity(s) > 0 && <strong>{activity(s)} live</strong>}
        <ChevronRight />
      </Link>
      <div className="portalLinks">
        {work ? (
          <>
            <Link to="/provider/services">My services</Link>
            <Link to="/provider/proposals">Proposals</Link>
            <Link to="/provider/work">My work</Link>
            <Link to="/join/provider">Edit portfolio</Link>
          </>
        ) : (
          <>
            <Link to="/services">Explore services</Link>
            <Link to="/client/jobs">My jobs</Link>
            <Link to="/jobs/new/standard">Post a standard job</Link>
            <Link to="/saved">Saved providers</Link>
          </>
        )}
        <Link to="/inbox">
          <MessageCircle /> Inbox{" "}
          {s.notices.some((x) => !x.seen) &&
            "· " + s.notices.filter((x) => !x.seen).length + " new"}
        </Link>
        <Link to="/orders">
          <BriefcaseBusiness /> Agreements
        </Link>
        <Link to="/documents">
          <FileText /> Documents
        </Link>
        <Link to="/saved">
          <Bookmark /> Saved
        </Link>
      </div>
      {work && (
        <>
          <Availability
            key={s.session?.ends || s.session?.state}
            profile={me.provider}
          />
          {s.candidates.some(
            (x) =>
              x.provider === me.id &&
              [
                "notified",
                "delivered",
                "viewed",
                "considering",
                "offered",
              ].includes(x.state),
          ) && (
            <>
              <h2>Incoming Quick Jobs</h2>
              <Cards
                posts={s.posts.filter(
                  (p) =>
                    p.kind === "quick" &&
                    p.status === "open" &&
                    s.candidates.some(
                      (x) =>
                        x.post === p.id &&
                        x.provider === me.id &&
                        [
                          "notified",
                          "delivered",
                          "viewed",
                          "considering",
                          "offered",
                        ].includes(x.state),
                    ),
                )}
              />
            </>
          )}
        </>
      )}
      {work &&
        s.changed.map((p) => (
          <div className="card stack" key={p.id}>
            <small>Previously declined · Terms changed</small>
            <b>{p.title}</b>
            <Action
              path="quick"
              data={{ post: p.id, version: p.version, action: "optIn" }}
            >
              Allow matching again
            </Action>
          </div>
        ))}
      {work && <ProviderSkills profile={me.provider} />}
      {work && recommendations.length > 0 && (
        <>
          <h2>Recommended jobs</h2>
          <Cards posts={recommendations} />
          <Link to="/jobs?recent=on">
            Browse all jobs <ArrowRight />
          </Link>
        </>
      )}
      {s.notices.length > 0 && (
        <>
          <h2>Recent activity</h2>
          <div className="stack">
            {s.notices.slice(0, 3).map((n) => (
              <Link key={n.id} className="card between" to={n.path}>
                <span>
                  {n.seen ? "" : "● "}
                  {n.body}
                  <small>{date(n.created)}</small>
                </span>
                <ChevronRight />
              </Link>
            ))}
          </div>
        </>
      )}
      <h2>Active agreements</h2>
      <Orders provider={work} active />
      <details className="card">
        <summary>
          {work ? "Earnings records" : "Payment records"} · {s.orders.length}
        </summary>
        <small>
          Reported directly by participants. Basqo does not process payments.
        </small>
        {s.orders.map((o) => (
          <Link className="between" key={o.id} to={"/orders/" + o.id}>
            {o.terms.title} · {money(o.terms.cents)} <small>{o.payment}</small>
          </Link>
        ))}
      </details>
      <details className="card">
        <summary>Completed jobs and reviews</summary>
        {s.orders
          .filter((o) => o.status === "completed")
          .map((o) => (
            <Link key={o.id} className="between" to={"/orders/" + o.id}>
              {o.terms.title}
              <ChevronRight />
            </Link>
          ))}
        <Reviews uid={me.id} />
      </details>
      <Link to="/account">Account settings</Link>
      {work ? (
        <small>
          Provider profile complete ·{" "}
          {me.provider.portfolio
            ? "Portfolio added"
            : "Add portfolio details from Edit portfolio"}
        </small>
      ) : (
        <>
          <h2>Incoming proposals and negotiations</h2>
          <Cards
            posts={s.posts.filter(
              (p) =>
                p.owner === me.id &&
                s.offers.some(
                  (o) =>
                    o.post === p.id &&
                    o.status === "pending" &&
                    Date.parse(o.expires) > s.now,
                ),
            )}
          />
        </>
      )}

      {work && (
        <>
          <h2>Requests and proposals</h2>
          <Cards
            posts={s.posts.filter(
              (p) =>
                p.target === me.id ||
                s.offers.some((o) => o.post === p.id && o.provider === me.id),
            )}
          />
        </>
      )}
      <h2>{work ? "My services" : "My jobs and requests"}</h2>
      <Cards
        posts={s.posts.filter(
          (p) => p.owner === me.id && (p.kind === "service") === work,
        )}
      />
    </Page>
  );
}
function Gallery({
  owner,
  post,
  edit = false,
}: {
  owner: string;
  post?: string;
  edit?: boolean;
}) {
  const { s, act, busy } = useApp();
  const [image, set] = useState(""),
    [reset, clear] = useState(0);
  const options = post
    ? [["service-images", "Service photo"]]
    : [
        ["avatars", "Profile picture"],
        ...(s.me?.[s.me.marketplace_role]?.type === "Firm"
          ? [["company-logos", "Company logo"]]
          : []),
        ...(s.me?.marketplace_role === "provider"
          ? [["portfolios", "Portfolio photo"]]
          : []),
        ["verification-documents", "Private verification image"],
      ];
  const media = s.assets.filter(
    (x) =>
      x.owner === owner &&
      (post
        ? x.post === post && x.bucket === "service-images"
        : !x.post && (edit || x.bucket !== "verification-documents")),
  );
  if (!edit && !media.length) return null;
  return (
    <section className="stack">
      {edit && <h3>{post ? "Service photos" : "Profile photos and files"}</h3>}
      {!!media.length && (
        <div className="mediaGrid">
          {media.map((x) => (
            <figure key={x.id}>
              <TabImage
                expand
                path={"media/" + x.id}
                alt={x.bucket.replaceAll("-", " ")}
              />
              {edit && (
                <figcaption>
                  <small>
                    {x.bucket === "verification-documents"
                      ? "Private"
                      : x.bucket.replaceAll("-", " ")}
                  </small>
                  <Action
                    path="media"
                    ask="Remove this image from your profile or listing?"
                    data={{ retire: x.id, bucket: x.bucket, post }}
                  >
                    Remove
                  </Action>
                </figcaption>
              )}
            </figure>
          ))}
        </div>
      )}
      {edit && (
        <form
          className="stack"
          key={reset}
          onSubmit={async (e) => {
            e.preventDefault();
            const bucket = new FormData(e.currentTarget).get("bucket");
            if (image && (await act("media", { bucket, image, post }))) {
              set("");
              clear((x) => x + 1);
            }
          }}
        >
          <label>
            Upload to
            <select name="bucket">
              {options.map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <small>
            {post
              ? "Visible on your published listing."
              : s.me?.provider
                ? "Profile and portfolio photos are public. Verification images are private."
                : "Only you can view these files."}
          </small>
          <Attachment set={set} required />
          <button className="btn" disabled={!image || busy}>
            Upload image
          </button>
        </form>
      )}
    </section>
  );
}
function Account() {
  const { s, act } = useApp(),
    me = s.me!;
  return (
    <Page
      title={me[me.marketplace_role]?.name || me.name}
      sub={me.email ?? me.phone ?? undefined}
    >
      <AlertSettings />
      <Display />
      {me[me.marketplace_role] && !s.privateStage && (
        <div className="card stack">
          <Gallery owner={me.id} edit />
        </div>
      )}
      {s.managed && me.email && (
        <details className="card">
          <summary>Change password</summary>
          <p>Changing your password signs you out on all devices.</p>
          <Form label="Change password" submit={(v) => act("auth/password", v)}>
            <Field name="current" type="password" label="Current password" />
            <Field name="password" type="password" label="New password" />
          </Form>
        </details>
      )}
      <div className="card stack">
        {!me.verified ? (
          <A to="/verify">Confirm your account</A>
        ) : (
          <>
            <span className="pill">
              {me.marketplace_role === "client"
                ? "Client account"
                : "Provider account"}
            </span>
            <A to={homeFor(me.marketplace_role)}>Dashboard</A>
            <A tone="outline" to={"/join/" + me.marketplace_role}>
              {me[me.marketplace_role] ? "Edit profile" : "Complete profile"}
            </A>
            <A tone="outline" to="/quick-jobs">
              <Zap />
              Quick Jobs
            </A>
          </>
        )}
        <A tone="outline" to="/orders">
          My agreements
        </A>
        <A tone="outline" to="/inbox">
          Inbox
        </A>
        <A tone="outline" to="/saved">
          Saved listings
        </A>
        <A tone="outline" to="/documents">
          Documents
        </A>
        {me.role && <A to="/staff">Staff workspace</A>}
        <details>
          <summary>Devices and privacy</summary>
          {s.sessions.map((v, i) => (
            <p key={i}>
              {v.current ? "This tab · " : ""}
              {v.device} · expires {date(v.expires)}
            </p>
          ))}
          <div className="stack">
            <Action
              path="auth/logout"
              data={{ all: true }}
              ask="Sign this account out of every tab and device?"
              to="/"
            >
              Sign out everywhere
            </Action>
            <TabDownload path="state" filename="Basqo-account.json">
              Download dashboard data
            </TabDownload>
            <Action
              path="close"
              ask="Deactivate this account and hide its listings? Support is required to restore access."
              to="/"
            >
              Deactivate account
            </Action>
          </div>
        </details>
        <Action path="auth/logout" to="/">
          Sign out
        </Action>
        <ReportForm subject="Account support or deletion request" />
        {s.reports.map((x) => (
          <div key={x.id}>
            <p>{x.body}</p>
            <strong>{x.decision || "Awaiting review"}</strong>
            {x.decision && <ReportForm subject={"Appeal " + x.id} />}
          </div>
        ))}
      </div>
    </Page>
  );
}
function Staff() {
  const { act } = useApp(),
    { data, error } = useQuery<{
      metrics: Fields;
      reports: Report[];
      audit: { action: string; reason: string }[];
    }>({ queryKey: ["staff"], queryFn: () => api("staff") });
  return (
    <Page title="Staff workspace">
      {error ? (
        "Staff sign-in required"
      ) : !data ? (
        "Loading…"
      ) : (
        <>
          <h2>Last 30 days</h2>
          <div className="grid">
            {Object.entries(data.metrics).map(([k, v]) => (
              <div className="card" key={k}>
                {k} · {v}
              </div>
            ))}
          </div>
          <h2>Reports</h2>
          {data.reports.map((r) => (
            <section className="card" key={r.id}>
              <small>{r.subject}</small>
              <p>{r.body}</p>
              {r.decision || (
                <Form
                  label="Record decision"
                  ask="Record this action in the audit log?"
                  submit={(v) =>
                    act("staff", { id: r.id, ...v, hide: !!v.hide })
                  }
                >
                  <Field name="reason" label="Decision and reason" />
                  <label>
                    <input name="hide" type="checkbox" /> Close reported listing
                    (safety or admin)
                  </label>
                </Form>
              )}
            </section>
          ))}
          <h2>Audit</h2>
          {data.audit.map((v, i) => (
            <p key={i}>
              {v.action} · {v.reason}
            </p>
          ))}
        </>
      )}
    </Page>
  );
}
const info: Record<string, [string, string]> = {
  "how-it-works": [
    "How Basqo works",
    "Describe your task, compare terms and agree on a price. Use your workspace for delivery, changes and completion.",
  ],
  pricing: [
    "Pricing",
    "Listing and hiring fees are USD 0.00. Prices are in USD. Agree payment terms directly with your provider.",
  ],
  safety: [
    "Safety",
    "Keep personal contact details private. Check qualifications before agreeing to work. Use the report link to raise issues. Basqo does not verify payments or guarantee work.",
  ],
  legal: [
    "Terms of use",
    "Only offer services you are authorized to provide. Agree on scope, price and delivery before starting. Basqo records agreements and payment updates. It does not hold or transfer funds.",
  ],
  privacy: [
    "Privacy",
    "Supabase authenticates your email and stores your account and activity. Your display name, published listings, provider profile and reviews can be public. Keep contact details out of public text. Agreements, messages and attachments are available to participants. Request deletion from Account.",
  ],
  accessibility: [
    "Accessibility",
    "Use Tab and Enter to navigate. Device reduced-motion settings are respected. Send accessibility feedback through account support.",
  ],
  install: [
    "Install Basqo",
    "In Chrome, open the browser menu and select Install app or Add to Home screen. On iPhone, open in Safari, choose Share, then Add to Home Screen. You can also keep using your browser.",
  ],
  help: [
    "Help and support",
    "Report problems from a listing or agreement. For account support and appeals, sign in and use the support form. Support requests are recorded for review.",
  ],
};
function Screen() {
  const { s, act } = useApp(),
    { me } = s,
    [section, id, edit] = location.pathname.slice(1).split("/"),
    q = new URLSearchParams(location.search);
  if (!section && s.managed && q.has("code")) return <Callback />;
  const side = me?.marketplace_role;
  if (!section)
    return side ? <Navigate replace to={homeFor(side)} /> : <Welcome />;
  if (
    section === "quick-jobs" ||
    (["client", "provider"].includes(section) && id === "quick-jobs")
  ) {
    if (!me)
      return section === "quick-jobs" ? (
        <PublicQuick />
      ) : (
        <Navigate
          replace
          to={route(section as Side, "login", location.pathname)}
        />
      );
    if (section !== side)
      return <Navigate replace to={"/" + side + "/quick-jobs"} />;
    if (!me.verified || !me[side!]) return <Gate role={side} />;
    return <Hub side={side!} />;
  }
  if (
    side &&
    ((side === "client" &&
      (["provider", "work", "me"].includes(section) ||
        (section === "jobs" && !id))) ||
      (side === "provider" &&
        (["client", "hire"].includes(section) ||
          (section === "services" && !id) ||
          (section === "people" && !id) ||
          (section === "jobs" && id === "new"))) ||
      (["join", "signup", "enter", "login", "verify", "recover"].includes(
        section,
      ) &&
        id !== side))
  )
    return <Navigate replace to={homeFor(side)} />;
  if ((section === "client" || section === "provider") && !side)
    return <Gate role={section} />;
  if (side && section === side) {
    if (!me?.[side]) return <Gate role={side} />;
    if (side === "client" && id === "jobs") return <Library />;
    if (side === "provider" && id === "services") return <Library service />;
    if (side === "provider" && id === "proposals")
      return (
        <Page wide title="Proposals">
          <Proposals />
        </Page>
      );
    if (side === "provider" && id === "work")
      return (
        <Page title="My work">
          <Link to="/provider/proposals">Proposals</Link>
          <Orders provider />
        </Page>
      );
    return <Navigate replace to={homeFor(side)} />;
  }
  if (info[section])
    return (
      <Page title={info[section][0]} sub={info[section][1]}>
        {section === "how-it-works" && side !== "provider" ? (
          <Ways />
        ) : (
          section === "help" && <A to="/account">Account</A>
        )}
      </Page>
    );
  if (section === "categories")
    return (
      <Page
        title="Service categories"
        wide
        sub={
          catalogue.length +
          " categories and " +
          knownSkills.length +
          " suggested skills. Search for work, find help or list your own service."
        }
      >
        <Directory
          side={side}
          community={s.people.map((person) => person.provider.skills)}
          services={s.posts
            .filter(
              (p) => p.kind === "service" && p.status === "open" && !p.target,
            )
            .map((p) => p.terms.skills)}
        />
      </Page>
    );
  if (section === "auth" && id === "callback") return <Callback />;
  if (
    ["login", "join", "signup", "verify", "recover", "enter"].includes(section)
  ) {
    const side = sideOf(id);
    if (!side) {
      if (section === "verify" && me?.verified)
        return <Navigate to="/account" replace />;
      return <Choices mode={section === "enter" ? "login" : section} />;
    }
    if (section === "join" && !me)
      return (
        <Navigate replace to={route(side, "signup", q.get("next") || "")} />
      );
    if (section === "enter") return <Enter side={side} />;
    if (section === "join" && me?.verified) return <Setup side={side} />;
    if (me && section !== "recover" && (me.verified || section !== "verify"))
      return <Enter side={side} />;
    return <Auth mode={section === "join" ? "signup" : section} side={side} />;
  }
  if (section === "people") {
    const keywords = q.get("q")?.trim().toLowerCase() || "";
    const area = q.get("area")?.trim().toLowerCase() || "";
    const people = s.people.filter(({ id: personId, name, provider: p }) =>
      id
        ? personId === id
        : containsSkill(
            keywords,
            name,
            p.category,
            p.services,
            p.title,
            p.skills,
            p.bio,
          ) && [p.area, p.mode].join(" ").toLowerCase().includes(area),
    );
    return (
      <Page wide title="Service providers">
        {!id && (
          <form action="/people" className="card stack">
            {q.get("job") && (
              <input type="hidden" name="job" value={q.get("job")!} />
            )}
            <div className="grid">
              <Field
                name="q"
                label="Service or skill"
                val={q.get("q") || ""}
                optional
                hint="Photography, repairs…"
              />
              <Field
                name="area"
                label="Town or remote"
                val={q.get("area") || ""}
                optional
                hint="Harare"
              />
            </div>
            <button className="btn">
              <Search />
              Find providers
            </button>
          </form>
        )}
        {!people.length ? (
          <Empty>
            {area || keywords
              ? "No matching providers. Try a broader search."
              : "No professionals have published a profile yet. You can post a job now and check back for replies."}
          </Empty>
        ) : (
          <div className="grid">
            {people.map(
              ({ id, name, provider: p, available, completed, response }) => (
                <div className="card stack" key={id}>
                  <Gallery owner={id} />
                  <span className="bubble">
                    {name.slice(0, 2).toUpperCase()}
                  </span>
                  <Link to={"/people/" + id}>
                    <h3>{name}</h3>
                  </Link>
                  <strong>
                    {p.title || p.category} · From {money(p.rate)} {p.unit}
                  </strong>
                  <small>
                    {p.type || "Individual"} · {p.category}
                  </small>
                  <p>{p.bio}</p>
                  {p.services && <small>{p.services}</small>}
                  {p.description && <p>{p.description}</p>}
                  {p.qualifications && <small>{p.qualifications}</small>}
                  <small>
                    {p.mode} · {p.area} · {p.languages}
                  </small>
                  <div className="skillTags">
                    {skillList(p.skills).map((skill) => (
                      <Link
                        className="skillChip"
                        key={skill}
                        to={
                          (side === "provider" ? "/jobs?q=" : "/people?q=") +
                          encodeURIComponent(skill)
                        }
                      >
                        {skill}
                      </Link>
                    ))}
                  </div>
                  <small>{p.schedule}</small>
                  <small>
                    {completed ? completed + " completed jobs" : "New to Basqo"}
                    {response != null
                      ? " · Average response " +
                        (response || "under 1") +
                        " min"
                      : ""}
                  </small>
                  <p>{p.portfolio}</p>
                  {Date.parse(available) > s.now && (
                    <Timer expires={available} />
                  )}
                  <Reviews uid={id} />
                  <Cards
                    posts={s.posts.filter(
                      (v) =>
                        v.kind === "service" &&
                        v.owner === id &&
                        v.status === "open",
                    )}
                  />
                  {me && me.id !== id && (
                    <>
                      {me.marketplace_role === "client" && (
                        <Action path="favorite" data={{ id }}>
                          {s.favorites.includes(id)
                            ? "Remove saved provider"
                            : "Save provider"}
                        </Action>
                      )}
                      {me.marketplace_role === "client" && q.get("job") && (
                        <Action
                          path="invite"
                          data={{ id: q.get("job"), target: id }}
                          to={"/jobs/" + q.get("job")}
                        >
                          Invite to job
                        </Action>
                      )}
                      {!s.blocks.includes(id) ? (
                        <Action
                          path="block"
                          data={{ id }}
                          ask="Block new work and chat with this provider?"
                        >
                          Block
                        </Action>
                      ) : (
                        "Blocked"
                      )}
                      <ReportForm subject={id} />
                    </>
                  )}
                </div>
              ),
            )}
          </div>
        )}
      </Page>
    );
  }
  if (section === "services" || section === "jobs") {
    if (!id) return <Browse jobs={section === "jobs"} />;
    if (section === "services" && id === "new")
      return (
        <Navigate
          replace
          to={side === "client" ? "/services" : "/me/services/new"}
        />
      );
    if (id === "new" && !edit)
      return (
        <Page
          title="Post a job"
          sub="Choose the right way to hire for your timeline."
        >
          <Ways />
        </Page>
      );
    if (id !== "new") {
      const p = s.posts.find((v) => v.id === id);
      if (
        me &&
        p &&
        p.owner !== me.id &&
        ((side === "provider" && p.kind === "service") ||
          (side === "client" && p.kind !== "service"))
      )
        return <Navigate replace to={homeFor(me.marketplace_role)} />;
      if (p?.kind === "quick" && me) {
        if (!edit) return <QuickJob p={p} />;
        if (
          p.owner === me.id &&
          (!s.orders.some((o) => o.post === p.id) || edit === "repost")
        )
          return (
            <QuickEditor
              key={id + edit}
              copy={edit === "repost" ? id : undefined}
              post={edit === "repost" ? { ...p, id: "" } : p}
            />
          );
      }
      if (p && !edit) return <Listing p={p} />;
      if (!p && me)
        return (
          <Empty>
            This listing is no longer available.{" "}
            <Link to={homeFor(me.marketplace_role)}>Back to dashboard</Link>
          </Empty>
        );
      if (
        p &&
        p.owner === me?.id &&
        edit &&
        !p.target &&
        (!s.orders.some((o) => o.post === p.id) || edit === "repost")
      )
        return (
          <Editor
            kind={p.kind}
            post={edit === "repost" ? { ...p, id: "" } : p}
          />
        );
    }
  }
  const needed = ["work", "me"].includes(section)
    ? "provider"
    : ["hire", "jobs"].includes(section)
      ? "client"
      : undefined;
  if (!me) return <Gate role={needed} />;
  if (section === "account") return <Account />;
  if (!me.verified) return <Gate role={needed} />;
  if (["work", "me"].includes(section) && !me.provider)
    return <Gate role="provider" />;
  if (
    (section === "hire" || (section === "jobs" && id === "new")) &&
    !me.client
  )
    return <Gate role="client" />;
  if (section === "work" || section === "hire")
    return <Dashboard work={section === "work"} />;
  if (section === "jobs" && id === "new")
    return edit === "quick" ? <QuickEditor /> : <Editor kind="standard" />;
  if (section === "me" && id === "services") return <Editor kind="service" />;
  if (section === "orders") {
    if (!id)
      return (
        <Page title="Agreements">
          <Orders />
        </Page>
      );
    const o = s.orders.find((v) => v.id === id);
    if (o) return <Workspace o={o} />;
  }
  if (section === "documents")
    return (
      <Page
        title="Documents"
        sub="Open a brief, proposal or agreement to download its PDF."
      >
        {me.client && <A to="/jobs/new/standard">New draft brief</A>}
        {me.client && (
          <Suspense fallback="Loading…">
            <Legacy save={(d) => void act("jobs", d, "/jobs/:id")} />
          </Suspense>
        )}
        <h2>Briefs and quotes</h2>
        <Cards
          posts={s.posts.filter(
            (x) => x.owner === me.id || s.offers.some((o) => o.post === x.id),
          )}
        />
        <h2>Agreements</h2>
        <Orders />
      </Page>
    );
  if (section === "saved")
    return (
      <Page title="Saved listings">
        {me.client && (
          <>
            <h2>Saved providers</h2>
            {s.people
              .filter((p) => s.favorites.includes(p.id))
              .map((p) => (
                <Link key={p.id} to={"/people/" + p.id}>
                  {p.name} · {p.provider.category}
                </Link>
              ))}
          </>
        )}
        <Cards posts={s.posts.filter((x) => s.saved.includes(x.id))} />
      </Page>
    );
  if (section === "staff") return <Staff />;
  if (["inbox", "notifications"].includes(section))
    return (
      <Page title={section === "inbox" ? "Messages" : "Notifications"}>
        <div className="stack">
          {section === "notifications" &&
            (s.notices.length ? (
              <>
                <Action path="read">
                  <Check /> Mark all read
                </Action>
                {s.notices.map((n) => (
                  <Link className="card" key={n.id} to={n.path}>
                    {n.seen ? "" : "● "}
                    {n.body}
                    <small>{date(n.created)}</small>
                  </Link>
                ))}
              </>
            ) : (
              <Empty>No notifications yet.</Empty>
            ))}
          {section === "inbox" && (
            <>
              <Link to="/notifications">Notifications</Link>
              <h2>Conversations</h2>
              <Orders />
              <Cards
                posts={s.posts.filter(
                  (p) =>
                    p.target &&
                    p.status !== "filled" &&
                    [p.target, p.owner].includes(me.id),
                )}
              />
            </>
          )}
        </div>
      </Page>
    );
  return (
    <Page
      title="Page unavailable"
      sub="This link is private or no longer available."
    >
      <A to="/">Return home</A>
    </Page>
  );
}
function App() {
  const loc = useLocation(),
    go = useNavigate(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const {
    data: s,
    refetch,
    isError,
    isFetching,
  } = useQuery<State>({
    queryKey: ["state"],
    queryFn: () => api("state"),
  });
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    setError("");
    document.title = "Basqo · Find help. Find work.";
  }, [loc.key]);
  useEffect(() => {
    if (!s?.me) return;
    return subscribe(() => void cache.invalidateQueries());
  }, [s?.me?.id]);
  useEffect(() => {
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };
    addEventListener("pageshow", restore);
    return () => {
      removeEventListener("pageshow", restore);
    };
  }, []);
  async function act(path: string, data: Data = {}, to?: string) {
    if (busy) return false;
    setBusy(true);
    setError("");
    try {
      if (path === "auth/logout" && "serviceWorker" in navigator) {
        const device = await navigator.serviceWorker
          .getRegistration()
          .then((r) => r?.pushManager?.getSubscription())
          .catch(() => null);
        if (device) data.endpoint = device.endpoint;
      }
      const result = await api(path, data);
      if (result.external && ["auth/google", "auth/facebook"].includes(path)) {
        window.location.assign(result.external);
        return true;
      }
      if (result.side && sideOf(result.side) && path.startsWith("auth/"))
        to = route(result.side, "enter", result.next);
      if (path === "auth/callback" && sideOf(result.resetSide))
        to = route(result.resetSide, "recover") + "?reset=1";
      if (result.code && !s?.managed) sessionStorage.testCode = result.code;
      if (
        path === "auth/verify" ||
        path === "auth/phone-verify" ||
        path === "auth/logout" ||
        path === "close"
      ) {
        sessionStorage.removeItem("testCode");
        cache.removeQueries({ predicate: (q) => q.queryKey[0] !== "state" });
      }
      if (
        path === "auth/logout" ||
        path === "auth/password" ||
        path === "close"
      ) {
        cache.clear();
        sessionStorage.removeItem("testCode");
        sessionStorage.removeItem("basqo.tab");
        window.location.replace("/");
        return true;
      }
      await cache.invalidateQueries();
      if (to) go(to.replace(":id", result.id));
      return true;
    } catch (e) {
      setError(
        navigator.onLine
          ? (e as Error).message
          : "You’re offline. Reconnect and try again.",
      );
      return false;
    } finally {
      setBusy(false);
    }
  }
  const me = s?.me;
  return (
    <>
      {s &&
        (!me || me.marketplace_role) &&
        (me?.marketplace_role === "client" ? (
          <ClientLayout s={s} />
        ) : me?.marketplace_role === "provider" ? (
          <ProviderLayout s={s} />
        ) : (
          <PublicLayout s={s} />
        ))}
      {error &&
        error !== duplicateNotice &&
        !(
          loc.pathname === "/jobs/new/quick" ||
          s?.posts.some(
            (p) =>
              p.kind === "quick" &&
              loc.pathname.startsWith("/jobs/" + p.id + "/"),
          )
        ) && (
          <div className="toast" role="alert">
            {error}
            {(["client", "provider"] as const).map(
              (side) =>
                error === wrongPortal(side) && (
                  <Link
                    style={{ color: "#dfff78" }}
                    key={side}
                    to={"/login/" + side}
                  >
                    {" "}
                    Open {side} sign in
                  </Link>
                ),
            )}
            <button onClick={() => setError("")}>Dismiss</button>
          </div>
        )}
      <main>
        {loc.pathname !== "/" && (
          <button
            className="back"
            onClick={() => (history.state?.idx ? go(-1) : go("/"))}
          >
            <ArrowLeft />
            Back
          </button>
        )}
        {s ? (
          <C.Provider value={{ s, act, busy, error }}>
            {isError && (
              <div role="alert" className="card between">
                Connection interrupted. Showing the last update.
                <button disabled={isFetching} onClick={() => void refetch()}>
                  Retry
                </button>
              </div>
            )}
            {me?.marketplace_role && <LiveNotices key={me.id} />}
            <Management key={me?.id || "visitor"}>
              <Screen key={loc.key} />
            </Management>
          </C.Provider>
        ) : (
          <Empty>
            <div className="qload" />
            {isError
              ? "Unable to connect to Basqo. Check your connection and retry."
              : "Connecting to Basqo…"}{" "}
            <button onClick={() => void refetch()}>Retry</button>
          </Empty>
        )}
      </main>
      <footer>
        <Logo />
        <div className="actions">
          {Object.entries(info).map(([k, [label]]) => (
            <Link key={k} to={"/" + k}>
              {label}
            </Link>
          ))}
        </div>
        {s && !s.managed && <small>Private preview · Use test data only</small>}
      </footer>
    </>
  );
}
void prepareTab()
  .then(() =>
    createRoot(document.getElementById("root")!).render(
      <BrowserRouter>
        <QueryClientProvider client={cache}>
          <App />
        </QueryClientProvider>
      </BrowserRouter>,
    ),
  )
  .catch(() => {
    document.getElementById("root")!.textContent =
      "Basqo could not start a private tab session. Enable browser storage and reload.";
  });
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js").then((reg) => {
    const check = () => {
      if (reg.waiting && confirm("Basqo update available. Reload now?")) {
        navigator.serviceWorker.addEventListener(
          "controllerchange",
          () => location.reload(),
          { once: true },
        );
        reg.waiting.postMessage("activate");
      }
    };
    check();
    reg.onupdatefound = () =>
      reg.installing?.addEventListener("statechange", check);
  });
