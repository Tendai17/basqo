import { OwnerMenu, statusOf } from "./Listings";
import {
  durationText,
  kinds,
  workText,
  stamp,
  minute,
  startText,
  budget,
} from "./schedule";
import { Portions } from "./QuickWizard";
import { TabDownload, TabImage } from "./tab";
import {
  useApp,
  Field,
  Action,
  Timer,
  Summary,
  iso,
  localDate,
  Form,
  Logo,
  api,
  ReportForm,
} from "./main";
import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { Clock, LocateFixed, MapPin, Star, X, Zap } from "lucide-react";
import {
  date,
  money,
  type Post,
  type Offer,
  type Terms,
  type Profile,
} from "./shared";
import { type Point, type Details } from "./quick";

import "./quick.css";
const AreaMap = lazy(() => import("./AreaMap"));
export function Location({
  value,
  update,
}: {
  value?: Point;
  update: (p?: Point) => void;
}) {
  const [show, toggle] = useState(false),
    [message, set] = useState("");
  function select([a, b]: Point) {
    if (a < -23 || a > -15 || b < 24 || b > 34) {
      set("Choose an area in Zimbabwe.");
      return;
    }
    update([+a.toFixed(2), +b.toFixed(2)]);
    set("");
  }
  function locate() {
    set("Finding your area…");
    const failed = () =>
      set("Location unavailable. Enter your area manually or use the map.");
    if (!navigator.geolocation) return failed();
    navigator.geolocation.getCurrentPosition(
      (p) => select([p.coords.latitude, p.coords.longitude]),
      failed,
      { timeout: 10000 },
    );
  }
  return (
    <div className="stack">
      <div className="actions">
        <button type="button" onClick={locate}>
          <LocateFixed /> Use my location
        </button>
        <button type="button" onClick={() => toggle(!show)}>
          <MapPin /> {show ? "Hide map" : "Select on map"}
        </button>
      </div>
      <small aria-live="polite">
        {message ||
          (value
            ? "Approximate location saved for matching."
            : "Optional · Only a rounded area is saved. You can also type an area above.")}
      </small>
      {value && (
        <button type="button" onClick={() => update()}>
          Remove location
        </button>
      )}
      {show && (
        <Suspense fallback={<div className="qload" />}>
          <AreaMap value={value} set={select} />
        </Suspense>
      )}
    </div>
  );
}
export function Availability({ profile }: { profile: Profile }) {
  const { s, act } = useApp(),
    session = s.session,
    settings = session?.settings;
  const state = session?.ends
    ? Date.parse(session.ends) <= s.now
      ? "Offline"
      : Date.parse(session.starts) > s.now
        ? "Available later"
        : "Available now"
    : session?.state || "Offline";
  const [choice, choose] = useState(
    state === "Offline" || state === "Paused" ? "Available now" : state,
  );
  const [point, set] = useState<Point | undefined>(settings?.point);
  const [open, toggle] = useState(false);
  return (
    <section className="card stack">
      <div className="between">
        <h3>
          <Zap /> Quick jobs
        </h3>
        <span className="pill">{state}</span>
        <button
          className="qswitch"
          role="switch"
          aria-checked={state === "Available now"}
          aria-label="Available for Quick Jobs"
          onClick={() => {
            if (!settings) {
              choose("Available now");
              toggle(true);
            } else
              void act("availability", {
                ...settings,
                minimum: settings.minimum / 100,
                state: state === "Available now" ? "Paused" : "Available now",
                minutes: 120,
              });
          }}
        />
      </div>
      {session?.ends && state !== "Offline" && (
        <small>
          {state === "Available later" &&
            "From " + date(session.starts) + " · "}
          Until {date(session.ends)}
        </small>
      )}
      <div className="actions">
        <button className="btn" type="button" onClick={() => toggle(!open)}>
          {open
            ? "Close settings"
            : state === "Available now"
              ? "Extend or edit"
              : "Set availability"}
        </button>
        {settings && state !== "Available now" && (
          <small>Switch on for 2 hours with your saved settings.</small>
        )}
      </div>
      {open && (
        <Form
          label="Save availability"
          submit={async (v) => {
            const days = Array.from({ length: 7 }, (_, i) => i).filter(
              (i) => v["d" + i],
            );
            if (
              await act("availability", {
                ...v,
                state: choice,
                days,
                point,
                remote: v.remote === "Yes",
                starts: iso(v.starts),
              })
            )
              toggle(false);
          }}
        >
          <label>
            Status
            <select value={choice} onChange={(e) => choose(e.target.value)}>
              {[
                "Available now",
                "Busy",
                "Offline",
                "Available later",
                "Paused",
              ].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          {choice === "Available later" && (
            <Field
              name="starts"
              label="Go online at · CAT"
              type="datetime-local"
              val={localDate(session?.starts)}
            />
          )}
          <Field
            name="minutes"
            label="Session length in minutes"
            type="number"
            min={5}
            max={1440}
            val={120}
          />
          <Field
            name="categories"
            label="Categories · separate with commas"
            val={settings?.categories ?? profile.category}
            optional
            hint="Leave blank for all matching skills"
          />
          <Field
            name="area"
            label="Service area or town"
            val={settings?.area || profile.area}
          />
          <Location value={point} update={set} />
          <div className="grid">
            <Field
              name="radius"
              label="Travel radius · km"
              type="number"
              min={1}
              max={500}
              val={settings?.radius || 25}
            />
            <Field
              name="remote"
              label="Remote work"
              options={["Yes", "No"]}
              val={settings?.remote === false ? "No" : "Yes"}
            />
            <label>
              Minimum USD
              <input
                name="minimum"
                type="number"
                min="0"
                step=".01"
                defaultValue={(settings?.minimum || 0) / 100}
              />
            </label>
            <Field
              name="capacity"
              label="Concurrent projects"
              type="number"
              min={1}
              max={20}
              val={settings?.capacity || 1}
            />
            <Field
              name="from"
              label="Work from · CAT"
              type="time"
              val={settings?.from || "00:00"}
            />
            <Field
              name="until"
              label="Work until · CAT"
              type="time"
              optional
              val={settings?.until === "24:00" ? "" : settings?.until}
            />
          </div>
          <small>
            Leave the end time blank for all-day availability. These hours
            override your profile description for Quick Jobs. Travel between
            known areas is estimated at 40 km/h. Confirm the route before
            agreeing.
          </small>
          <div className="actions">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d, i) => (
              <label className="qday" key={d}>
                <input
                  type="checkbox"
                  name={"d" + i}
                  defaultChecked={settings?.days.includes(i) ?? true}
                />
                {d}
              </label>
            ))}
          </div>
        </Form>
      )}
    </section>
  );
}
export function images(photos: string[] = []) {
  return (
    <div className="actions">
      {photos.map((id, i) =>
        id.length === 36 ? (
          <TabImage
            className="qphoto"
            alt={"Reference " + (i + 1)}
            key={id}
            path={"reference/" + id}
          />
        ) : (
          <img
            className="qphoto"
            alt={"Reference " + (i + 1)}
            key={i}
            src={"data:image/jpeg;base64," + id}
          />
        ),
      )}
    </div>
  );
}
export function Brief({ t }: { t: Terms }) {
  return (
    <div className="stack">
      <Summary t={t} />
      <small>
        {[
          t.price,
          t.urgency,
          t.suburb,
          t.mode === "On-site" && t.radius + " km radius",
          Number(t.experience) > 0 && t.experience + " relevant jobs",
          t.qualification,
        ]
          .filter(Boolean)
          .join(" · ")}
      </small>
      {t.instructions && <p>{t.instructions}</p>}
      {images(t.photos)}
    </div>
  );
}
export { QuickEditor } from "./QuickWizard";
function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    { error } = useApp();
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog className="qsheet" ref={dialog} onCancel={close}>
      <div className="stack">
        <div className="between">
          <h3>{title}</h3>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
        {error && <p role="alert">{error}</p>}
      </div>
    </dialog>
  );
}
export function Extras({ d }: { d?: Details }) {
  return d ? (
    <>
      {d.conditions && <p>Conditions · {d.conditions}</p>}
      {d.costs && <p>Costs · {d.costs}</p>}
      {d.equipment && <p>Equipment · {d.equipment}</p>}
      {d.note && <p>{d.note}</p>}
      {d.question && <p>Question · {d.question}</p>}
    </>
  ) : null;
}
function TermsCard({ o, own }: { o: Offer; own: boolean }) {
  return (
    <div className="qterms stack">
      <div className="between">
        <b>
          {own ? "You" : o.name} · {o.status}
        </b>
        <strong>{money(o.cents)}</strong>
      </div>
      <small>
        {date(o.created)} · Expires {date(o.expires)}
      </small>
      <p>{o.scope}</p>
      <small>
        {o.details?.plan?.immediate
          ? "Immediately"
          : o.details?.start && date(o.details.start)}{" "}
        · {o.delivery} {o.eta && " · ETA " + o.eta}
      </small>
      {o.details?.plan && (
        <div className="stack">
          <small>
            {workText(o.details.plan)} · {o.details.plan.revisions} revisions
          </small>
          <small>
            {[
              o.details.plan.materials,
              o.details.plan.transport,
              o.details.plan.deliveryDeadline &&
                date(o.details.plan.deliveryDeadline),
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
          {o.details.plan.items?.map((x, i) => (
            <div key={i} className="between">
              {x.label}
              <b>{money(x.cents)}</b>
            </div>
          ))}
        </div>
      )}
      <Extras d={o.details} />
      <TabDownload
        path={"exports/" + o.id}
        filename={"Basqo-quotation-" + o.id + ".pdf"}
      >
        Download quotation PDF
      </TabDownload>
      {o.agreed && <b>Terms accepted · {date(o.agreed)}</b>}
    </div>
  );
}
export function Negotiation({
  p,
  offer,
  view,
  close,
}: {
  p: Post;
  offer?: Offer;
  view: string;
  close: () => void;
}) {
  const { s, act } = useApp(),
    t = p.terms,
    buyer = p.owner === s.me?.id,
    mine = offer?.author === s.me?.id;
  const d = offer?.details,
    base = { post: p.id, version: p.version, id: offer?.id };
  const prior = d?.plan || t;
  const [items, setItems] = useState(prior.items || []),
    [duration, setDuration] = useState(prior.duration || 60),
    [type, setType] = useState(
      prior.durationType === "To be agreed"
        ? "Appointment"
        : prior.durationType || "Appointment",
    );
  const total = items.reduce((n, x) => n + x.cents, 0);
  const now = t.startMode === "Immediately";
  const defaultStart =
    now && (!d || prior.immediate)
      ? ""
      : localDate(
          Date.parse(prior.start) > s.now
            ? prior.start
            : stamp(s.now + 15 * minute),
        );
  const review = view === "hire";
  const canConfirm = buyer && offer && (!mine || offer.agreed);
  const initial = view === "accept";
  useEffect(() => {
    if (offer?.agreed && !review) close();
  }, [offer?.agreed]);
  return (
    <Sheet
      title={
        review ? "Review hire" : initial ? "Accept offered price" : "Negotiate"
      }
      close={close}
    >
      <p>
        {p.terms.title} · {buyer ? offer?.name : p.name}
      </p>
      <small>
        Original offer · {budget(t)} · {t.price}
      </small>
      <details>
        <summary>Original scope and schedule</summary>
        <Brief t={t} />
      </details>
      {offer && (
        <>
          <TermsCard
            o={{
              ...offer,
              name: offer.author === p.owner ? p.name : offer.name,
            }}
            own={mine}
          />
          <Timer expires={offer.expires} />
        </>
      )}
      {review ? (
        <>
          <Brief
            t={{
              ...prior,
              cents: offer?.cents || t.cents,
              proposal: offer?.scope,
              delivery: offer?.delivery || t.delivery,
            }}
          />
          <p>
            Confirming reserves this time and closes all other offers. Settle
            the agreed total directly with the professional.
          </p>
          {canConfirm && (
            <Action path="accept" data={base} to="/orders/:id" tone="">
              Confirm hire · {money(offer.cents)}
            </Action>
          )}
        </>
      ) : (
        <>
          {offer && !mine && !offer.agreed && (
            <Action path="agree" data={base} tone="">
              Accept current terms
            </Action>
          )}
          {!mine && !offer?.agreed && (
            <Form
              label={
                initial
                  ? "Send acceptance"
                  : offer
                    ? "Send counteroffer"
                    : "Send offer"
              }
              submit={async (v) => {
                if (
                  await act(offer ? "counter" : "offers", {
                    ...base,
                    ...v,
                    start: iso(v.start),
                    duration,
                    durationType: type,
                    items,
                    deliveryDeadline: iso(v.deliveryDeadline),
                    delivery:
                      type === "Project delivery"
                        ? durationText(duration)
                        : v.delivery,
                    deliveryMinutes:
                      type === "Project delivery"
                        ? duration
                        : prior.durationType === "Project delivery"
                          ? 0
                          : prior.deliveryMinutes,
                    cents: items.length
                      ? total / 100
                      : initial || t.price === "Fixed"
                        ? t.cents / 100
                        : v.cents,
                  })
                )
                  close();
              }}
            >
              {!items.length && t.price !== "Fixed" && !initial && (
                <Field
                  label="Total price · USD"
                  type="number"
                  name="cents"
                  val={offer ? offer.cents / 100 : t.cents ? t.cents / 100 : ""}
                />
              )}
              {items.map((x, i) => (
                <div key={i} className="qtip stack">
                  <label>
                    Item
                    <input
                      required
                      value={x.label}
                      maxLength={160}
                      onChange={(e) =>
                        setItems(
                          items.map((v, j) =>
                            i === j ? { ...v, label: e.target.value } : v,
                          ),
                        )
                      }
                    />
                  </label>
                  <label>
                    Amount · USD
                    <input
                      required
                      type="number"
                      min=".01"
                      step=".01"
                      value={x.cents ? x.cents / 100 : ""}
                      onChange={(e) =>
                        setItems(
                          items.map((v, j) =>
                            i === j
                              ? {
                                  ...v,
                                  cents: Math.round(+e.target.value * 100),
                                }
                              : v,
                          ),
                        )
                      }
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setItems(items.filter((_, j) => j !== i))}
                  >
                    Remove line
                  </button>
                </div>
              ))}
              {!!items.length && <b>Total · {money(total)}</b>}
              {!initial && items.length < 40 && (
                <button
                  type="button"
                  onClick={() => setItems([...items, { label: "", cents: 0 }])}
                >
                  + Add quotation item
                </button>
              )}
              <Field
                name="eta"
                label="Estimated arrival"
                optional
                val={offer?.eta}
                hint="15 min"
              />
              <Field
                name="start"
                type="datetime-local"
                label={
                  now
                    ? "Proposed start · CAT (blank for immediate)"
                    : "Proposed start · CAT"
                }
                optional={now}
                val={defaultStart}
              />
              <label>
                Expected duration
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as typeof type)}
                >
                  {kinds.slice(0, 3).map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <Portions
                label="Proposed duration"
                value={duration}
                set={setDuration}
              />
              <Field
                name="deliveryDeadline"
                label="Delivery deadline · CAT"
                type="datetime-local"
                val={localDate(prior.deliveryDeadline)}
                optional
              />
              <Field
                name="revisions"
                label="Revisions"
                type="number"
                min={0}
                max={20}
                val={prior.revisions}
              />
              <Field
                name="materials"
                label="Materials"
                optional
                val={prior.materials}
              />
              <Field
                name="transport"
                label="Transport"
                optional
                val={prior.transport}
              />
              {type === "Project delivery" ? (
                <small>Estimated completion · {durationText(duration)}</small>
              ) : (
                <Field
                  name="delivery"
                  label="Estimated completion"
                  val={offer?.delivery || t.delivery}
                />
              )}
              <Field
                name="scope"
                label="Included services"
                type="area"
                val={offer?.scope || t.scope}
              />
              <Field
                name="conditions"
                optional
                label="Conditions"
                val={d?.conditions}
              />
              <Field
                name="costs"
                optional
                label="Extra costs included in total"
                val={d?.costs}
              />
              <Field
                name="equipment"
                optional
                label="Materials and equipment"
                val={d?.equipment}
              />
              <Field name="note" optional label="Note" />
              <Field name="question" optional label="Question" />
              <Field
                name="valid"
                type="number"
                label="Valid for minutes · capped by job deadline"
                min={1}
                max={5256000}
                val={Math.max(
                  1,
                  Math.ceil((Date.parse(p.expires) - s.now) / minute),
                )}
              />
            </Form>
          )}
          {offer && !offer.agreed && (
            <Action
              path={mine ? "withdraw" : "decline"}
              data={base}
              ask="End this negotiation?"
            >
              {mine ? "Withdraw offer" : "Reject offer"}
            </Action>
          )}
        </>
      )}
    </Sheet>
  );
}
function Radar({ count }: { count: number }) {
  return (
    <div className="qradar" aria-hidden>
      <div className="qsweep" />
      <i />
      <i />
      <i />
      {Array.from({ length: Math.min(count, 10) }, (_, i) => (
        <span
          key={i}
          style={{
            transform:
              "rotate(" +
              (31 + i * 137) +
              "deg) translateY(" +
              (i % 2 ? 69 : 52) +
              "px)",
          }}
        />
      ))}
      <div className="qmark">
        <Logo />
      </div>
    </div>
  );
}
export function QuickJob({ p }: { p: Post }) {
  const { s, act } = useApp(),
    me = s.me!,
    buyer = me.id === p.owner,
    t = p.terms;
  const candidates = s.candidates.filter((x) => x.post === p.id);
  const active = candidates.filter(
    (x) =>
      !["declined", "expired", "closed", "unavailable", "hired"].includes(
        x.state,
      ) &&
      (!x.deadline || Date.parse(x.deadline) > s.now),
  );
  const own = active.find((x) => x.provider === me.id);
  const considering = active.filter(
    (x) => x.considering && Date.parse(x.considering) > s.now,
  ).length;
  const offers = s.offers.filter((x) => x.post === p.id);
  const pending = offers.filter(
    (x) => x.status === "pending" && Date.parse(x.expires) > s.now,
  );
  const [all, expand] = useState(false),
    [sheet, open] = useState<{ view: string; id?: string }>();
  const [online, connect] = useState(navigator.onLine);
  useEffect(() => {
    const change = () => connect(navigator.onLine);
    window.addEventListener("online", change);
    window.addEventListener("offline", change);
    return () => {
      window.removeEventListener("online", change);
      window.removeEventListener("offline", change);
    };
  }, []);
  useEffect(() => {
    if (own && !own.viewed && online)
      void act("quick", { post: p.id, version: p.version, action: "viewed" });
  }, [p.id, own?.viewed, online]);
  const data = { post: p.id, version: p.version };
  const current = p.status === "open" && Date.parse(p.expires) > s.now;
  const search = s.searches.find((x) => x.post === p.id);
  const selected = pending.find((x) => x.id === sheet?.id);
  useEffect(() => {
    if (sheet?.id && !selected) open(undefined);
  }, [selected, sheet]);
  const manage = (status: string, label: string) => (
    <Action
      path="status"
      data={{ id: p.id, version: p.version, status }}
      ask="This ends current offers. Continue?"
    >
      {label}
    </Action>
  );
  function difference(o: Offer, index: number) {
    const prev = offers
      .slice(index + 1)
      .find((x) => x.provider === o.provider && x.version === o.version);
    const prior = prev?.details?.plan || t,
      next = o.details?.plan || t;
    const changes = [
      "start",
      "duration",
      "durationType",
      "deliveryDeadline",
      "materials",
      "transport",
      "revisions",
      "items",
    ].filter(
      (k) =>
        JSON.stringify(prior[k as keyof Terms]) !==
        JSON.stringify(next[k as keyof Terms]),
    );
    if (o.scope !== (prev?.scope || t.scope)) changes.push("scope");
    if (o.delivery !== (prev?.delivery || t.delivery)) changes.push("delivery");
    for (const key of [
      "conditions",
      "costs",
      "note",
      "question",
      "equipment",
    ] as const)
      if ((o.details?.[key] || "") !== (prev?.details?.[key] || ""))
        changes.push(key);
    return (
      <strong>
        {prev ? money(prev.cents) : budget(t)} → {money(o.cents)}{" "}
        {changes.length ? " · Changed " + changes.join(", ") : ""}
      </strong>
    );
  }
  const history = offers.length > 0 && (
    <details className="card">
      <summary>Negotiation history · {offers.length}</summary>
      {offers.map((o, i) => (
        <div key={o.id}>
          {difference(o, i)}
          <TermsCard
            key={o.id}
            o={{ ...o, name: o.author === p.owner ? p.name : o.name }}
            own={o.author === me.id}
          />
        </div>
      ))}
    </details>
  );
  const order = s.orders.find((x) => x.post === p.id);
  return (
    <section className="qpage stack">
      <div className="between">
        <span className="qlabel">
          <Zap /> QUICK JOB
        </span>
        {buyer ? (
          <div className="actions">
            <small>{statusOf(p, s)}</small>
            <OwnerMenu p={p} />
          </div>
        ) : current ? (
          <Timer expires={own?.deadline || p.expires} />
        ) : (
          <span className="pill">{statusOf(p, s)}</span>
        )}
      </div>
      {!online && (
        <p role="status">Offline · Showing your last update. Reconnecting…</p>
      )}
      {buyer && current ? (
        <div className="qhead">
          <h1>
            {active.length ? "Finding professionals" : "No matches right now"}
          </h1>
          {active.length > 0 && online && <Radar count={active.length} />}
          <div className="between">
            <span>
              {t.category} · {t.suburb || t.area}
            </span>
            <Timer expires={p.expires} />
          </div>
          <div className="between">
            <small>Your offer · {t.price}</small>
            <h3>{budget(t)}</h3>
          </div>
          <small>
            {startText(t, date)} · {workText(t)}
          </small>
          <details>
            <summary>Adjust search period</summary>
            <Form
              label="Update search"
              submit={(v) =>
                act("search-window", { ...data, minutes: v.minutes })
              }
            >
              <Field
                type="number"
                name="minutes"
                min={1}
                max={5256000}
                label="Minutes from now"
                val={Math.ceil((Date.parse(p.expires) - s.now) / minute)}
              />
              <small>
                Current offers may expire sooner. Extensions do not renew
                existing quotes.
              </small>
            </Form>
          </details>
          {active.length > 0 ? (
            <div className="qcounts" aria-live="polite">
              {[
                [active.length, "Eligible"],
                [candidates.filter((x) => x.delivered).length, "Delivered"],
                [considering, "Considering"],
                [pending.length, "Offers"],
              ].map(([n, title]) => (
                <div key={title}>
                  <b>{n}</b>
                  <small>{title}</small>
                </div>
              ))}
            </div>
          ) : (
            <div className="stack qempty">
              <p>
                We’ll keep checking until the deadline. Edit your radius,
                budget, start time or required skills to reach other
                professionals.
              </p>
              <Link className="btn" to={"/jobs/" + p.id + "/edit"}>
                Edit or schedule for later
              </Link>
              {search?.watch ? (
                <small>We’ll notify you when someone becomes available.</small>
              ) : (
                <Action path="quick" data={{ ...data, action: "watch" }}>
                  Notify me when available
                </Action>
              )}
              {manage("convert", "Convert to standard job")}
              {manage("draft", "Save as draft")}
            </div>
          )}
        </div>
      ) : (
        <>
          <h1>{t.title}</h1>
          {!buyer && current && own && (
            <small>
              Respond by {date(own.deadline || p.expires)} · Job closes{" "}
              {date(p.expires)}
            </small>
          )}
          {order && (
            <Link className="btn" to={"/orders/" + order.id}>
              Open agreement
            </Link>
          )}
          {!buyer && (
            <p>
              Requested by {p.name} · {p.hires || 0} completed hires
            </p>
          )}
          {own && (
            <div className="qtip">
              <b>{own.reasons.join(" · ")}</b>
              {own.distance != null && (
                <small>Approx. {own.distance} km away</small>
              )}
            </div>
          )}
          <article className="card stack">
            <Brief t={t} />
          </article>
          {buyer &&
            !current &&
            p.status !== "filled" &&
            p.status !== "closed" && (
              <>
                <Link className="btn" to={"/jobs/" + p.id + "/edit"}>
                  Edit and publish
                </Link>
                {manage("convert", "Convert to standard job")}
              </>
            )}
        </>
      )}
      {!buyer && own && current && !pending.length && (
        <div className="card stack">
          {t.cents > 0 &&
            !["Hourly rate", "Daily rate", "Budget range"].includes(
              t.pricing || "",
            ) && (
              <button className="btn" onClick={() => open({ view: "accept" })}>
                Accept offered price
              </button>
            )}
          <button
            className="btn outline"
            onClick={() => open({ view: "counter" })}
          >
            {!t.cents
              ? "Send quotation"
              : t.price === "Fixed"
                ? "Suggest other terms"
                : "Make counteroffer"}
          </button>
          {own.considering ? (
            <small>Considering until {date(own.considering)}</small>
          ) : (
            <Action path="quick" data={{ ...data, action: "considering" }}>
              Considering this job
            </Action>
          )}
          <Action path="pass" data={data} ask="Decline this request?">
            Decline
          </Action>
        </div>
      )}
      {current &&
        pending.slice(0, all ? undefined : 1).map((o) => {
          const mine = o.author === me.id;
          const person = s.people.find((x) => x.id === o.provider),
            ratings = s.reviews.filter((x) => x.subject === o.provider);
          const km = active.find((x) => x.provider === o.provider)?.distance;
          return (
            <article className="card stack qoffer" key={o.id}>
              <div className="between">
                <div>
                  <h3>
                    {buyer ? (
                      <Link to={"/people/" + o.provider}>
                        {person?.name || o.name}
                      </Link>
                    ) : (
                      p.name
                    )}
                  </h3>
                  <small>
                    {[km != null ? "Approx. " + km + " km away" : t.mode, o.eta]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </div>
                {buyer && ratings.length > 0 && (
                  <b>
                    <Star />{" "}
                    {(
                      ratings.reduce((v, r) => v + r.rating, 0) / ratings.length
                    ).toFixed(1)}
                  </b>
                )}
              </div>
              <div className="between">
                <strong>
                  {o.agreed
                    ? "Agreed price"
                    : o.cents !== t.cents
                      ? "Counteroffer"
                      : "Offer"}
                </strong>
                <h2>{money(o.cents)}</h2>
              </div>
              <small>
                {buyer && person && (
                  <>
                    {person.completed} completed jobs ·{" "}
                    {person.response != null
                      ? "Average reply " +
                        (person.response || "under 1") +
                        " min"
                      : "No response history"}
                  </>
                )}
              </small>
              <Extras d={o.details} />
              <small>
                <Clock />{" "}
                {o.agreed
                  ? "Client to confirm hire"
                  : mine
                    ? "Waiting for a response"
                    : "Your response needed"}{" "}
                · Until{" "}
                {new Date(o.expires).toLocaleTimeString("en-GB", {
                  timeZone: "Africa/Harare",
                  hour: "2-digit",
                  minute: "2-digit",
                })}{" "}
                CAT
              </small>
              <div className="actions">
                {!o.agreed && (
                  <button
                    className="btn outline"
                    onClick={() => open({ view: "counter", id: o.id })}
                  >
                    {mine ? "View offer" : "Negotiate"}
                  </button>
                )}
                {buyer && (!mine || o.agreed) && (
                  <button
                    className="btn"
                    onClick={() => open({ view: "hire", id: o.id })}
                  >
                    Review hire
                  </button>
                )}
              </div>
            </article>
          );
        })}
      {pending.length > 1 && (
        <button onClick={() => expand(!all)}>
          {all ? "Show latest" : "View all offers"} · {pending.length}
        </button>
      )}
      {buyer && current && (
        <details className="card">
          <summary>{t.title} · Request details</summary>
          <Brief t={t} />
          <div className="actions">
            <Link to={"/jobs/" + p.id + "/edit"}>Edit requirements</Link>
            {manage("paused", "Pause search")}
          </div>
        </details>
      )}
      {history}
      {buyer && (
        <div className="actions">
          <Link to={"/jobs/" + p.id + "/repost"}>Duplicate as new draft</Link>
          <Action path="saved" data={{ id: p.id }}>
            {s.saved.includes(p.id)
              ? "Unsave request"
              : "Save frequent request"}
          </Action>
        </div>
      )}
      <div className="actions">
        {buyer && (
          <TabDownload
            path={"exports/" + p.id}
            filename={"Basqo-" + p.id + ".pdf"}
          >
            Download brief
          </TabDownload>
        )}
        <ReportForm subject={p.id} />
      </div>
      {sheet?.id && selected === undefined && (
        <small role="status">
          This offer changed. Review the latest terms.
        </small>
      )}
      {current && sheet && (!sheet.id || selected) && (
        <Negotiation
          p={p}
          view={sheet.view}
          offer={selected}
          close={() => open(undefined)}
        />
      )}
    </section>
  );
}
export function LiveNotices() {
  const { s } = useApp(),
    seen = useRef<string | undefined>(undefined),
    me = s.me!;
  useEffect(() => {
    for (const c of s.candidates.filter(
      (x) => x.provider === me.id && x.state === "notified" && !x.delivered,
    )) {
      const p = s.posts.find((x) => x.id === c.post && x.status === "open");
      if (p && location.pathname !== "/jobs/" + p.id)
        void api("quick", {
          post: p.id,
          version: p.version,
          action: "delivered",
        }).catch(() => {});
    }
    const latest = s.notices[0];
    if (
      seen.current !== undefined &&
      latest &&
      !latest.seen &&
      seen.current !== latest.id
    ) {
      if (s.preferences?.buzz) navigator.vibrate?.(120);
      if (s.preferences?.chime) chime();
    }
    seen.current = latest?.id || "";
  }, [s]);
  return null;
}
let audio: AudioContext | undefined;
function chime() {
  try {
    audio ??= new AudioContext();
    const sound = audio.createOscillator(),
      volume = audio.createGain();
    sound.frequency.value = 740;
    volume.gain.value = 0.04;
    volume.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.25);
    sound.connect(volume).connect(audio.destination);
    sound.start();
    sound.stop(audio.currentTime + 0.26);
  } catch {
    return;
  }
}
export function AlertSettings() {
  const { s, act } = useApp(),
    [message, set] = useState("");
  async function push(enable: boolean) {
    try {
      const sw = await navigator.serviceWorker.ready;
      if (enable) {
        const key = Uint8Array.from(
          atob(s.pushKey!.replaceAll("-", "+").replaceAll("_", "/")),
          (v) => v.charCodeAt(0),
        );
        const sub = await sw.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: key,
        });
        if (await act("push", sub.toJSON() as Record<string, unknown>))
          set("Background alerts on.");
      } else {
        const sub = await sw.pushManager.getSubscription();
        if (sub && (await act("push", { remove: sub.endpoint })))
          await sub.unsubscribe();
        set("Background alerts off.");
      }
    } catch {
      set("Could not change alerts. Check device permissions.");
    }
  }
  return (
    <details className="card">
      <summary>Notification preferences</summary>
      <p>
        In-app activity stays in your inbox. Optional alerts on this device
        contain no job details.
      </p>
      {["chime", "buzz"].map((k) => (
        <label className="qday" key={k}>
          <input
            type="checkbox"
            checked={
              k === "chime" ? !!s.preferences?.chime : !!s.preferences?.buzz
            }
            onChange={(e) => {
              void act("preferences", {
                chime: false,
                buzz: false,
                ...s.preferences,
                [k]: e.target.checked,
              });
              if (e.target.checked && k === "chime") chime();
            }}
          />
          {k === "chime" ? "Sound" : "Vibration"}
        </label>
      ))}
      {s.pushKey && "PushManager" in window && (
        <div className="actions">
          <button onClick={() => void push(true)}>
            Enable background alerts
          </button>
          <button onClick={() => void push(false)}>Disable alerts</button>
        </div>
      )}
      <small>{message}</small>
    </details>
  );
}
