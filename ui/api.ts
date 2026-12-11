export async function api(path: string, data?: unknown, key?: string) {
  const file = data instanceof FormData;
  const r = await fetch("/api/" + path, {
    method: data === undefined ? "GET" : "POST",
    headers: {
      "X-Demo-Request": "1",
      ...(!file ? { "Content-Type": "application/json" } : {}),
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    body: file ? data : data === undefined ? undefined : JSON.stringify(data),
  });
  const text = await r.text();
  const obj = text ? JSON.parse(text) : {};
  if (!r.ok)
    throw Object.assign(new Error(obj.error || "요청 실패"), {
      details: obj.details,
      status: r.status,
    });
  return obj;
}
export function message(e: unknown) {
  const error = e as Error & { details?: unknown };
  return [
    error.message,
    typeof error.details === "string"
      ? error.details
      : JSON.stringify(error.details),
  ]
    .filter(Boolean)
    .join(" · ");
}
export async function upload(path: string, f: File) {
  const data = new FormData();
  data.set("file", f);
  return api(path, data);
}
