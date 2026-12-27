import { useEffect, useState, type ReactNode } from "react";

const key = "basqo.tab";
let selector: string;

// sessionStorage survives reloads, but Duplicate Tab and window.open may
// copy it. Hold a lock before the first request to detect an active owner.
function claim(id: string) {
  return new Promise<boolean>((resolve, reject) => {
    navigator.locks
      .request("basqo-tab-" + id, { ifAvailable: true }, (lock) => {
        resolve(!!lock);
        if (lock)
          return new Promise<void>((release) => {
            addEventListener("pagehide", () => release(), { once: true });
          });
      })
      .catch(reject);
  });
}

export async function prepareTab() {
  const prior = sessionStorage.getItem(key);
  const id = prior || crypto.randomUUID();
  if (navigator.locks) {
    selector = id;
    if (!(await claim(id))) {
      selector = crypto.randomUUID();
      if (!(await claim(selector))) throw Error("Unable to reserve tab");
    }
  } else {
    // In older browsers keep only explicit reloads and same-tab OAuth returns.
    const navigation = performance.getEntriesByType("navigation")[0] as
      PerformanceNavigationTiming | undefined;
    selector =
      navigation?.type === "reload" || location.pathname === "/auth/callback"
        ? id
        : crypto.randomUUID();
  }
  if (prior && selector !== prior) sessionStorage.removeItem("testCode");
  sessionStorage.setItem(key, selector);
}

export function tabFetch(path: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers);
  headers.set("X-Basqo-Tab", selector);
  return fetch("/api/" + path, {
    ...options,
    headers,
    mode: "same-origin",
    redirect: "error",
    cache: "no-store",
  });
}

// Native EventSource cannot attach the tab header. Only invalidations are
// sent on this stream. Refetch on connect and after any complete data event.
export function subscribe(refresh: () => void) {
  const control = new AbortController();
  let timer: number | undefined;
  async function connect() {
    try {
      const res = await tabFetch("events", { signal: control.signal });
      if (res.status === 401) {
        refresh();
        return;
      }
      if (!res.ok || !res.body) throw Error();
      refresh();
      const stream = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      while (true) {
        const { done, value } = await stream.read();
        if (done) break;
        buffer += value;
        const parts = buffer.split("\n\n");
        buffer = parts.pop()!;
        if (parts.some((s) => s.startsWith("data:"))) refresh();
      }
    } catch {
      // State polling remains active while the stream is disconnected.
    }
    if (!control.signal.aborted) timer = window.setTimeout(connect, 3000);
  }
  void connect();
  return () => {
    control.abort();
    window.clearTimeout(timer);
  };
}

async function resource(path: string, signal?: AbortSignal) {
  const response = await tabFetch(path, { signal });
  if (!response.ok) throw Error();
  if (
    path !== "state" &&
    response.headers.get("content-type")?.includes("application/json")
  ) {
    // A signed Storage URL is generated only after server authorization.
    // Never forward the tab selector or browser cookies to Storage.
    const { signedUrl } = await response.json();
    const url = new URL(signedUrl);
    if (url.protocol !== "https:") throw Error();
    const file = await fetch(url, {
      signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      redirect: "error",
    });
    if (!file.ok) throw Error();
    return file.blob();
  }
  return response.blob();
}
export function TabImage({
  path,
  alt,
  className,
  expand = false,
}: {
  path: string;
  alt: string;
  className?: string;
  expand?: boolean;
}) {
  const [image, setImage] = useState<{ path: string; url: string }>();
  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    resource(path, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setImage({ path, url });
      })
      .catch(() => {
        if (!controller.signal.aborted) setImage({ path, url: "" });
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);
  if (image?.path !== path) return <small>Loading image…</small>;
  if (!image.url) return <small>Image unavailable</small>;
  const img = <img src={image.url} alt={alt} className={className} />;
  return expand ? (
    <a target="_blank" rel="noreferrer" href={image.url}>
      {img}
    </a>
  ) : (
    img
  );
}
export function TabDownload({
  path,
  filename,
  children,
}: {
  path: string;
  filename: string;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function download() {
    setBusy(true);
    setFailed(false);
    try {
      const file = await resource(path);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button type="button" className="more" disabled={busy} onClick={download}>
        {busy ? "Downloading…" : children}
      </button>
      {failed && <small role="alert">Download failed. Please retry.</small>}
    </>
  );
}
