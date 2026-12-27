import { SkillPicker } from "./skills";
import { useEffect, useState, type ReactNode, type FormEvent } from "react";
import {
  ArrowRight,
  ArrowLeft,
  BriefcaseBusiness,
  Building2,
  Check,
  ChevronRight,
  LockKeyhole,
  Search,
  UserRound,
  Mail,
  Smartphone,
  Eye,
  EyeOff,
} from "lucide-react";
import { Link, Navigate, useLocation } from "react-router-dom";
import {
  categories,
  permanentNotice,
  duplicateNotice,
  allowedReturn,
  homeFor,
  wrongPortal,
  type Side,
  type Profile,
} from "./shared";
import { useApp, Page } from "./main";
const label = (side: Side) => (side === "client" ? "Client" : "Provider");
const copy = (side: Side) =>
  side === "client"
    ? "Find professionals, request services and hire skilled people."
    : "Showcase your skills, receive opportunities and grow your business.";
const title = (side: Side) =>
  side === "client" ? "I need a service" : "I offer services";
export function route(side: Side, path: string, next?: string) {
  const dest = allowedReturn(side, next);
  return (
    "/" + path + "/" + side + (dest ? "?next=" + encodeURIComponent(dest) : "")
  );
}
function useNext(side: Side) {
  return allowedReturn(
    side,
    new URLSearchParams(useLocation().search).get("next"),
  );
}
function RoleIcon({ side }: { side: Side }) {
  return (
    <span className={"bubble " + (side === "provider" ? "tone1" : "")}>
      {side === "client" ? <Search /> : <BriefcaseBusiness />}
    </span>
  );
}
export function Choices({
  mode = "signup",
  home = false,
}: {
  mode?: string;
  home?: boolean;
}) {
  const { s } = useApp();
  const next = new URLSearchParams(useLocation().search).get("next") || "";
  if (s.me) return <Navigate replace to={homeFor(s.me.marketplace_role)} />;
  const options = (
    <div className={"choices " + (home ? "inlineChoices" : "")}>
      {(["client", "provider"] as const).map((side) => (
        <Link
          key={side}
          className="card row choice"
          to={route(side, mode === "join" ? "signup" : mode, next)}
        >
          <RoleIcon side={side} />
          <div className="grow">
            <h3>{title(side)}</h3>
            <small>{copy(side)}</small>
          </div>
          <ChevronRight />
        </Link>
      ))}
    </div>
  );
  if (home) return options;
  const joining = mode === "join" || mode === "signup";
  return (
    <Page
      title={joining ? "How would you like to use Basqo?" : "Sign in to Basqo"}
      sub={
        joining
          ? permanentNotice
          : "Choose the account type you registered with."
      }
    >
      {options}
      {!s.me && (
        <p className="formFoot">
          {joining ? "Already a member?" : "New to Basqo?"}{" "}
          <Link to={(joining ? "/login" : "/signup") + location.search}>
            {joining ? "Sign in" : "Join free"}
          </Link>
        </p>
      )}
    </Page>
  );
}
export function Enter({ side }: { side: Side }) {
  const { s } = useApp(),
    next = useNext(side);
  if (!s.me) return <Navigate replace to={route(side, "login", next)} />;
  if (s.me.marketplace_role !== side)
    return <Navigate replace to={homeFor(s.me.marketplace_role)} />;
  if (!s.me.verified)
    return <Navigate replace to={route(side, "verify", next)} />;
  return (
    <Navigate
      replace
      to={s.me[side] ? next || homeFor(side) : route(side, "join", next)}
    />
  );
}
export function Callback() {
  const { act } = useApp();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const code = new URLSearchParams(location.search).get("code");
    history.replaceState(history.state, "", "/auth/callback");
    if (!code) {
      setFailed(true);
      return;
    }
    void act("auth/callback", { code }).then((ok) => {
      if (!ok) setFailed(true);
    });
  }, []);
  return (
    <Page title={failed ? "Sign-in wasn’t completed" : "Signing you in…"}>
      {failed && (
        <>
          <p>
            Try your sign-in method again in the same browser. For email, open
            the latest link you requested.
          </p>
          <Link className="btn" to="/login">
            Back to sign in
          </Link>
        </>
      )}
    </Page>
  );
}
export function Auth({ mode, side }: { mode: string; side: Side }) {
  const { s, act, busy, error } = useApp();
  const query = useLocation().search;
  const fromLink =
    mode === "recover" && new URLSearchParams(query).get("reset") === "1";
  const [reset, setReset] = useState(fromLink),
    [confirmed, setConfirmed] = useState(false),
    [mobile, setMobile] = useState(false),
    [number, setNumber] = useState(""),
    [challenge, setChallenge] = useState(false),
    [show, toggle] = useState(false),
    [useCode, setUseCode] = useState(false),
    [wait, setWait] = useState(mode === "verify" && s.managed ? 60 : 0),
    [sent, setSent] = useState(false);
  const join = mode === "signup",
    login = mode === "login",
    verify = mode === "verify",
    recover = mode === "recover",
    basic = login || join,
    next = useNext(side);
  const locked = busy || (join && !confirmed);
  const preview = s.local || s.privateStage;
  const waitingForEmail = !preview && (verify || (reset && !fromLink));
  useEffect(() => {
    document.title =
      label(side) +
      " · " +
      (login
        ? "Sign in"
        : join
          ? "Join"
          : verify
            ? "Confirm account"
            : "Recovery") +
      " · Basqo";
  }, [side, login, join, verify]);
  const heading = verify
    ? preview
      ? "Confirm your preview account"
      : "Check your email"
    : recover
      ? waitingForEmail
        ? "Check your email"
        : "Reset your password"
      : join
        ? side === "client"
          ? "Find the right person for the job."
          : "Turn your skills into opportunities."
        : label(side) + " sign in";
  useEffect(() => {
    if (wait > 0) {
      const id = setTimeout(() => setWait(wait - 1), 1000);
      return () => clearTimeout(id);
    }
  }, [wait]);
  async function sendText() {
    if (
      await act("auth/phone", {
        phone: number,
        side,
        next,
        signup: join,
        confirmed,
      })
    ) {
      setChallenge(true);
      setWait(60);
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    const data = { ...fields, side, next, fromLink, confirmed };
    if (recover && !reset) {
      if (await act("auth/recover", data)) setReset(true);
      return;
    }
    const dest = join ? "verify" : recover ? "login" : "enter";
    await act(
      "auth/" + (reset ? "reset" : join ? "join" : mode),
      data,
      reset ? route(side, dest) + "?updated=1" : route(side, dest, next),
    );
  }
  return (
    <div className="entry">
      <aside className={"sidePanel " + side}>
        <RoleIcon side={side} />
        <div>
          <span className="over">{label(side)} portal</span>
          <h2>{title(side)}</h2>
          <p>{copy(side)}</p>
        </div>
        {basic && (
          <Link
            to={"/" + mode + (next ? "?next=" + encodeURIComponent(next) : "")}
          >
            <ArrowLeft /> Account types
          </Link>
        )}
      </aside>
      <section className="card stack loginPanel">
        <h1>{heading}</h1>
        {join && (
          <div className="portalConfirm">
            <p>{permanentNotice}</p>
            <label className="row">
              <input
                type="checkbox"
                checked={confirmed}
                disabled={busy || challenge}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              I confirm my {side === "client" ? "client" : "service provider"}{" "}
              account type
            </label>
          </div>
        )}
        {join && error === duplicateNotice && (
          <div className="stack" role="status">
            <p>{duplicateNotice}</p>
            <div className="actions">
              <Link className="btn outline" to={route(side, "login", next)}>
                Sign in
              </Link>
              <Link to={route(side, "recover", next)}>Forgot password?</Link>
              <Link to={route(side, "signup", next)} replace>
                Use another email
              </Link>
            </div>
          </div>
        )}
        {(["client", "provider"] as const).map(
          (dest) =>
            error === wrongPortal(dest) && (
              <Link
                key={dest}
                className="btn outline"
                to={route(dest, "login")}
              >
                {label(dest)} sign in
              </Link>
            ),
        )}
        {basic && mobile && (
          <>
            <form
              className="stack"
              onSubmit={async (e) => {
                e.preventDefault();
                if (challenge)
                  await act("auth/phone-verify", {
                    code: new FormData(e.currentTarget).get("code"),
                  });
                else await sendText();
              }}
            >
              {challenge ? (
                <>
                  <p role="status">
                    {join
                      ? "Check " + number + " for a text code."
                      : "If " +
                        number +
                        " is registered, you’ll receive a text code."}
                  </p>
                  <label>
                    SMS code
                    <input
                      key="code"
                      name="code"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9]{6,10}"
                      maxLength={10}
                      required
                    />
                  </label>
                  <button className="btn" disabled={locked}>
                    Verify code <ArrowRight />
                  </button>
                  <button
                    type="button"
                    disabled={busy || wait > 0}
                    onClick={() => void sendText()}
                  >
                    {wait ? "Resend in " + wait + "s" : "Resend code"}
                  </button>
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() => setChallenge(false)}
                  >
                    Change number
                  </button>
                </>
              ) : (
                <>
                  <label>
                    Mobile number
                    <input
                      key="phone"
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      placeholder="+263 77 123 4567"
                      maxLength={32}
                      disabled={locked}
                      value={number}
                      onChange={(e) => setNumber(e.target.value)}
                      required
                    />
                  </label>
                  <small>
                    Enter a Zimbabwean mobile number or include your country
                    code. We’ll send a one-time code by SMS.
                  </small>
                  <button className="btn" disabled={locked}>
                    Send code <ArrowRight />
                  </button>
                </>
              )}
            </form>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setMobile(false);
                setChallenge(false);
              }}
            >
              Other sign-in methods
            </button>
          </>
        )}
        {basic && !mobile && (s.google || s.facebook || s.phone) && (
          <>
            {s.google && (
              <button
                className="btn outline"
                disabled={locked}
                onClick={() =>
                  void act("auth/google", {
                    side,
                    next,
                    signup: join,
                    confirmed,
                  })
                }
              >
                <span aria-hidden="true" className="googleMark">
                  G
                </span>{" "}
                Continue with Google
              </button>
            )}
            {s.facebook && (
              <button
                className="btn outline"
                disabled={locked}
                onClick={() =>
                  void act("auth/facebook", {
                    side,
                    next,
                    signup: join,
                    confirmed,
                  })
                }
              >
                <span aria-hidden="true" className="facebookMark">
                  f
                </span>{" "}
                Continue with Facebook
              </button>
            )}
            {s.phone && (
              <button
                className="btn outline"
                disabled={locked}
                onClick={() => setMobile(true)}
              >
                <Smartphone aria-hidden="true" /> Continue with phone
              </button>
            )}
            <div className="divider">Continue with email</div>
          </>
        )}
        {basic && !mobile && !s.google && !s.facebook && !s.phone && join && (
          <div className="divider">Continue with email</div>
        )}
        {preview && basic && (
          <small className="note">
            Private preview ·{" "}
            {s.privateStage
              ? "Use an address ending in @example.org."
              : "Use a fictional email."}{" "}
            Choose a unique password. No mail is sent.
          </small>
        )}
        {preview && verify && (
          <p>
            The code below is for the private preview only. It does not verify a
            real email address.
          </p>
        )}
        {waitingForEmail && (
          <>
            <p role="status">
              {verify
                ? "For a new account, open the confirmation link in your email once. The link confirms your address without a separate code."
                : "If your address has an account, open the password reset link in this browser. You won’t need a separate code."}
            </p>
            {verify && (
              <>
                <p>
                  Already confirmed your email? Sign in with your password, even
                  if the link didn’t bring you back to Basqo.
                </p>
                <Link className="btn" to={route(side, "login", next)}>
                  Back to sign in <ArrowRight />
                </Link>
                <div className="actions">
                  <Link to={route(side, "recover", next)}>
                    Forgot password?
                  </Link>
                  <Link to={route(side, "signup", next)}>
                    Use another email
                  </Link>
                </div>
              </>
            )}
            <button
              type="button"
              className="btn outline"
              aria-expanded={useCode}
              aria-controls="email-form"
              onClick={() => setUseCode(!useCode)}
            >
              {useCode ? "Hide code entry" : "My email includes a code"}
            </button>
          </>
        )}
        {!mobile && login && new URLSearchParams(query).has("updated") && (
          <p role="status">Password updated. Sign in with your new password.</p>
        )}
        {!mobile && (
          <form
            id="email-form"
            className="stack"
            onSubmit={submit}
            style={
              waitingForEmail && !useCode ? { display: "none" } : undefined
            }
          >
            {!verify && !fromLink && (
              <label>
                Email address
                <input
                  type="email"
                  autoComplete="email"
                  name="email"
                  required
                  placeholder={
                    s.privateStage ? "name@example.org" : "you@example.com"
                  }
                  readOnly={reset}
                />
              </label>
            )}
            {(verify || reset) && !fromLink && (
              <label>
                One-time code
                <input
                  key={sessionStorage.testCode}
                  name="code"
                  autoComplete="one-time-code"
                  inputMode={preview ? "text" : "numeric"}
                  required
                  defaultValue={
                    preview && verify ? sessionStorage.testCode : ""
                  }
                />
              </label>
            )}
            {(basic || reset) && (
              <label>
                {reset ? "New password" : "Password"}
                <span className="passwordField">
                  <input
                    name="password"
                    type={show ? "text" : "password"}
                    required
                    autoComplete={login ? "current-password" : "new-password"}
                    minLength={10}
                    maxLength={128}
                    placeholder="At least 10 characters"
                  />
                  <button
                    type="button"
                    aria-label={show ? "Hide password" : "Show password"}
                    onClick={() => toggle(!show)}
                  >
                    {show ? <EyeOff /> : <Eye />}
                  </button>
                </span>
              </label>
            )}
            {login && (
              <details>
                <summary>Staff sign-in</summary>
                <label>
                  Authenticator code
                  <input name="otp" inputMode="numeric" />
                </label>
              </details>
            )}
            {login && !preview && (
              <Link to={route(side, "recover", next)}>Forgot password?</Link>
            )}
            <button className="btn" disabled={locked}>
              {verify
                ? preview
                  ? "Verify"
                  : "Verify code"
                : join
                  ? "Create account"
                  : recover
                    ? reset
                      ? "Update password"
                      : "Send reset email"
                    : "Sign in"}
              <ArrowRight />
            </button>
          </form>
        )}
        {verify && (
          <>
            <button
              disabled={busy || !!wait}
              onClick={async () => {
                if (await act("auth/resend", { side })) {
                  setWait(60);
                  setSent(true);
                }
              }}
            >
              {wait
                ? "Resend in " + wait + "s"
                : preview
                  ? "Resend code"
                  : "Resend email"}
            </button>
            {sent && (
              <small role="status">
                {preview
                  ? "Use the latest code."
                  : "Check your inbox and spam folder. Only unconfirmed accounts need a new confirmation email."}
              </small>
            )}
          </>
        )}
        {basic ? (
          <p className="formFoot">
            {join ? "Already a member?" : "New to Basqo?"}{" "}
            <Link to={route(side, join ? "login" : "signup", next)}>
              {join ? "Sign in" : "Join free"}
            </Link>
          </p>
        ) : waitingForEmail && verify ? null : s.me && !s.me.verified ? (
          <button
            type="button"
            onClick={() =>
              void act("auth/logout", {}, route(side, "login", next))
            }
          >
            Use another account
          </button>
        ) : (
          <Link to={route(side, "login", next)}>Back to sign in</Link>
        )}
      </section>
    </div>
  );
}

