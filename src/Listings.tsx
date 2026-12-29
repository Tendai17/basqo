import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowUpRight,
  ChevronDown,
  Check,
  Copy,
  Ellipsis,
  Eye,
  FileText,
  FolderOpen,
  History,
  Package,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import { Action, api, useApp } from "./main";
import { date, money, type Post } from "./shared";
import { budget, day } from "./schedule";
import "./listings.css";
type State = ReturnType<typeof useApp>["s"];
type Operation =
  | "cancel"
  | "pause"
  | "resume"
  | "restore"
  | "archive"
  | "delete"
  | "purge"
  | "duplicate"
  | "package"
  | "view";
type Request = { action: Operation; posts: Post[]; index?: number };
const Ask = createContext<(r: Request) => void>(() => {});
const library = (s: State) => [
  ...s.posts.filter((p) => p.owner === s.me?.id),
  ...s.library,
  ...s.draftCards,
];
const root = (p: Post) =>
  p.kind === "service" ? "/provider/services" : "/client/jobs";
export function draftPath(slot: string) {
  if (slot === "new") return "/jobs/new/quick";
  if (slot.startsWith("draft-"))
    return "/jobs/new/quick?draft=" + slot.slice(6);
  return slot.startsWith("copy-")
    ? "/jobs/" + slot.slice(5) + "/repost"
    : "/jobs/" + slot + "/edit";
}
const url = (p: Post) =>
  p.slot
    ? draftPath(p.slot)
    : (p.kind === "service" ? "/services/" : "/jobs/") + p.id;
function agreement(s: State, p: Post) {
  return s.orders.find((o) => o.post === p.id);
}
function activeOrder(s: State, p: Post) {
  return s.orders.find(
    (o) =>
      (o.post === p.id ||
        (p.kind === "service" &&
          s.posts.some((x) => x.source === p.id && x.id === o.post))) &&
      !["completed", "cancelled"].includes(o.status),
  );
}
export function statusOf(p: Post, s: State) {
  if (p.deleted_at) return "Recently deleted";
  if (p.archived_at) return "Archived";
  if (p.status === "draft") return "Drafts";
  const o = agreement(s, p);
  if (o)
    return o.status === "completed"
      ? "Completed"
      : o.status === "cancelled"
        ? "Cancelled"
        : "In progress";
  if (p.status === "closed") return "Cancelled";
  if (p.status === "paused") return "Paused";
  if (p.status === "expired" || Date.parse(p.expires) <= s.now)
    return "Expired";
  return p.kind === "quick" ? "Searching" : "Active";
}
const label = (p: Post, s: State) =>
  statusOf(p, s) === "Drafts" ? "Draft" : statusOf(p, s);
