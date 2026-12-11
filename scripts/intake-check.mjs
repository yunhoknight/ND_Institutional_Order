import assert from "node:assert/strict";
import { req, login, publish, preview } from "./catalog-check.mjs";
await login("manager");
const buyer = {
  org: "가상 기관",
  contact: "테스트 담당",
  phone: "010-0000-0000",
  payment: "법인카드",
};
const address = {
  name: "가상 수령인",
  phone: "010-0000-0000",
  zip: "01234",
  address: "가상로 1",
  detail: "",
  memo: "",
};
const base = await publish("normal");
const rows = ["A", "A", "B"].map((code, i) => ({
  id: "row-" + i,
  link: "https://market.example/product?id=" + code,
  option: code === "A" ? "01" : "BASE",
  qty: [3, 7, 2][i],
  revision: base.revision,
  delivery: { ...address, memo: "가상 행 " + i },
  sale: 1,
}));
const data = { buyer, rows };
const key = crypto.randomUUID();
const lookup = await req("public/resolve", { link: rows[0].link });
assert.ok(!JSON.stringify(lookup).includes("S01"));
await req(
  "public/resolve",
  { link: "https://localhost/product?id=A" },
  null,
  422,
);
await req("public/validate", { buyer: { ...buyer, org: "" }, rows }, null, 422);
await req(
  "public/validate",
  { buyer, rows: [{ ...rows[0], qty: 101 }] },
  null,
  422,
);
const price = await req("public/validate", { buyer, rows: [rows[0]] });
assert.deepEqual(price, { sale: 30000, discount: 27000 });
assert.equal((await req("public/validate", data)).discount, 106000);
const saved = await req("public/submit", data, key, 201);
assert.equal(saved.sale, 116000);
assert.equal((await req("public/receipt/" + saved.id)).discount_total, 106000);
const raceKey = crypto.randomUUID();
const concurrent = async () => {
  const result = await fetch(
    (process.env.DEMO_URL || "http://127.0.0.1:8187/api/") + "public/submit",
    {
      method: "POST",
      headers: await headers(raceKey),
      body: JSON.stringify(data),
    },
  );
  return [result.status, await result.json()];
};
const { headers } = await import("./catalog-check.mjs");
const pair = await Promise.all([concurrent(), concurrent()]);
assert.deepEqual(pair.map((x) => x[0]).sort(), [200, 201]);
assert.equal(pair[0][1].id, pair[1][1].id);
assert.equal(pair[0][1].number, pair[1][1].number);
const burst = await Promise.all(Array.from({length: 12}, () =>
  req("public/submit", data, crypto.randomUUID(), 201)));
const numbers = burst.map(r => r.number);
assert.equal(new Set(numbers).size, numbers.length);
assert.ok(numbers.every(n => /^N\d{4}-\d{5}$/.test(n)));
const changed = await preview("changed");
const [, res] = await Promise.all([
  req("admin/publish/" + changed.id, {}),
  fetch(
    (process.env.DEMO_URL || "http://127.0.0.1:8187/api/") + "public/submit",
    {
      method: "POST",
      headers: await headers(crypto.randomUUID()),
      body: JSON.stringify(data),
    },
  ),
]);
assert.ok([201, 409].includes(res.status));
if (res.status === 201) assert.equal((await res.json()).discount, 106000);
assert.equal((await req("public/submit", data, key)).number, saved.number);
await req(
  "public/submit",
  { ...data, buyer: { ...buyer, org: "변경" } },
  key,
  409,
);
await req("public/submit", data, crypto.randomUUID(), 409);
const outsider = await fetch(
  (process.env.DEMO_URL || "http://127.0.0.1:8187/api/") +
    "public/receipt/" +
    saved.id,
);
assert.equal(outsider.status, 404);
console.log(
  "PASS intake: A 3+7, B 2; server price, quantity, scope, simultaneous retries, publish/submit race, replay after change. Order",
  saved.number,
);