type Values = Record<string, string>;
export type DraftData = {
  clientDraft?: { step: number; values: Values };
  providerDraft?: { step: number; values: Values };
  clientPrivate?: Values;
  providerPrivate?: Values;
};
export function Setup({ side }: { side: Side }) {
  const { s, act, busy } = useApp(),
    me = s.me!,
    next = useNext(side);
  const provider = side === "provider",
    existing = me[side],
    mine = me.onboarding || {};
  const saved = provider ? mine.providerDraft : mine.clientDraft,
    details = provider ? mine.providerPrivate : mine.clientPrivate;
  const preset = new URLSearchParams(next.split("?")[1] || "");
  const presetCategory = preset.get("category") || "";
  const initial: Values = {
    phone: me.phone?.startsWith("+263") ? me.phone : "",
    display: me.name === "Basqo member" ? "" : me.name,
    languages: "English",
    mode: "Both",
    unit: "per project",
    category: categories.includes(presetCategory) ? presetCategory : "Other",
    [provider ? "skills" : "needs"]: preset.get("skill") || "",
    ...Object.fromEntries(
      Object.entries(existing || {}).map(([k, v]) => [k, String(v)]),
    ),
    ...details,
  };
  if (existing && !details) {
    initial.town = existing.area;
    initial.type = initial.type === "Business" ? "Firm" : "Individual";
  }
  if (provider && existing)
    initial.rate = String((existing as Profile).rate / 100);
  const [v, update] = useState<Values>(saved?.values || initial),
    [step, set] = useState(saved?.step || 0);
  const firm = v.type === "Firm",
    steps = [
      "Profile type",
      "Your details",
      ...(firm ? ["Your firm"] : []),
      provider ? "Services" : "Hiring needs",
      "Preview",
    ],
    stage = steps[step],
    last = step === steps.length - 1;
  useEffect(() => {
    document.title = label(side) + " · " + stage + " · Basqo";
  }, [stage, side]);
  const change = (k: string, val: string) =>
    update((p) => ({ ...p, [k]: val }));
  const field = (
    k: string,
    name: string,
    type = "text",
    optional = false,
    placeholder = "",
    options?: string[],
  ) => {
    const props = {
      name: k,
      value: v[k] || "",
      required: !optional,
      placeholder,
      onChange: (e: { target: { value: string } }) => change(k, e.target.value),
    };
    return (
      <label>
        {name}
        {optional ? " (optional)" : ""}
        {options ? (
          <select {...props}>
            {options.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        ) : type === "area" ? (
          <textarea {...props} maxLength={1000} />
        ) : (
          <input
            {...props}
            type={type}
            maxLength={120}
            pattern={
              type === "tel"
                ? "(?:0|[+]?263)(?:[ ]?[0-9]){8,10}"
                : k === "website"
                  ? "https://.*"
                  : undefined
            }
            title={
              type === "tel"
                ? "Use a Zimbabwean number starting with 0 or +263"
                : k === "website"
                  ? "Use an https:// website"
                  : undefined
            }
            min={type === "number" ? "0.01" : undefined}
            max={type === "number" ? 1000000 : undefined}
            step={type === "number" ? "0.01" : undefined}
            list={k === "industry" ? "industries" : undefined}
          />
        )}
      </label>
    );
  };
  const save = (toStep: number, exit = false) =>
    act(
      "profile/" + side + "/draft",
      { values: v, step: toStep },
      exit ? "/account" : undefined,
    );
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (last) {
      await act("profile/" + side, v, next || homeFor(side));
      return;
    }
    if (await save(step + 1)) {
      set(step + 1);
      window.scrollTo(0, 0);
    }
  }
  let content: ReactNode;
  if (step === 0)
    content = (
      <>
        <h2>Are you joining as an individual or a firm?</h2>
        <div className="grid">
          {["Individual", "Firm"].map((t) => (
            <label
              key={t}
              className={"kindCard " + (v.type === t ? "chosen" : "")}
            >
              <div className="between">
                {t === "Firm" ? <Building2 /> : <UserRound />}
                <input
                  type="radio"
                  name="type"
                  required
                  checked={v.type === t}
                  value={t}
                  onChange={() => change("type", t)}
                />
              </div>
              <strong>{t}</strong>
              <small>
                {t === "Firm"
                  ? "I represent a business or team."
                  : "I’m here on my own behalf."}
              </small>
            </label>
          ))}
        </div>
        <small>
          One personal login can have a different profile on each side.
        </small>
      </>
    );
  else if (stage === "Your details")
    content = (
      <>
        <h2>{firm ? "Your representative details" : "About you"}</h2>
        <small>
          <LockKeyhole /> Your legal name, email, phone and suburb stay private.
        </small>
        <div className="note">
          {me.email ? <Mail /> : <Smartphone />} {me.email ?? me.phone}
        </div>
        <div className="grid">
          {field("given", "Given names")}
          {field("surname", "Surname")}
        </div>
        {field(
          "display",
          firm ? "Representative display name" : "Public display name",
        )}
        {field("town", "Town or city", "text", false, "Harare")}
        {field("suburb", "Suburb", "text", true)}
        {field("phone", "Mobile number", "tel", true, "+263 77 123 4567")}
        {field("languages", "Languages")}
        {field("intro", "Personal introduction", "area", true)}
      </>
    );
  else if (stage === "Your firm")
    content = (
      <>
        <h2>About your firm</h2>
        {field("trading", "Trading name")}
        {field("legal", "Legal name if different", "text", true)}
        {field(
          "industry",
          "Industry",
          "text",
          false,
          "Search or type your industry",
        )}
        <datalist id="industries">
          {[...categories, "Retail", "Hospitality", "Construction"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </datalist>
        {field("description", "Company description", "area")}
        {field("coverage", "Operating areas")}
        {field("website", "Website", "url", true, "https://")}
        {field("teamSize", "Team size", "text", true)}
        <small>
          <LockKeyhole /> Representative and business contact details stay
          private.
        </small>
        {field("position", "Your job title")}
        {field("contact", "Business email", "email")}
        <label className="row">
          <input
            type="checkbox"
            checked={v.authority === "yes"}
            required
            onChange={(e) => change("authority", e.target.checked ? "yes" : "")}
          />{" "}
          I’m authorized to represent this firm.
        </label>
      </>
    );
  else if (last)
    content = (
      <>
        <h2>Review your {label(side).toLowerCase()} profile</h2>
        <div className="reviewBox stack">
          <div className="row">
            <span className="bubble">
              {(firm ? v.trading : v.display)?.slice(0, 2).toUpperCase()}
            </span>
            <div>
              <h3>{firm ? v.trading : v.display}</h3>
              <small>
                {v.type} · {label(side)}
              </small>
            </div>
          </div>
          {provider ? (
            <>
              <strong>
                {v.title} · USD {Number(v.rate).toFixed(2)} {v.unit}
              </strong>
              <p>{v.bio}</p>
              <small>
                {v.category} · {v.services} · {v.skills}
              </small>
              <small>
                {v.area} · {v.mode} · {v.schedule}
              </small>
              <small>
                {v.languages} · {v.experience}
              </small>
              <p>
                {v.portfolio} {v.qualifications}
              </p>
              {firm && (
                <p>
                  {v.description} {v.industry} {v.website} {v.teamSize}
                </p>
              )}
            </>
          ) : (
            <>
              <p>
                Only your {firm ? "trading" : "display"} name appears on your
                published jobs.
              </p>
              <small>
                Private preferences · {v.town} · {v.mode} ·{" "}
                {v.needs || "Just browsing"} · {v.preferences}
              </small>
            </>
          )}
        </div>
        <small>
          {provider
            ? "The service details above will appear in the public provider directory. "
            : ""}
          Your personal contact details remain private.
        </small>
      </>
    );
  else
    content = provider ? (
      <>
        <h2>{firm ? "What can your team offer?" : "What do you offer?"}</h2>
        {field(
          "title",
          "Professional title",
          "text",
          false,
          "Event photographer",
        )}
        {field("category", "Main category", "text", false, "", categories)}
        {field(
          "services",
          "Services",
          "area",
          false,
          "Portraits, product shoots, events",
        )}
        <SkillPicker
          initial={v.skills}
          category={v.category}
          required
          onChange={(value) => change("skills", value)}
        />
        {field("experience", "Experience", "text", false, "3 years")}
        {field("bio", "Public bio", "area")}
        <button
          type="button"
          className="more"
          onClick={() =>
            change(
              "bio",
              (v.bio ? v.bio + "\n" : "") +
                (firm ? "We offer " : "I offer ") +
                (v.services || "…") +
                ". " +
                (firm ? "Our" : "My") +
                " experience includes " +
                (v.experience || "…") +
                ".",
            )
          }
        >
          Add an editable bio template
        </button>
        {field(
          "area",
          "Service areas, separated by commas",
          "text",
          false,
          "Harare, Mutare or Remote",
        )}
        {field("mode", "How you work", "text", false, "", [
          "Both",
          "On-site",
          "Remote",
        ])}
        {field(
          "schedule",
          "Usual schedule",
          "text",
          false,
          "Weekdays 9 am – 4 pm CAT",
        )}
        <div className="grid">
          {field("rate", "Starting rate · USD", "number")}
          {field("unit", "Pricing unit", "text", false, "", [
            "per project",
            "per hour",
            "per day",
            "per session",
            "per item",
            "per visit",
            "per lesson",
            "per event",
            "per kilometre",
            "per square metre",
            "per month",
          ])}
        </div>
        {field("portfolio", "Portfolio highlights", "area", true)}
        {field("qualifications", "Qualifications", "area", true)}
      </>
    ) : (
      <>
        <h2>What help do you need?</h2>
        <SkillPicker
          initial={v.needs}
          browsing
          label={firm ? "Typical hiring needs" : "Services or skills"}
          onChange={(value) => change("needs", value)}
        />
        {field("mode", "Where do you need help?", "text", false, "", [
          "Both",
          "On-site",
          "Remote",
        ])}
        {field(
          "preferences",
          "Communication and hiring preferences",
          "area",
          true,
        )}
        <small>These preferences are private. You can change them later.</small>
      </>
    );
  return (
    <section className="narrow page onboarding">
      <div className="between">
        <span className="over">{label(side)} onboarding</span>
        <button
          disabled={busy}
          type="button"
          onClick={() => void save(step, true)}
        >
          Save and exit
        </button>
      </div>
      <div
        className="steps"
        aria-label={"Step " + (step + 1) + " of " + steps.length}
      >
        {steps.map((t, i) => (
          <span key={t} className={i <= step ? "done" : ""} />
        ))}
      </div>
      <small>
        Step {step + 1} of {steps.length} · {stage}
      </small>
      <form className="card stack" key={stage} onSubmit={submit}>
        {content}
        <div className="between">
          {step > 0 ? (
            <button
              type="button"
              onClick={() => {
                set(step - 1);
                window.scrollTo(0, 0);
              }}
            >
              <ArrowLeft /> Back
            </button>
          ) : (
            <Link to="/account">Account</Link>
          )}
          <button className="btn" disabled={busy || (step === 0 && !v.type)}>
            {last ? (
              <>
                <Check />{" "}
                {existing
                  ? "Save changes"
                  : "Open " + label(side).toLowerCase() + " portal"}
              </>
            ) : (
              <>
                Continue <ArrowRight />
              </>
            )}
          </button>
        </div>
      </form>
    </section>
  );
}