function Badge({ p }: { p: Post }) {
  const { s } = useApp(),
    text = label(p, s);
  return (
    <span className="listingStatus" data-state={text}>
      {text}
    </span>
  );
}
function Modal({
  children,
  close,
}: {
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return createPortal(
    <dialog
      ref={ref}
      className="listingDialog"
      aria-labelledby="listingHeading"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      {children}
    </dialog>,
    document.body,
  );
}
const verbs = {
  cancel: "Cancel",
  pause: "Pause",
  resume: "Resume",
  archive: "Archive",
  restore: "Restore",
  delete: "Delete",
  purge: "Permanently delete",
  duplicate: "Duplicate",
  package: "Delete package",
  view: "View details",
};
function Confirmation({
  req,
  close,
  done,
}: {
  req: Request;
  close: () => void;
  done: (r: Request, ids: string[]) => void;
}) {
  const cache = useQueryClient();
  const { action, posts, index } = req,
    p = posts[0],
    service = p.kind === "service",
    count = posts.length,
    many = count > 1;
  const unit = service ? "service" : "job",
    verb = verbs[action],
    subject = many ? count + " " + unit + "s" : "this " + unit;
  const destructive = ["cancel", "delete", "purge", "package"].includes(action);
  const [reason, set] = useState(""),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const title =
    action === "view"
      ? p.terms.title
      : action === "package"
        ? "Delete this package?"
        : verb + " " + subject + "?";
  const description = {
    delete: service
      ? "This service will be removed from your listings and clients will no longer be able to request it."
      : many
        ? "These jobs will be removed from your listings and professionals will no longer be able to respond."
        : "This job will be removed from your listings and professionals will no longer be able to respond.",
    purge:
      "This permanently removes the listing content. You won’t be able to restore it. Agreements and transaction history are kept.",
    cancel:
      "This closes the request and ends pending offers. You can repost or delete it later.",
    pause:
      "This hides the listing and ends outstanding offers. Resume when you’re ready for new responses.",
    resume:
      "This makes your listing available for new responses. Previous offers stay closed.",
    archive:
      "This moves the selection out of active listings and closes pending requests.",
    restore:
      "Restored listings return as drafts. Matching and old offers stay closed. Existing agreements are kept separately.",
    duplicate:
      "Create a new draft with the same terms. Photos, offers and agreements stay with the original.",
    package:
      "Remove this package and close pending booking requests. Existing agreements keep their original terms.",
    view: p.terms.scope,
  }[action];
  async function submit() {
    wait(true);
    try {
      const result = await api("listings", {
        action,
        reason,
        index,
        items: posts.map((x) => ({
          id: x.id,
          version: x.version,
          autosave: !!x.autosave,
          responses: x.responses,
        })),
      });
      await cache.invalidateQueries({ queryKey: ["state"] });
      done(
        req,
        result.items.map((item: { id: string }) => item.id),
      );
    } catch (e) {
      fail((e as Error).message);
      wait(false);
      void cache.invalidateQueries();
    }
  }
  return (
    <Modal close={() => !busy && close()}>
      <div className="stack">
        <div className="between">
          <span className={"modalSymbol" + (destructive ? " danger" : "")}>
            {destructive ? <Trash2 /> : <FolderOpen />}
          </span>
          <button aria-label="Close dialog" disabled={busy} onClick={close}>
            <X />
          </button>
        </div>
        <h2 id="listingHeading">{title}</h2>
        <p>{description}</p>
        <div className="confirmRows">
          {posts.map((x) => (
            <div key={x.id} className="between">
              <strong>
                {index === undefined
                  ? x.terms.title
                  : x.terms.packages?.[index].title}
              </strong>
              <Badge p={x} />
            </div>
          ))}
        </div>
        {action === "view" ? (
          <small>
            {[
              p.terms.mode,
              p.terms.area,
              p.terms.category,
              p.terms.cents && budget(p.terms),
              p.deleted_at && "Deleted " + date(p.deleted_at),
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
        ) : (
          <>
            <div className="between">
              <small>Affected offers</small>
              <b>{posts.reduce((n, x) => n + x.responses, 0)}</b>
            </div>
            {action === "delete" && (
              <small>Recover within 30 days from Recently deleted.</small>
            )}
            {["cancel", "delete"].includes(action) && (
              <label>
                Reason (optional)
                <input
                  maxLength={300}
                  value={reason}
                  onChange={(e) => set(e.target.value)}
                />
              </label>
            )}
            {error && (
              <small role="alert" className="redText">
                {error}
              </small>
            )}
          </>
        )}
        <div className="actions">
          <button className="btn outline" disabled={busy} onClick={close}>
            {action === "view"
              ? "Close"
              : action === "cancel"
                ? "Keep listing"
                : "Cancel"}
          </button>
          {action !== "view" && (
            <button
              className={"btn" + (destructive ? " redButton" : "")}
              disabled={busy}
              onClick={submit}
            >
              {busy
                ? "Updating…"
                : action === "package"
                  ? verb
                  : verb + " " + (many ? count + " " + unit + "s" : unit)}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
export function Management({ children }: { children: ReactNode }) {
  const { s } = useApp(),
    go = useNavigate(),
    loc = useLocation();
  const [req, ask] = useState<Request>(),
    [notice, setNotice] = useState<{ message: string; ids: string[] }>();
  const [error, fail] = useState("");
  const cache = useQueryClient();
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(undefined), 12000);
    return () => clearTimeout(t);
  }, [notice]);
  function done({ action, posts }: Request, ids: string[]) {
    ask(undefined);
    const p = posts[0],
      service = p.kind === "service",
      subject = posts.length > 1 ? "Listings" : service ? "Service" : "Job";
    if (action === "duplicate")
      go(
        p.autosave
          ? draftPath("draft-" + ids[0])
          : (service ? "/services/" : "/jobs/") + ids[0] + "/edit",
      );
    if (
      ["delete", "archive", "purge"].includes(action) &&
      posts.some((x) => url(x) === loc.pathname)
    )
      go(root(p), { replace: true });
    setNotice({
      message:
        subject +
        " " +
        {
          delete: "moved to Recently Deleted.",
          purge: "permanently removed.",
          archive: "archived.",
          restore: "restored to drafts.",
          cancel: "cancelled.",
          pause: "paused.",
          resume: "resumed.",
          duplicate: "copied to drafts.",
          package: "package removed.",
          view: "",
        }[action],
      ids: action === "delete" ? ids : [],
    });
  }
  async function undo() {
    if (!notice) return;
    const items = library(s)
      .filter((x) => x.deleted_at && notice.ids.includes(x.id))
      .map((x) => ({ id: x.id, version: x.version, autosave: !!x.autosave }));
    if (items.length !== notice.ids.length) {
      fail("The selection changed. Check Recently deleted.");
      return;
    }
    try {
      await api("listings", { action: "restore", items });
      await cache.invalidateQueries();
      setNotice({ message: "Restored to drafts.", ids: [] });
    } catch (e) {
      fail((e as Error).message);
    }
  }
  return (
    <Ask.Provider
      value={(r) => {
        ask(r);
        fail("");
        setNotice(undefined);
      }}
    >
      {children}
      {req && (
        <Confirmation req={req} done={done} close={() => ask(undefined)} />
      )}
      {(notice || error) && (
        <div className="listingNotice" role="status">
          <Check />
          {error || notice?.message}
          {!error && !!notice?.ids.length && (
            <button onClick={undo}>Undo</button>
          )}
          <button
            aria-label="Dismiss"
            onClick={() => {
              setNotice(undefined);
              fail("");
            }}
          >
            <X />
          </button>
        </div>
      )}
    </Ask.Provider>
  );
}
function Menu({
  p,
  close,
  anchor,
}: {
  p: Post;
  close: () => void;
  anchor: HTMLButtonElement;
}) {
  const { s } = useApp(),
    ask = useContext(Ask),
    ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!;
    const pos = () => {
      const r = anchor.getBoundingClientRect();
      node.style.left =
        Math.max(
          10,
          Math.min(
            innerWidth - node.offsetWidth - 10,
            r.right - node.offsetWidth,
          ),
        ) + "px";
      const bottom =
        anchor.closest(".libraryRow")?.getBoundingClientRect().bottom ??
        r.bottom;
      const top =
        bottom + node.offsetHeight + 12 < innerHeight ? bottom : r.bottom;
      node.style.top =
        Math.max(10, Math.min(innerHeight - node.offsetHeight - 12, top + 5)) +
        "px";
    };
    pos();
    node.querySelector<HTMLElement>("button,a")?.focus({ preventScroll: true });
    const outside = (e: Event) => {
      if (
        !node.contains(e.target as Node) &&
        !anchor.contains(e.target as Node)
      )
        close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        anchor.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    window.addEventListener("resize", pos);
    window.addEventListener("scroll", pos, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
      window.removeEventListener("resize", pos);
      window.removeEventListener("scroll", pos, true);
    };
  }, []);
  const action = (
    v: Operation,
    icon: ReactNode,
    name = verbs[v] as string,
    index?: number,
  ) => (
    <button
      key={v + index}
      className={["delete", "purge", "package"].includes(v) ? "redText" : ""}
      onClick={() => {
        close();
        ask({ action: v, posts: [p], index });
      }}
    >
      {icon}
      {name}
    </button>
  );
  const hidden = !!p.deleted_at || !!p.archived_at,
    o = activeOrder(s, p),
    past = agreement(s, p),
    service = p.kind === "service",
    path = url(p),
    state = statusOf(p, s);
  return createPortal(
    <div
      role="group"
      aria-label="Listing actions"
      className="listingMenu"
      ref={ref}
    >
      {hidden ? (
        action("view", <Eye />)
      ) : (
        <Link to={path} onClick={close}>
          <Eye />
          View details
        </Link>
      )}
      {o && (
        <Link to={"/orders/" + o.id} onClick={close}>
          <FileText />
          Manage agreement
        </Link>
      )}
      {!hidden && (
        <>
          {!p.target && !past && (
            <Link to={p.autosave ? path : path + "/edit"} onClick={close}>
              <Pencil />
              Edit
            </Link>
          )}
          {!o &&
            !p.target &&
            p.status === "open" &&
            state !== "Expired" &&
            action("pause", <Pause />)}
          {p.status === "paused" &&
            (!p.expires || Date.parse(p.expires) > s.now) &&
            action("resume", <Play />)}
          {!o &&
            ["paused", "open"].includes(p.status) &&
            state !== "Expired" &&
            action("cancel", <XCircle />)}
          {!p.target &&
            ["Expired", "Cancelled", "Completed"].includes(state) && (
              <Link to={path + "/repost"} onClick={close}>
                <RotateCcw />
                Repost
              </Link>
            )}
          {!p.target && action("duplicate", <Copy />)}
          {p.status === "open" &&
            (service || (p.kind === "standard" && p.terms.allowSharing)) && (
              <a
                href={
                  "https://wa.me/?text=" +
                  encodeURIComponent(
                    "View this listing on Basqo " + location.origin + path,
                  )
                }
                target="_blank"
                rel="noreferrer"
                onClick={close}
              >
                <Share2 />
                Share
              </a>
            )}
          {!o && action("archive", <Archive />)}
          {service &&
            p.terms.packages?.map((x, i) =>
              action("package", <Trash2 />, "Delete package · " + x.title, i),
            )}
        </>
      )}
      {hidden &&
        (!p.deleted_at || Date.parse(p.deleted_at) + 30 * day > s.now) &&
        action("restore", <History />)}
      {!o &&
        (p.deleted_at
          ? action("purge", <Trash2 />)
          : action("delete", <Trash2 />))}
    </div>,
    document.body,
  );
}
export function OwnerMenu({ p }: { p: Post }) {
  const { s } = useApp(),
    [anchor, set] = useState<HTMLButtonElement>();
  if (s.me?.id !== p.owner) return null;
  return (
    <>
      <button
        type="button"
        className="ownerMenu"
        aria-label={"Manage " + p.terms.title}
        aria-expanded={!!anchor}
        onClick={(e) => set(anchor ? undefined : e.currentTarget)}
      >
        <Ellipsis />
      </button>
      {anchor && <Menu p={p} anchor={anchor} close={() => set(undefined)} />}
    </>
  );
}
const headings = [
  "All jobs",
  "Active",
  "Searching",
  "Drafts",
  "Paused",
  "In progress",
  "Completed",
  "Cancelled",
  "Expired",
  "Archived",
  "Recently deleted",
];
export function Library({ service = false }: { service?: boolean }) {
  const { s } = useApp(),
    ask = useContext(Ask);
  const [tab, choose] = useState("All jobs"),
    [query, search] = useState(""),
    [filter, change] = useState("All types"),
    [sort, order] = useState("Newest"),
    [selected, select] = useState<string[]>([]);
  const compact = [
    "Active",
    "Drafts",
    ["Active", "Drafts"].includes(tab) ? "Cancelled" : tab,
  ];
  const options = headings.filter(
    (k) =>
      !service ||
      !["Searching", "In progress", "Completed", "Expired"].includes(k),
  );
  function status(k: string) {
    choose(k);
    select([]);
  }
  const rows = library(s).filter((p) => (p.kind === "service") === service);
  const group = (p: Post, k: string) =>
    k === "All jobs"
      ? !p.archived_at && !p.deleted_at
      : k === "Active"
        ? ["Active", "Searching"].includes(statusOf(p, s))
        : statusOf(p, s) === k;
  const matches = rows.filter(
    (p) =>
      [p.terms.title, p.terms.category, p.terms.area, p.terms.scope]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()) &&
      (filter === "All types" || filter === p.kind || filter === p.terms.mode),
  );
  const subset = (key: string) => matches.filter((p) => group(p, key));
  const trash = tab === "Recently deleted",
    archived = tab === "Archived";
  const shown = subset(tab).sort((a, b) =>
    sort === "Title"
      ? a.terms.title.localeCompare(b.terms.title)
      : sort === "Highest price"
        ? b.terms.cents - a.terms.cents
        : (sort === "Newest" ? 1 : -1) *
          (Date.parse(b.deleted_at || b.archived_at || b.created) -
            Date.parse(a.deleted_at || a.archived_at || a.created)),
  );
  const eligible = shown.filter((p) => !activeOrder(s, p)),
    marked = eligible.filter((p) => selected.includes(p.id));
  function bulk(action: Operation, posts: Post[]) {
    ask({ action, posts });
    select([]);
  }
  const all = eligible.length > 0 && marked.length === eligible.length;
  return (
    <section className="library stack">
      <div className="between">
        <h1>{service ? "My services" : "My jobs"}</h1>
        <Link className="btn" to={service ? "/me/services/new" : "/jobs/new"}>
          <Plus />
          {service ? "List a service" : "Post a job"}
        </Link>
      </div>
      <div className="statusPicker">
        <div
          className="collectionTabs"
          role="group"
          aria-label="Listing status"
        >
          {options.map((k) => (
            <button
              key={k}
              data-compact={compact.includes(k)}
              aria-pressed={tab === k}
              onClick={() => status(k)}
            >
              {service && k === "All jobs" ? "All services" : k}{" "}
              <span>{subset(k).length}</span>
            </button>
          ))}
        </div>
        <label className="statusJump">
          <ChevronDown />
          <select
            value={tab}
            aria-label="Choose listing status"
            onChange={(e) => status(e.target.value)}
          >
            {options.map((k) => (
              <option value={k} key={k}>
                {service && k === "All jobs" ? "All services" : k} (
                {subset(k).length})
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="listingTools">
        <label>
          <Search />
          <input
            type="search"
            aria-label="Search listings"
            placeholder={service ? "Search services" : "Search jobs"}
            value={query}
            onChange={(e) => {
              search(e.target.value);
              select([]);
            }}
          />
        </label>
        <select
          aria-label="Filter listings"
          value={filter}
          onChange={(e) => {
            change(e.target.value);
            select([]);
          }}
        >
          {[
            "All types",
            ...(service ? [] : ["standard", "quick", "request", "inquiry"]),
            "Remote",
            "On-site",
          ].map((k) => (
            <option key={k} value={k}>
              {k === "quick" ? "Quick Jobs" : k[0].toUpperCase() + k.slice(1)}
            </option>
          ))}
        </select>
        <select
          aria-label="Sort listings"
          value={sort}
          onChange={(e) => order(e.target.value)}
        >
          {["Newest", "Oldest", "Title", "Highest price"].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </div>
      {trash && (
        <div className="recovery">
          <History />
          Restore within 30 days. Restored listings return as drafts.
        </div>
      )}
      {!!shown.length && (
        <div className="selection actions">
          {!!eligible.length && (
            <label>
              <input
                type="checkbox"
                checked={all}
                onChange={() => select(all ? [] : eligible.map((p) => p.id))}
              />
              {marked.length ? marked.length + " selected" : "Select all"}
            </label>
          )}
          {!!marked.length && (
            <>
              {trash || archived ? (
                <button onClick={() => bulk("restore", marked)}>
                  Restore selected
                </button>
              ) : (
                <button onClick={() => bulk("archive", marked)}>
                  Archive selected
                </button>
              )}
              <button
                className="redText"
                onClick={() => bulk(trash ? "purge" : "delete", marked)}
              >
                {trash ? "Permanently delete" : "Delete selected"}
              </button>
            </>
          )}
          {trash && !marked.length && (
            <button
              className="redText"
              onClick={() =>
                bulk(
                  "purge",
                  rows.filter((p) => !!p.deleted_at),
                )
              }
            >
              Empty Recently Deleted
            </button>
          )}
        </div>
      )}
      {!shown.length && (
        <div className="empty">
          <FolderOpen />
          <h3>
            {query || filter !== "All types"
              ? "No matching listings"
              : "Nothing here yet"}
          </h3>
          <small>
            {trash
              ? "Deleted listings will appear here for 30 days."
              : "Try another tab or change the filters."}
          </small>
        </div>
      )}
      <div className="collection">
        {shown.map((p) => {
          const can = !activeOrder(s, p),
            hidden = p.archived_at || p.deleted_at;
          return (
            <article className="libraryRow" key={p.id}>
              {can ? (
                <input
                  type="checkbox"
                  aria-label={"Select " + p.terms.title}
                  checked={selected.includes(p.id)}
                  onChange={() =>
                    select(
                      selected.includes(p.id)
                        ? selected.filter((x) => x !== p.id)
                        : [...selected, p.id],
                    )
                  }
                />
              ) : (
                <span />
              )}
              <span className="listingSymbol">
                {service ? (
                  <Package />
                ) : p.kind === "quick" ? (
                  <Zap />
                ) : (
                  <FileText />
                )}
              </span>
              <div className="listingInfo">
                <h3>
                  {hidden ? (
                    <button onClick={() => ask({ posts: [p], action: "view" })}>
                      {p.terms.title}
                    </button>
                  ) : (
                    <Link to={url(p)}>{p.terms.title}</Link>
                  )}
                </h3>
                <small>
                  {[
                    p.autosave && !p.terms.cents
                      ? "Quick Job"
                      : budget(p.terms),
                    p.terms.mode,
                    p.terms.area,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
                {p.deleted_at && (
                  <small>
                    Recover until{" "}
                    {date(
                      new Date(
                        Date.parse(p.deleted_at) + 30 * day,
                      ).toISOString(),
                    )}
                  </small>
                )}
              </div>
              <div className="listingMeta">
                <Badge p={p} />
                <small>
                  {p.responses
                    ? p.responses + " open offers"
                    : p.kind === "quick"
                      ? "Quick Job"
                      : p.target
                        ? "Private request"
                        : service
                          ? "Service"
                          : "Standard job"}
                </small>
              </div>
              <OwnerMenu p={p} />
            </article>
          );
        })}
      </div>
      {!marked.length &&
        ["Cancelled", "Expired"]
          .filter((k) => k === tab || tab === "All jobs")
          .map((k) => {
            const list = rows.filter((p) => group(p, k) && !activeOrder(s, p));
            return (
              !!list.length && (
                <button
                  key={k}
                  className="clearList"
                  onClick={() => bulk("delete", list)}
                >
                  <Trash2 /> Clear all {k.toLowerCase()}{" "}
                  {service ? "services" : "jobs"} ({list.length})
                </button>
              )
            );
          })}
    </section>
  );
}
export function Proposals() {
  const { s } = useApp();
  const offers = s.offers.filter((o) => o.provider === s.me?.id);
  const requests = s.posts.filter(
    (p) => p.target === s.me?.id && !offers.some((o) => o.post === p.id),
  );
  return (
    <div className="stack">
      {requests.map((p) => (
        <Link key={p.id} to={url(p)} className="card between">
          {p.terms.title}
          <ArrowUpRight />
        </Link>
      ))}
      {offers.map((o) => {
        const p = s.posts.find((x) => x.id === o.post),
          mine = (o.author || o.provider) === s.me?.id;
        const pending = o.status === "pending" && Date.parse(o.expires) > s.now;
        return (
          <article className="card stack" key={o.id}>
            <div className="between">
              {p ? (
                <Link to={url(p)}>{p.terms.title}</Link>
              ) : (
                <strong>
                  {s.orders.find((x) => x.post === o.post)?.terms.title ||
                    "Closed request"}
                </strong>
              )}
              <b>{o.cents ? money(o.cents) : ""}</b>
            </div>
            <small>
              {mine ? "Your proposal" : "Client counteroffer"} · {o.status} ·{" "}
              {date(o.created)}
            </small>
            {pending && mine && !o.agreed && p && (
              <Action
                path="withdraw"
                data={{ id: o.id, post: p.id, version: p.version }}
                ask="Withdraw this proposal?"
              >
                Withdraw proposal
              </Action>
            )}
            {["declined", "withdrawn", "stale", "expired", "passed"].includes(
              o.status,
            ) && (
              <Action
                path="hide-offer"
                data={{ id: o.id }}
                ask="Remove this proposal from your personal history?"
              >
                Remove from history
              </Action>
            )}
          </article>
        );
      })}
      {!offers.length && !requests.length && (
        <div className="empty">No proposals yet.</div>
      )}
    </div>
  );
}
