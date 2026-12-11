import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { proofFile } from "./proof-fixture.mjs";
import { req, login, headers } from "./catalog-check.mjs";
const base = process.env.DEMO_URL || "http://127.0.0.1:8187/api/";
await login("operator");
const orders = await req("orders?channel=" + encodeURIComponent("소비자"));
assert.ok(orders.length);
const order = await req("orders/" + orders[0].id);
assert.equal(order.overview.payment, "법인카드");
assert.equal(order.destination.length, 3);
assert.deepEqual(
  order.intake_row.map((r) => r.original.input.qty),
  [3, 7, 2],
);
assert.equal(order.order_item[0].snapshot.할인단가, "9000");
assert.equal(order.order_item[0].qty, 10);
assert.equal(order.destination[0].details.zip, "01234");
const file = await fetch(base + "orders/example", {
  headers: headers("example-key"),
});
assert.equal(file.status, 200);
await fs.writeFile(
  "fixtures/order.xlsx",
  new Uint8Array(await file.arrayBuffer()),
);
const data = new FormData();
data.set(
  "file",
  new Blob([await fs.readFile("fixtures/order.xlsx")]),
  "order.xlsx",
);
const p = await req("orders/preview", data);
assert.deepEqual(p.errors, []);
assert.ok((await req("orders/preview", data)).duplicate);
const buyer = {
  org: "가상 수기 기관",
  contact: "테스트 주문자",
  phone: "01000000000",
  payment: "기타",
  other: "모의 후불",
};
const saved = await req(
  "orders",
  { buyer, previewId: p.id },
  crypto.randomUUID(),
);
assert.equal(
  (await req("orders", { buyer, previewId: p.id }, crypto.randomUUID())).number,
  saved.number,
);
const d = await req("orders/" + saved.id);
assert.equal(d.channel, "관리자 엑셀");
assert.equal(d.order_item.length, 2);
assert.equal(d.order_item[1].snapshot.할인단가, "8500");
const manual = structuredClone(p.manual);
await req("orders", { buyer, manual }, crypto.randomUUID());
manual.matches[0].수량 = "2";
await req("orders", { buyer, manual }, crypto.randomUUID(), 422);
await req("orders/"+d.id+"/edit",{version:1,matches:manual.matches},null,422);
await login("manager");
const quote=await req("orders/"+d.id+"/quote");
await req("orders/"+d.id+"/quote",{version:1,rate:10,issued:quote.issued,validUntil:quote.validUntil,shipping:0});
const payment=new FormData();
payment.set("method","신용카드");payment.set("version","2");payment.set("proof",new Blob([proofFile.buffer],{type:proofFile.mimeType}),proofFile.name);
await req("orders/"+d.id+"/payment",payment);
await login("operator");
const edit = { version: 3, matches: manual.matches };
const under = await req("orders/" + d.id + "/edit", edit);
assert.equal(
  under.allocation.reduce((a, x) => a + x.qty, 0),
  11,
);
assert.deepEqual(under.intake_row, d.intake_row);
await req("orders/" + d.id + "/edit", edit, null, 409);
manual.matches[0].수량 = "4";
const over = await req("orders/" + d.id + "/edit", {
  version: 4,
  matches: manual.matches,
});
assert.equal(
  over.allocation.reduce((a, x) => a + x.qty, 0),
  13,
);
const checked = await req("orders/" + d.id + "/edit", {
  version: 5,
  supplier: "S01",
  matches: p.manual.matches,
});
assert.equal(checked.checks.length, 1);
await login("uploader");
await req("orders/" + d.id, undefined, null, 403);
await req("orders/example", undefined, null, 403);
console.log(
  "PASS admin: consumer snapshots, Excel/import replay, same code different prices, manual order, allocation ±1, immutable rows, conflict and supplier check.",
);
