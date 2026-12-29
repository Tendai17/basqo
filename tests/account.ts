const origin = "http://localhost:3100";
export function account() {
  let cookie = "";
  const tab = crypto.randomUUID();
  return async (
    path: string,
    data?: object,
    status = 200,
    key = crypto.randomUUID(),
  ) => {
    const res = await fetch(origin + "/api/" + path, {
      method: data ? "POST" : "GET",
      headers: {
        origin,
        cookie,
        "X-Basqo": "1",
        "X-Basqo-Tab": tab,
        "Content-Type": "application/json",
        "Idempotency-Key": key,
      },
      body: JSON.stringify(data),
    });
    cookie = res.headers.get("set-cookie")?.split(";")[0] ?? cookie;
    if (res.status !== status)
      throw Error(
        path +
          " expected " +
          status +
          " got " +
          res.status +
          " " +
          (await res.text()).slice(0, 150),
      );
    return res.headers.get("content-type")?.includes("json")
      ? res.json()
      : Buffer.from(await res.arrayBuffer());
  };
}
