import { useEffect, useState, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Check, Sparkles, Zap, ChevronLeft } from "lucide-react";
import { useApp, api, localDate, iso } from "./main";
import { Location, Brief, images } from "./QuickJobs";
import { type Post, type Terms, date, categories } from "./shared";
import { suggest, type Point } from "./quick";
import { SkillPicker } from "./skills";
import { skillText, skillList } from "./catalogue";
import { templates, towns } from "./briefs";
import {
  windowFor,
  closingLimit,
  minute,
  stamp,
  starts,
  fixed,
  kinds,
  frequencies,
  pricing,
  durationText,
  type Milestone,
} from "./schedule";
import "./wizard.css";
const windows = [5, 10, 15, 30, 60, 180, 360, 720, 1440, 2880, 4320, 10080];
const durations = [15, 30, 60, 120, 240, 480, 2880, 4320, 10080, 20160, 43200];
const short = (n: number) =>
  n === 1440 ? "24 hours" : n < 60 ? n + " min" : durationText(n);
const durationName = (n: number) =>
  (
    ({
      240: "Half day · 4 hours",
      480: "Full day · 8 hours",
      10080: "1 week",
      20160: "2 weeks",
      43200: "1 month · 30 days",
    }) as Record<number, string>
  )[n] || short(n);
