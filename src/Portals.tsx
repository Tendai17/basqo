import { budget, startText, workText } from "./schedule";
import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import {
  Bell,
  BriefcaseBusiness,
  Check,
  ChevronRight,
  Clock,
  Compass,
  Home,
  MapPin,
  MessageCircle,
  Plus,
  Store,
  UserRound,
  Zap,
  FileText,
  type LucideIcon,
} from "lucide-react";
import { date, money, homeFor, type Side, type Post } from "./shared";
import { useApp, Logo, Timer, Action, ProviderSkills } from "./main";
import { Availability, Negotiation } from "./QuickJobs";
import { route } from "./entry";
import "./portals.css";

type State = ReturnType<typeof useApp>["s"];
type Item = readonly [string, string, LucideIcon];
const account: Item = ["/account", "Account", UserRound],
  profile: Item = ["/account", "Profile", UserRound],
  messages: Item = ["/inbox", "Messages", MessageCircle],
  alerts: Item = ["/notifications", "Notifications", Bell],
  work: Item = ["/jobs", "Find work", BriefcaseBusiness],
  explore: Item = ["/services", "Explore", Compass],
  jobs: Item = ["/client/jobs", "My jobs", FileText],
  post: Item = ["/jobs/new", "Post a job", Plus];
const quick = (side?: Side): Item => [
  side ? "/" + side + "/quick-jobs" : "/quick-jobs",
  "Quick Jobs",
  Zap,
];
const open = (p: Post, s: State) =>
  p.status === "open" && Date.parse(p.expires) > s.now;
const offersFor = (s: State, id: string) =>
  s.offers.filter(
    (o) =>
      o.post === id && o.status === "pending" && Date.parse(o.expires) > s.now,
  );
