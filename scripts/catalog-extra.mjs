import assert from "node:assert/strict";
import { login, preview, req, publish } from "./catalog-check.mjs";
await login("manager");
const x = await publish("normal");
const slow = await preview("normal");
await publish("changed");
await req("admin/publish/" + slow.id, {}, null, 409);
const s = await req("admin/catalog");
const rb = await req("admin/rollback", {
  batch: x.batch_id,
  revision: s.active.revision,
});
assert.ok(rb.revision > s.active.revision);
assert.equal(
  (await req("public/resolve", { link: "https://market.example/product?id=B" }))
    .options[0].discount,
  8000,
);
console.log(
  "PASS stale preview rejected, rollback history and active snapshot",
);