const urgencies = ["ASAP", "Today", "Scheduled", "Flexible"];
const help = [
  "I need someone as soon as possible.",
  "I need someone today.",
  "I know when I need the service.",
  "I want to compare suitable professionals.",
];
const maxMinutes = 5256000;
export function Portions({
  value,
  set,
  label,
}: {
  value: number;
  set: (v: number) => void;
  label: string;
}) {
  const parts = [
    Math.floor(value / 1440),
    Math.floor((value % 1440) / 60),
    value % 60,
  ];
  return (
    <div role="group" aria-label={label} className="parts">
      {["Days", "Hours", "Minutes"].map((k, i) => (
        <label key={k}>
          {k}
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={[3650, 23, 59][i]}
            onFocus={(e) => e.target.select()}
            value={String(parts[i]).padStart(2, "0")}
            onChange={(e) => {
              const v = Math.max(
                0,
                Math.min([3650, 23, 59][i], Math.floor(+e.target.value)),
              );
              set(value + (v - parts[i]) * [1440, 60, 1][i]);
            }}
          />
        </label>
      ))}
    </div>
  );
}
function Choices<T extends string>({
  options,
  value,
  pick,
  label,
}: {
  options: readonly T[];
  value: string;
  pick: (v: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="timeChoices">
      {options.map((x) => (
        <button
          type="button"
          key={x}
          aria-pressed={value === x}
          onClick={() => pick(x)}
        >
          {x}
          {value === x && <Check />}
        </button>
      ))}
    </div>
  );
}
function initial(post: Post | undefined, area: string, point?: Point) {
  const t = post?.terms;
  return {
    step: 1,
    title: t?.title || "",
    scope: t?.scope || "",
    category: t?.category || "Other",
    skills: t?.skills || "",
    preferred: t?.preferred || "",
    mode: t?.mode || "On-site",
    area: t?.area || area,
    suburb: t?.suburb || "",
    point,
    radius: t?.radius || 25,
    photos: post?.id ? t?.photos || [] : [],
    experience: t?.experience || 0,
    qualification: t?.qualification || "",
    answers: t?.answers || ({} as Record<string, string>),
    urgency: t?.urgency || "ASAP",
    startMode: t?.startMode || (t?.start ? fixed : starts[0]),
    start: localDate(t?.start),
    responseMinutes: t?.responseMinutes || 15,
    custom: false,
    duration: t?.duration ?? 60,
    durationType: t?.durationType || kinds[0],
    customDuration: false,
    deliveryMinutes: t?.deliveryMinutes || 0,
    deliveryDeadline: localDate(t?.deliveryDeadline),
    frequency: t?.frequency || frequencies[0],
    interval: t?.interval || 2,
    visits: t?.visits && t.visits > 1 ? t.visits : 4,
    pricing: t?.pricing || pricing[0],
    price: t?.price || "Negotiable",
    cents: t?.cents ? String(t.cents / 100) : "",
    upper: t?.upper ? String(t.upper / 100) : "",
    materials: t?.materials || "",
    transport: t?.transport || "",
    inspection: t?.inspection || false,
    revisions: t?.revisions ?? 0,
    exclusions: t?.exclusions || "",
    flexibility: t?.flexibility || "",
    instructions: t?.instructions || "",
    milestones: (t?.milestones || []).map((m) => ({
      ...m,
      due: localDate(m.due),
    })),
    rehire: new URLSearchParams(location.search).get("rehire") || undefined,
    version: post?.version,
  };
}
type Draft = ReturnType<typeof initial>;
export function QuickEditor({ post, copy }: { post?: Post; copy?: string }) {
  const { s, act, busy, error } = useApp(),
    go = useNavigate(),
    draftSlot = new URLSearchParams(location.search).get("draft") || undefined,
    draftId = useRef<string | undefined>(undefined),
    slot = draftSlot
      ? "quick-draft/draft-" + draftSlot
      : "quick-draft/" + (copy ? "copy-" + copy : post?.id || "new");
  const [d, set] = useState(() =>
    initial(
      post,
      s.me?.client?.area || "",
      s.searches.find((x) => x.post === post?.id)?.point,
    ),
  );
  const [ready, init] = useState(false),
    [connection, status] = useState("Loading draft…"),
    [online, connect] = useState(navigator.onLine),
    [loading, wait] = useState(false),
    [invalid, validate] = useState(false),
    [assistant, show] = useState(false),
    [brief, edit] = useState(""),
    [ideas, setIdeas] = useState<string[]>([]),
    [revision, reset] = useState(0),
    [photoError, warn] = useState("");
  const dirty = useRef(false),
    queue = useRef(Promise.resolve(true)),
    publishing = useRef(false);
  const patch = (p: Partial<Draft>) => {
    dirty.current = true;
    set((v) => ({ ...v, ...p }));
  };
  const put = <K extends keyof Draft>(key: K, v: Draft[K]) =>
    patch({ [key]: v });
  const template =
    templates[
      /plumb|pipe|leak/i.test(d.skills + " " + d.scope + " " + d.title) &&
      d.category === "Home repairs"
        ? "Plumbing"
        : d.category
    ];
  const tip = suggest(d.scope + " " + d.title);
  function category(name: string) {
    const option = templates[name];
    return {
      category: name,
      ...(option
        ? {
            duration: option.duration,
            durationType: option.project ? kinds[2] : kinds[0],
            mode:
              option.project &&
              name !== "Building & finishing" &&
              name !== "Home repairs"
                ? "Remote"
                : "On-site",
          }
        : {}),
    };
  }
  function improve() {
    if (!template && tip.category && d.category === "Other")
      patch(category(tip.category));
    const chosen = template || templates[tip.category || ""];
    edit(
      (chosen?.lead ||
        "I’m looking for a professional to help with the following request.") +
        "\n" +
        d.scope.trim(),
    );
    setIdeas(
      chosen?.ideas || ["Timeline", "Required materials", "Expected outcome"],
    );
    show(true);
  }
  function save() {
    const state = d;
    if (!navigator.onLine) {
      status("Offline · Keep this tab open");
      return Promise.resolve(false);
    }
    status("Saving…");
    queue.current = queue.current.then(async () => {
      try {
        draftId.current = (
          await api(slot, { payload: state, draftId: draftId.current })
        ).draft_id;
        status("Draft saved");
        return true;
      } catch {
        status("Save failed");
        return false;
      }
    });
    return queue.current;
  }
  useEffect(() => {
    let live = true;
    api(slot)
      .then((r) => {
        if (!live) return;
        draftId.current = r.draft_id;
        if (r.payload && r.payload.version === post?.version) {
          set((v) => ({
            ...v,
            ...r.payload,
            rehire: v.rehire || r.payload.rehire,
          }));
          status("Draft restored");
        } else {
          if (copy) dirty.current = true;
          status(copy ? "New copy" : "Online");
        }

        init(true);
      })
      .catch(() => {
        if (live) status("Unable to load draft");
      });
    return () => {
      live = false;
    };
  }, [slot]);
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
    if (!online || !ready || !dirty.current) return;
    const timer = setTimeout(() => {
      if (!publishing.current) void save();
    }, 850);
    return () => clearTimeout(timer);
  }, [ready, d, online]);
  const [elapsed, tick] = useState(0);
  useEffect(() => {
    const origin = performance.now();
    tick(0);
    const timer = setInterval(() => tick(performance.now() - origin), 10000);
    return () => clearInterval(timer);
  }, [s.now]);
  const now = s.now + elapsed;
  const start = d.startMode === fixed ? iso(d.start) : "";
  const bounds = windowFor(d.startMode, now, start);
  const deadline = iso(d.deliveryDeadline);
  const max = closingLimit(
    d.startMode,
    bounds.latest,
    now,
    Date.parse(deadline),
  );
  const limit = Math.min(max, maxMinutes);
  const recurring = d.frequency !== "Once",
    project = d.durationType === kinds[2],
    unknown = d.durationType === kinds[3];
  const priceFree =
    d.pricing === "Request quotations" || d.pricing === "Open to negotiation";
  function chooseMode(m: Draft["startMode"]) {
    const i =
      m === fixed
        ? 2
        : m === "Flexible"
          ? 3
          : m === "Today"
            ? 1
            : m === "Tomorrow" || m === "This week"
              ? 2
              : 0;
    const b = windowFor(m, now, iso(d.start));
    const n = Math.min(
      [15, 180, 1440, 2880][i],
      closingLimit(m, b.latest, now),
    );
    patch({
      urgency: urgencies[i],
      startMode: m,
      responseMinutes: n > 0 ? n : 15,
      custom: !windows.includes(n),
    });
  }
  const problems: Record<string, [number, string]> = {};
  const check = (bad: unknown, step: number, k: string, msg: string) => {
    if (bad) problems[k] = [step, msg];
  };
  check(!d.title.trim(), 1, "title", "Give your request a short title.");
  check(!d.scope.trim(), 1, "scope", "Describe the work you need.");
  check(
    d.experience < 0 || d.experience > 9999 || !Number.isInteger(d.experience),
    1,
    "experience",
    "Enter 0–9,999 completed jobs.",
  );
  check(
    !d.skills.trim() || d.skills.length > 1000 || d.preferred.length > 1000,
    1,
    "skills",
    "Add a required skill and keep each list under 1,000 characters.",
  );
  check(
    d.mode === "On-site" && !d.area.trim(),
    2,
    "area",
    "Enter a town, rural area or province.",
  );
  check(
    d.mode === "On-site" && (d.radius < 1 || d.radius > 500),
    2,
    "radius",
    "Choose a radius from 1 to 500 km.",
  );
  check(
    d.startMode === fixed && !(bounds.earliest > now + minute),
    2,
    "start",
    "Pick a future time with room for matching.",
  );
  check(
    !d.responseMinutes || d.responseMinutes > limit,
    2,
    "window",
    limit < 1
      ? "Choose a later start or delivery."
      : d.responseMinutes > limit
        ? "Close earlier to allow time before the start or delivery."
        : "Choose at least one minute.",
  );
  check(
    !unknown && (!d.duration || d.duration > maxMinutes),
    2,
    "duration",
    "Enter a positive duration up to 3,650 days.",
  );
  check(
    deadline &&
      Date.parse(deadline) <=
        bounds.earliest +
          (d.durationType === "Appointment" ? d.duration * minute : 0),
    2,
    "deadline",
    "Choose a deadline after the work.",
  );
  check(
    recurring &&
      (d.startMode !== fixed ||
        d.durationType !== "Appointment" ||
        !Number.isInteger(d.visits) ||
        !Number.isInteger(d.interval) ||
        d.visits < 2 ||
        d.visits > 104 ||
        d.interval < 1 ||
        d.interval > 365),
    2,
    "repeat",
    "Choose a scheduled appointment with 2–104 visits. Custom intervals can be 1–365 days.",
  );
  check(
    (!priceFree && !(+d.cents > 0)) || +d.cents < 0 || +d.cents > 1000000,
    3,
    "cents",
    "Enter a positive USD amount up to 1,000,000.",
  );
  check(
    d.pricing === "Budget range" && (+d.upper < +d.cents || +d.upper > 1000000),
    3,
    "upper",
    "Enter a maximum at least as high as your minimum.",
  );
  check(
    d.milestones.some(
      (m) =>
        !m.title.trim() ||
        !m.deliverables.trim() ||
        !m.due ||
        Date.parse(iso(m.due)) < bounds.earliest ||
        (deadline && iso(m.due) > deadline),
    ),
    3,
    "steps",
    "Add a title, deliverables and a valid due date for every milestone.",
  );
  check(
    d.revisions < 0 || d.revisions > 20 || !Number.isInteger(d.revisions),
    3,
    "revisions",
    "Include 0–20 revisions.",
  );
  const alert = (k: string) =>
    invalid && problems[k] ? (
      <small className="problem" role="alert">
        {problems[k][1]}
      </small>
    ) : null;
  function goto(step: number) {
    validate(false);
    put("step", step);
    window.scrollTo(0, 0);
  }
  const payload = {
    ...d,
    kind: "quick",
    id: post?.id || undefined,
    copy,
    radius: d.mode === "Remote" ? 25 : d.radius,
    point: d.mode === "Remote" ? undefined : d.point,
    area: d.mode === "Remote" ? "Nationwide" : d.area.trim(),
    suburb: d.mode === "Remote" ? "" : d.suburb,
    start,
    responseMinutes: d.responseMinutes,
    duration: unknown ? 0 : d.duration,
    deliveryDeadline: deadline,
    deliveryMinutes: project ? d.duration : d.deliveryMinutes,
    delivery: project
      ? durationText(d.duration)
      : d.deliveryMinutes
        ? durationText(d.deliveryMinutes) + " after work"
        : deadline
          ? date(deadline)
          : "At completion",
    cents: d.pricing === "Request quotations" ? 0 : +d.cents,
    upper: d.pricing === "Budget range" ? Math.round(+d.upper * 100) : 0,
    price: d.pricing === pricing[0] ? d.price : "Negotiable",
    milestones: d.milestones.map((m) => ({ ...m, due: iso(m.due) })),
    visits: recurring ? d.visits : 1,
    answers: Object.fromEntries(
      Object.entries(d.answers).filter(
        ([k, v]) => v.trim() && template?.questions.includes(k),
      ),
    ),
  };
  async function next() {
    const first = Object.values(problems).find(([i]) => i <= d.step);
    if (first) {
      if (first[0] !== d.step) put("step", first[0]);
      validate(true);
      requestAnimationFrame(() =>
        document
          .querySelector(".wizard .problem")
          ?.scrollIntoView({ block: "center" }),
      );
      return;
    }
    if (d.step < 4) return goto(d.step + 1);
    publishing.current = true;
    await queue.current;
    if (
      !(await act(
        "jobs",
        { ...payload, draftSlot, draftId: draftId.current },
        "/jobs/:id",
      ))
    ) {
      publishing.current = false;
      requestAnimationFrame(() =>
        document
          .querySelector(".wizard .problem")
          ?.scrollIntoView({ block: "center" }),
      );
    }
  }
  function field(key: keyof Draft, label: string, type = "text", max = 160) {
    return (
      <label>
        {label}
        <input
          name={key}
          type={type}
          maxLength={max}
          step={
            type === "number"
              ? key === "cents" || key === "upper"
                ? 0.01
                : 1
              : undefined
          }
          value={String(d[key] ?? "")}
          onChange={(e) =>
            put(
              key,
              typeof d[key] === "number" ? +e.target.value : e.target.value,
            )
          }
        />
        {alert(key)}
      </label>
    );
  }
  function stepChange(i: number, x: Partial<Milestone>) {
    put(
      "milestones",
      d.milestones.map((m, j) => (i === j ? { ...m, ...x } : m)),
    );
  }
  if (!ready)
    return (
      <section className="card stack">
        {connection}
        {connection.startsWith("Unable") && (
          <button onClick={() => location.reload()}>Retry</button>
        )}
      </section>
    );
  const summary = (
    <div className="scheduleReview">
      {[
        ["Search period", durationText(d.responseMinutes)],
        ["Closes around", date(stamp(now + d.responseMinutes * minute))],
        [
          project ? "Project duration" : d.durationType,
          unknown ? "—" : durationText(d.duration),
        ],
        ["Working mode", d.mode],
        ["Start", start ? date(start) : d.startMode],
      ].map(([a, b]) => (
        <div className="between" key={a}>
          <small>{a}</small>
          <b>{b}</b>
        </div>
      ))}
    </div>
  );
  return (
    <section className="wizard stack">
      <div className="between">
        <span className="qlabel">
          <Zap /> QUICK JOB
        </span>
        <b>Step {d.step}/4</b>
      </div>
      <div
        className="meter"
        role="progressbar"
        aria-label="Quick Job"
        aria-valuenow={d.step}
        aria-valuemax={4}
      >
        <i style={{ width: d.step * 25 + "%" }} />
      </div>
      <div className="between">
        <small role="status">
          {!online ? "Offline · Keep this tab open" : connection}
        </small>
        {connection === "Save failed" && <button onClick={save}>Retry</button>}
        <button
          disabled={loading || busy || !online}
          onClick={async () => {
            publishing.current = true;
            wait(true);
            if (await save()) go("/client/quick-jobs");
            else {
              wait(false);
              publishing.current = false;
            }
          }}
        >
          Save and exit
        </button>
      </div>
      <div className="card stack" key={d.step}>
        <h1>
          {
            [
              "What do you need?",
              "Where and when?",
              "Budget and conditions",
              "Review and publish",
            ][d.step - 1]
          }
        </h1>
        {d.step === 1 && (
          <>
            {field("title", "Job title")}
            <label>
              Description and deliverables
              <textarea
                name="scope"
                placeholder="What should the professional do?"
                maxLength={6000}
                value={d.scope}
                onChange={(e) => put("scope", e.target.value)}
              />
              {alert("scope")}
            </label>
            <button className="assist" onClick={improve}>
              <Sparkles /> Improve my request
            </button>
            {assistant && (
              <div className="stack qtip">
                <small>
                  Editable suggestion · Only include details you confirm.
                </small>
                <label>
                  Proposed brief
                  <textarea
                    value={brief}
                    onChange={(e) => edit(e.target.value)}
                  />
                </label>
                {ideas.map((v, i) => (
                  <div className="actions" key={i}>
                    <input
                      aria-label="Edit suggestion"
                      value={v}
                      onChange={(e) =>
                        setIdeas(
                          ideas.map((x, j) => (j === i ? e.target.value : x)),
                        )
                      }
                    />
                    <button
                      onClick={() => {
                        edit(brief + "\n• " + v);
                        setIdeas(ideas.filter((_, j) => j !== i));
                      }}
                    >
                      Include
                    </button>
                    <button
                      onClick={() => setIdeas(ideas.filter((_, j) => j !== i))}
                    >
                      Dismiss
                    </button>
                  </div>
                ))}
                <div className="actions">
                  <button
                    onClick={() => {
                      put("scope", brief.slice(0, 6000));
                      show(false);
                    }}
                  >
                    Use brief
                  </button>
                  <button onClick={() => show(false)}>Keep original</button>
                </div>
              </div>
            )}
            {tip.skills.length > 0 && (
              <div className="qtip stack">
                <small>
                  {[tip.category, ...tip.skills, tip.town]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
                <button
                  onClick={() => {
                    patch({
                      ...category(tip.category || d.category),
                      skills: skillText(d.skills + "," + tip.skills[0]),
                      preferred: skillText(
                        [d.preferred, ...tip.skills.slice(1)].join(","),
                      ),
                      area: tip.town || d.area,
                      suburb: tip.suburb || d.suburb,
                      ...(tip.town ? { point: undefined } : {}),
                      ...(tip.mode ? { mode: tip.mode } : {}),
                      ...(/plumb/i.test(tip.skills[0])
                        ? { duration: 120, durationType: kinds[0] }
                        : {}),
                    });
                    reset(revision + 1);
                  }}
                >
                  Use suggestions
                </button>
              </div>
            )}
            <label>
              Category
              <select
                value={d.category}
                onChange={(e) => patch(category(e.target.value))}
              >
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            {template && (
              <details open={assistant}>
                <summary>Details for {d.category} · optional</summary>
                <div className="stack">
                  {template.questions.map((k) => (
                    <label key={k}>
                      {k}
                      <input
                        value={d.answers[k] || ""}
                        maxLength={500}
                        onChange={(e) =>
                          put("answers", { ...d.answers, [k]: e.target.value })
                        }
                      />
                    </label>
                  ))}
                </div>
              </details>
            )}
            <SkillPicker
              key={"r" + revision}
              initial={d.skills}
              label="Required skills"
              category={d.category}
              required
              onChange={(v) => put("skills", v)}
            />
            {alert("skills")}
            {skillList(d.skills).length > 1 && (
              <small>
                Every required skill narrows your shortlist. Move optional
                skills to preferred to reach more people.
              </small>
            )}
            <SkillPicker
              key={"p" + revision}
              initial={d.preferred}
              label="Preferred skills"
              category={d.category}
              preferred={
                d.category === "Web & tech"
                  ? "Responsive design, React, WordPress, SEO, UI/UX design"
                  : ""
              }
              onChange={(v) => put("preferred", v)}
            />
            <details open={!!problems.experience}>
              <summary>Experience and qualifications</summary>
              {field("experience", "Minimum completed jobs", "number")}
              {field("qualification", "Required qualification")}
            </details>
            {!s.privateStage && (
              <label>
                Reference photos · optional
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  onChange={async (e) => {
                    const files = Array.from(e.target.files || []);
                    warn("");
                    wait(true);
                    try {
                      if (files.length > 3) throw Error();
                      put(
                        "photos",
                        await Promise.all(
                          files.map(async (file) => {
                            const img = await createImageBitmap(file),
                              canvas = document.createElement("canvas"),
                              scale = Math.min(
                                (document.documentElement.dataset.low
                                  ? 640
                                  : 1024) / Math.max(img.width, img.height),
                                1,
                              );
                            canvas.width = img.width * scale;
                            canvas.height = img.height * scale;
                            canvas
                              .getContext("2d")!
                              .drawImage(
                                img,
                                0,
                                0,
                                canvas.width,
                                canvas.height,
                              );
                            img.close();
                            const data = canvas
                              .toDataURL("image/jpeg", 0.72)
                              .split(",")[1];
                            if (data.length > 900000) throw Error();
                            return data;
                          }),
                        ),
                      );
                    } catch {
                      warn(
                        "Choose up to three smaller JPEG, PNG or WebP photos.",
                      );
                    } finally {
                      wait(false);
                    }
                  }}
                />
                {photoError}
              </label>
            )}
            {!!d.photos.length && (
              <>
                {images(d.photos)}
                <button onClick={() => put("photos", [])}>Remove photos</button>
              </>
            )}
          </>
        )}
        {d.step === 2 && (
          <>
            <Choices
              label="Working mode"
              value={d.mode}
              pick={(v) => put("mode", v)}
              options={["Remote", "On-site"]}
            />
            {d.mode === "On-site" ? (
              <>
                <div className="two">
                  <label>
                    Town or rural area
                    <input
                      list="towns"
                      name="area"
                      maxLength={160}
                      value={d.area}
                      onChange={(e) =>
                        patch({ area: e.target.value, point: undefined })
                      }
                    />
                    <datalist id="towns">
                      {towns.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </datalist>
                    {alert("area")}
                  </label>
                  {field("suburb", "Suburb or district")}
                </div>
                <details>
                  <summary>Location and radius · optional</summary>
                  {field("radius", "Search radius · km", "number")}
                  <Location value={d.point} update={(v) => put("point", v)} />
                </details>
              </>
            ) : (
              <small>
                Nationwide · Match with professionals across Zimbabwe.
              </small>
            )}
            <h3>Urgency</h3>
            <Choices
              label="Urgency"
              value={d.urgency}
              options={urgencies}
              pick={(v) =>
                chooseMode(
                  ([starts[0], starts[4], fixed, starts[8]] as const)[
                    urgencies.indexOf(v)
                  ],
                )
              }
            />
            <small>{help[urgencies.indexOf(d.urgency)]}</small>
            <h3>When do you need the work to start?</h3>
            <Choices
              label="Start"
              options={starts}
              value={d.startMode}
              pick={chooseMode}
            />
            {d.startMode === fixed &&
              field("start", "Start · CAT", "datetime-local")}
            {d.startMode === "Flexible" && (
              <small>
                Professionals can propose their earliest available start.
              </small>
            )}
            <h3>How long should we look for a professional?</h3>
            <Choices
              label="Search period"
              options={[...windows.map(short), "Custom deadline"]}
              value={
                d.custom || !windows.includes(d.responseMinutes)
                  ? "Custom deadline"
                  : short(d.responseMinutes)
              }
              pick={(v) =>
                patch({
                  custom: v === "Custom deadline",
                  responseMinutes:
                    windows.find((n) => short(n) === v) || d.responseMinutes,
                })
              }
            />
            {(d.custom || !windows.includes(d.responseMinutes)) && (
              <Portions
                label="Search duration"
                value={d.responseMinutes}
                set={(v) => put("responseMinutes", v)}
              />
            )}
            {d.responseMinutes > limit && limit > 0 ? (
              <div className="qtip" role="status">
                Close before the start or delivery.{" "}
                <button onClick={() => put("responseMinutes", limit)}>
                  Use {durationText(limit)}
                </button>
              </div>
            ) : (
              <small>
                Closes around {date(stamp(now + d.responseMinutes * minute))} ·
                Calculated at publication
              </small>
            )}
            {alert("window")}
            <h3>How long will the work take?</h3>
            <Choices
              label="Work type"
              value={d.durationType}
              options={kinds}
              pick={(v) => patch({ durationType: v, deliveryMinutes: 0 })}
            />
            {!unknown && (
              <>
                <select
                  aria-label="Duration presets"
                  value={
                    d.customDuration || !durations.includes(d.duration)
                      ? "Custom duration"
                      : durationName(d.duration)
                  }
                  onChange={(e) =>
                    patch({
                      customDuration: e.target.value === "Custom duration",
                      duration:
                        durations.find(
                          (n) => durationName(n) === e.target.value,
                        ) || d.duration,
                    })
                  }
                >
                  {[...durations.map(durationName), "Custom duration"].map(
                    (x) => (
                      <option key={x}>{x}</option>
                    ),
                  )}
                </select>
                <Portions
                  label="Work duration"
                  value={d.duration}
                  set={(v) => patch({ duration: v, customDuration: true })}
                />
                <strong>{durationText(d.duration)}</strong>
                {alert("duration")}
              </>
            )}
            <details open={!!problems.deadline}>
              <summary>
                Delivery {project ? "deadline" : "period and deadline"} ·
                optional
              </summary>
              {!project && (
                <Portions
                  label="Delivery period"
                  value={d.deliveryMinutes}
                  set={(v) => put("deliveryMinutes", v)}
                />
              )}
              {field("deliveryDeadline", "Deliver by · CAT", "datetime-local")}
              {alert("deadline")}
            </details>
            <label>
              Repeat service
              <select
                value={d.frequency}
                onChange={(e) => {
                  const f = e.target.value as Draft["frequency"];
                  if (f !== "Once") {
                    if (d.startMode !== fixed) chooseMode(fixed);
                    put("durationType", kinds[0]);
                  }
                  put("frequency", f);
                }}
              >
                {frequencies.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            {recurring && (
              <>
                {field("visits", "Number of appointments", "number")}
                {d.frequency === "Custom" &&
                  field("interval", "Days between appointments", "number")}
                <small>
                  Both parties approve the series together. No automatic
                  charges.
                </small>
                {alert("repeat")}
              </>
            )}
            {summary}
          </>
        )}
        {d.step === 3 && (
          <>
            <label>
              Pricing method
              <select
                value={d.pricing}
                onChange={(e) =>
                  put("pricing", e.target.value as Draft["pricing"])
                }
              >
                {pricing.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            {d.pricing !== "Request quotations" &&
              field(
                "cents",
                (d.pricing === "Budget range"
                  ? "Minimum"
                  : d.pricing === "Hourly rate"
                    ? "Per hour"
                    : d.pricing === "Daily rate"
                      ? "Per day"
                      : "Your offer") +
                  (priceFree ? " · optional" : "") +
                  " · USD",
                "number",
              )}
            {d.pricing === "Budget range" &&
              field("upper", "Maximum · USD", "number")}
            {d.pricing === pricing[0] && (
              <Choices
                label="Price flexibility"
                value={d.price}
                options={["Fixed", "Negotiable"]}
                pick={(v) => put("price", v)}
              />
            )}
            <small>
              Both sides will confirm one total for the full scope
              {recurring ? ", including every visit" : ""} before hiring.
            </small>
            <Choices
              label="Materials"
              value={d.materials}
              options={[
                "Labour only",
                "Materials included",
                "Materials excluded",
              ]}
              pick={(v) => put("materials", v === d.materials ? "" : v)}
            />
            <Choices
              label="Transport"
              value={d.transport}
              options={["Transport included", "Transport excluded"]}
              pick={(v) => put("transport", v === d.transport ? "" : v)}
            />
            <label className="qday">
              <input
                type="checkbox"
                checked={d.inspection}
                onChange={(e) => put("inspection", e.target.checked)}
              />
              Site inspection required
            </label>
            {field("instructions", "Additional notes · optional", "text", 1000)}
            <details open={!!problems.revisions}>
              <summary>Scope and revisions</summary>
              {field("revisions", "Included revisions", "number")}
              {field("exclusions", "Exclusions")}
              {field("flexibility", "Timing flexibility")}
            </details>
            {d.milestones.map((m, i) => (
              <div className="qtip stack" key={i}>
                <div className="between">
                  <b>Milestone {i + 1}</b>
                  <button
                    onClick={() =>
                      put(
                        "milestones",
                        d.milestones.filter((_, j) => j !== i),
                      )
                    }
                  >
                    Remove
                  </button>
                </div>
                {(
                  [
                    "title",
                    "description",
                    "due",
                    "deliverables",
                    "value",
                  ] as const
                ).map((k, j) => (
                  <label key={k}>
                    {
                      [
                        "Title",
                        "Description",
                        "Due · CAT",
                        "Deliverables",
                        "Value · USD (optional)",
                      ][j]
                    }
                    <input
                      type={
                        k === "value"
                          ? "number"
                          : k === "due"
                            ? "datetime-local"
                            : "text"
                      }
                      maxLength={k === "title" ? 160 : 1000}
                      min={k === "value" ? 0 : undefined}
                      step={k === "value" ? 0.01 : undefined}
                      value={
                        k === "value"
                          ? m.value === undefined
                            ? ""
                            : m.value / 100
                          : m[k]
                      }
                      onChange={(e) =>
                        stepChange(i, {
                          [k]:
                            k === "value"
                              ? e.target.value
                                ? Math.round(+e.target.value * 100)
                                : undefined
                              : e.target.value,
                        })
                      }
                    />
                  </label>
                ))}
              </div>
            ))}
            {alert("steps")}
            {d.milestones.length < 40 && (
              <button
                onClick={() =>
                  put("milestones", [
                    ...d.milestones,
                    { title: "", description: "", due: "", deliverables: "" },
                  ])
                }
              >
                + Add project milestone
              </button>
            )}
          </>
        )}
        {d.step === 4 && (
          <>
            <h3>{d.title}</h3>
            {summary}
            <Brief
              t={
                { ...payload, cents: Math.round(payload.cents * 100) } as Terms
              }
            />
            {d.rehire && (
              <small>
                Inviting the previous provider first if eligible. Other matching
                providers can also respond.
              </small>
            )}
            <div className="timeChoices">
              {["Request", "Schedule", "Budget"].map((v, i) => (
                <button key={v} onClick={() => goto(i + 1)}>
                  Edit {v.toLowerCase()}
                </button>
              ))}
            </div>
            {error && (
              <small className="problem" role="alert">
                {error}
              </small>
            )}
          </>
        )}
        <div className="between wizardNav">
          {d.step > 1 ? (
            <button onClick={() => goto(d.step - 1)}>
              <ChevronLeft /> Back
            </button>
          ) : (
            <Link to="/client/quick-jobs">Back</Link>
          )}
          <button
            className="btn"
            disabled={busy || loading || (!online && d.step === 4)}
            onClick={next}
          >
            {loading || busy
              ? "Saving…"
              : d.step === 3
                ? "Review request"
                : d.step === 4
                  ? "Find professionals"
                  : "Continue"}{" "}
            <ArrowRight />
          </button>
        </div>
      </div>
    </section>
  );
}
