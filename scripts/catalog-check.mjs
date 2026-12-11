import assert from "node:assert/strict";
import fs from "node:fs/promises";
const base = process.env.DEMO_URL || "http://127.0.0.1:8187/api/";
let cookie = "";
export async function req(path, data, key, expected = 200) {
  const multi = data instanceof FormData;
  const r = await fetch(base + path, {
    method: data === undefined ? "GET" : "POST",
    headers: {
      cookie,
      "X-Demo-Request": "1",
      ...(multi ? {} : { "Content-Type": "application/json" }),
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    body: multi ? data : JSON.stringify(data),
  });
  if (r.headers.has("set-cookie"))
    cookie = r.headers.get("set-cookie").split(";")[0];
  const t = await r.text();
  assert.equal(r.status, expected, t);
  return t ? JSON.parse(t) : {};
}
export const login = (user) => req("login", { user, password: "local-demo" });
export async function preview(kind) {
  const data = new FormData();
  data.set(
    "file",
    new Blob([await fs.readFile("fixtures/" + kind + ".xlsx")]),
    kind + ".xlsx",
  );
  return req("admin/preview", data);
}
export async function publish(kind) {
  const p = await preview(kind);
  assert.deepEqual(p.errors, []);
  return req("admin/publish/" + p.id, {});
}
if (process.argv[1]?.endsWith("catalog-check.mjs")) {
  await login("manager");
  await fs.mkdir("fixtures", { recursive: true });
  for (const kind of ["normal", "invalid", "changed"]) {
    const r = await fetch(base + "admin/examples/" + kind, {
      headers: { cookie },
    });
    assert.equal(r.status, 200);
    await fs.writeFile(
      "fixtures/" + kind + ".xlsx",
      new Uint8Array(await r.arrayBuffer()),
    );
  }
  const a = await publish("normal"),
    bad = await preview("invalid");
  assert.ok(bad.errors.length);
  await req("admin/publish/" + bad.id, {}, null, 422);
  assert.equal((await req("admin/catalog")).active.revision, a.revision);
  const changed = await preview("changed");
  assert.ok(changed.changes.some((x) => x.type === "누락"));
  await req("admin/publish/" + changed.id, {});
  const q = await req("public/resolve", {
    link: "https://market.example/product?id=A&utm_source=test",
  });
  assert.equal(q.options[0].discount, 9500);
  assert.equal(q.options.length, 2);
  await req(
    "public/resolve",
    { link: "https://market.example/product?id=B" },
    null,
    404,
  );
  await login("uploader");
  await req("admin/publish/" + bad.id, {}, null, 403);
  console.log(
    "PASS catalog: valid, invalid, publication, missing, options, tracking, permissions. Revision",
    q.revision,
  );
}
export const headers = (key) => ({
  cookie,
  "Content-Type": "application/json",
  "X-Demo-Request": "1",
  "Idempotency-Key": key,
});