function incoming(s: State, p: Post) {
  return s.candidates.find(
    (c) =>
      c.post === p.id &&
      c.provider === s.me?.id &&
      ["notified", "delivered", "viewed", "considering"].includes(c.state) &&
      Date.parse(c.deadline || "") > s.now,
  );
}
export function activity(s: State) {
  if (!s.me) return 0;
  return s.posts
    .filter((p) => p.kind === "quick" && open(p, s))
    .reduce(
      (n, p) =>
        n +
        (incoming(s, p) ? 1 : 0) +
        offersFor(s, p.id).filter((o) =>
          o.agreed
            ? s.me!.marketplace_role === "client"
            : o.author !== s.me!.id,
        ).length,
      0,
    );
}
function Bar({
  s,
  desktop,
  mobile,
}: {
  s: State;
  desktop: Item[];
  mobile: Item[];
}) {
  const unread = s.notices.filter((n) => !n.seen).length,
    count = activity(s);
  function links(items: Item[]) {
    return items.map(([to, label, I]) => {
      const isQuick = I === Zap,
        badge = isQuick ? count : I === Bell ? unread : 0;
      return (
        <NavLink
          key={to}
          end
          to={to}
          className={({ isActive }) =>
            [isActive ? "active" : "", isQuick ? "bolt" : ""].join(" ")
          }
        >
          <I aria-hidden />
          {label}
          {badge > 0 && <b className="count">{badge}</b>}
        </NavLink>
      );
    });
  }
  return (
    <header className="market">
      <div className="bar">
        <Logo />
        <nav className="desktopNav" aria-label="Primary">
          {links(desktop)}
        </nav>
        <nav className="mobileNav" aria-label="Mobile">
          {links(mobile)}
        </nav>
        {s.me ? (
          <div className="mobileTools">
            <Link to="/inbox" aria-label="Messages">
              <MessageCircle />
            </Link>
            <Link to="/notifications" aria-label="Notifications">
              <Bell />
              {unread > 0 && <b className="count">{unread}</b>}
            </Link>
          </div>
        ) : (
          <div className="actions">
            <Link to="/login">Sign in</Link>
            <Link className="btn" to="/signup">
              Join free
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}
export function PublicLayout({ s }: { s: State }) {
  const home: Item = ["/", "Home", Home];
  return (
    <Bar
      s={s}
      desktop={[home, explore, quick(), post, work]}
      mobile={[home, explore, quick(), work, account]}
    />
  );
}
export function ClientLayout({ s }: { s: State }) {
  const home: Item = [homeFor("client"), "Home", Home];
  return (
    <Bar
      s={s}
      desktop={[
        home,
        ["/services", "Explore services", Compass],
        quick("client"),
        post,
        jobs,
        messages,
        alerts,
        profile,
      ]}
      mobile={[home, explore, quick("client"), jobs, account]}
    />
  );
}
export function ProviderLayout({ s }: { s: State }) {
  return (
    <Bar
      s={s}
      desktop={[
        [homeFor("provider"), "Dashboard", Home],
        work,
        quick("provider"),
        ["/provider/services", "My services", Store],
        ["/provider/proposals", "Proposals", FileText],
        messages,
        alerts,
        profile,
      ]}
      mobile={[
        [homeFor("provider"), "Home", Home],
        work,
        quick("provider"),
        ["/provider/work", "My work", FileText],
        account,
      ]}
    />
  );
}
function Hero({ side, children }: { side?: Side; children: ReactNode }) {
  return (
    <div className="rush">
      <div className="rushIcon" aria-hidden>
        <Zap />
      </div>
      <span className="over">
        <Zap /> Quick Jobs
      </span>
      <h1>
        {side === "provider"
          ? "Ready for work?"
          : side
            ? "Find help now"
            : "Local skills, right when you need them."}
      </h1>
      <p>
        {side === "provider"
          ? "Choose when and where you work. Respond to requests that match your skills."
          : side
            ? "Describe your job, set a price and compare replies from available professionals."
            : "Clients set a price. Available professionals respond. Agree on the details privately before confirming a hire."}
      </p>
      <div className="actions">{children}</div>
    </div>
  );
}
export function PublicQuick() {
  return (
    <section className="page">
      <Hero>
        <Link
          className="btn"
          to={route("client", "signup", "/client/quick-jobs")}
        >
          Find someone now
        </Link>
        <Link
          className="btn outline"
          to={route("provider", "signup", "/provider/quick-jobs")}
        >
          Receive Quick Jobs
        </Link>
      </Hero>
      <div className="rushSteps">
        {[
          [
            "01",
            "Describe the job",
            "Choose skills, a general area or remote work, and a response deadline.",
          ],
          [
            "02",
            "Compare live offers",
            "Review availability, price and delivery. Counter privately or decline.",
          ],
          [
            "03",
            "Confirm together",
            "Both parties keep the agreement and can track the work through completion.",
          ],
        ].map(([n, h, d]) => (
          <article key={h} className="card stack">
            <b>{n}</b>
            <h3>{h}</h3>
            <p>{d}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
function RequestCard({ p, side }: { p: Post; side: Side }) {
  const { s } = useApp();
  const [view, set] = useState("");
  const job = "/jobs/" + p.id,
    t = p.terms,
    candidate = incoming(s, p);
  const offers = offersFor(s, p.id);
  const matches = s.candidates.filter(
    (c) =>
      c.post === p.id &&
      !["declined", "expired", "unavailable", "closed", "hired"].includes(
        c.state,
      ) &&
      (!c.deadline || Date.parse(c.deadline) > s.now),
  );
  const order = s.orders.find((o) => o.post === p.id);
  const live = open(p, s),
    data = { post: p.id, version: p.version };
  return (
    <article className="card stack qoffer hubCard">
      <div className="between">
        <strong>{side === "client" ? t.category : p.name}</strong>
        {live ? (
          <Timer expires={candidate?.deadline || p.expires} />
        ) : (
          <span className="pill">{order?.status || p.status}</span>
        )}
      </div>
      <div className="between">
        <Link to={job}>
          <h3>{t.title}</h3>
        </Link>
        <strong>{budget(t)}</strong>
      </div>
      <small>
        <MapPin />{" "}
        {[
          t.suburb,
          t.area,
          candidate?.distance && "Approx. " + candidate.distance + " km",
        ]
          .filter(Boolean)
          .join(" · ")}
      </small>
      <small>
        <Clock /> {startText(t, date)} · {workText(t)}
      </small>
      {candidate && (
        <>
          <p>{t.scope}</p>
          <strong>{t.skills}</strong>
          {t.instructions && <p>{t.instructions}</p>}
          <small>
            <Check /> {candidate.reasons.join(" · ")}
          </small>
          <div className="actions">
            {t.cents > 0 &&
              !["Hourly rate", "Daily rate", "Budget range"].includes(
                t.pricing || "",
              ) && (
                <button className="btn" onClick={() => set("accept")}>
                  Accept offered price
                </button>
              )}
            <button className="btn outline" onClick={() => set("counter")}>
              {!t.cents
                ? "Send quotation"
                : t.price === "Fixed"
                  ? "Send custom notes"
                  : "Make counteroffer"}
            </button>
            {candidate.considering ? (
              <small>Considering until {date(candidate.considering)}</small>
            ) : (
              <Action path="quick" data={{ ...data, action: "considering" }}>
                Considering
              </Action>
            )}
            <Action path="pass" data={data} ask="Decline this request?">
              Decline
            </Action>
          </div>
          {view && <Negotiation view={view} close={() => set("")} p={p} />}
        </>
      )}
      {side === "client" && live && (
        <small>
          {matches.length} eligible ·{" "}
          {
            matches.filter(
              (x) => x.considering && Date.parse(x.considering) > s.now,
            ).length
          }{" "}
          considering · {offers.length} offers
        </small>
      )}
      {offers.map((o) => (
        <Link key={o.id} to={job} className="between">
          <span>
            {side === "client"
              ? o.name
              : o.author === s.me!.id
                ? "Your offer"
                : "Client response"}
          </span>
          {money(o.cents)}
        </Link>
      ))}
      <Link
        className="between openJob"
        to={order ? "/orders/" + order.id : job}
      >
        {order
          ? "Open agreement"
          : offers.length
            ? "Review negotiation"
            : live
              ? "View request"
              : "View history"}
        <ChevronRight />
      </Link>
    </article>
  );
}
export function Hub({ side }: { side: Side }) {
  const { s } = useApp(),
    me = s.me!,
    client = side === "client",
    session = s.session;
  const lists: Record<string, Post[]> = {};
  const labels = client
    ? [
        "Searching",
        "Offers received",
        "Negotiating",
        "Confirmed",
        "Previous requests",
      ]
    : [
        "Incoming requests",
        "Active negotiations",
        "Accepted assignments",
        "Previous Quick Jobs",
      ];
  for (const name of labels) lists[name] = [];
  for (const p of s.posts.filter(
    (p) =>
      p.kind === "quick" && (client ? p.owner === me.id : p.owner !== me.id),
  )) {
    const order = s.orders.find((o) => o.post === p.id);
    const offers = offersFor(s, p.id);
    const live = open(p, s);
    const name =
      order && !["completed", "cancelled"].includes(order.status)
        ? client
          ? "Confirmed"
          : "Accepted assignments"
        : !live
          ? labels.at(-1)!
          : client
            ? offers.length
              ? offers.some(
                  (o) =>
                    o.agreed ||
                    o.author === me.id ||
                    s.offers.some(
                      (old) =>
                        old.post === p.id &&
                        old.provider === o.provider &&
                        old.version === p.version &&
                        old.status === "stale",
                    ),
                )
                ? "Negotiating"
                : "Offers received"
              : "Searching"
            : incoming(s, p)
              ? "Incoming requests"
              : offers.length
                ? "Active negotiations"
                : "Previous Quick Jobs";
    lists[name].push(p);
  }
  useEffect(() => {
    document.title = "Quick Jobs · Basqo";
  }, []);
  return (
    <section className="page hub">
      <Hero side={side}>
        {client ? (
          <Link className="btn" to="/jobs/new/quick">
            <Plus /> Find help now
          </Link>
        ) : (
          <a className="btn" href="#availability">
            Manage availability
          </a>
        )}
      </Hero>
      {client ? (
        <Link className="newQuick" to="/jobs/new/quick">
          <Plus /> New request
        </Link>
      ) : (
        <div className="grid" id="availability">
          <Availability
            key={session?.ends || session?.state}
            profile={me.provider}
          />
          <ProviderSkills profile={me.provider} />
        </div>
      )}
      {client &&
        s.drafts?.map((slot) => (
          <Link
            key={slot}
            className="newQuick"
            to={
              slot === "new"
                ? "/jobs/new/quick"
                : slot.startsWith("copy-")
                  ? "/jobs/" + slot.slice(5) + "/repost"
                  : "/jobs/" + slot + "/edit"
            }
          >
            Resume unfinished request
            {slot === "new"
              ? ""
              : " · " +
                (s.posts.find((p) => p.id === slot.replace(/^copy-/, ""))?.terms
                  .title || "Quick Job")}
          </Link>
        ))}
      <div className="rushTabs">
        {labels.map((name, i) => (
          <a key={name} href={"#group-" + i}>
            {name} <b>{lists[name].length}</b>
          </a>
        ))}
      </div>
      {labels.map((name, i) => (
        <section id={"group-" + i} className="stack" key={name}>
          <h2>{name}</h2>
          {lists[name].length ? (
            <div className="grid">
              {lists[name].map((p) => (
                <RequestCard p={p} key={p.id} side={side} />
              ))}
            </div>
          ) : (
            <small>
              {i === 0
                ? client
                  ? "Start a request to find available professionals."
                  : "Matching requests appear here when you’re available."
                : "Nothing here yet."}
            </small>
          )}
        </section>
      ))}
    </section>
  );
}
