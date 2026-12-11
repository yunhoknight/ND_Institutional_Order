import assert from "node:assert/strict";
import { chromium } from "playwright";
import { login, publish } from "./catalog-check.mjs";
await login("manager");
await publish("normal");
const root =
  process.env.DEMO_URL?.replace(/\/api\/$/, "") || "http://127.0.0.1:8187";
const br = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const page = await br.newPage();
  await page.goto(root + "/request-order");
  await page.getByText("여러 셀 붙여넣기").click();
  const cells = page.getByLabel("탭으로 구분한 셀");
  const paste =
    "https://market.example/product?id=A\t3\t가상\t01000000000\t01234\t가상로";
  await cells.fill(paste.replace("\t3", "\t-1"));
  assert.ok(await page.getByText("미리보기 적용").isDisabled());
  await cells.fill(paste + "\t상세\t요청\t1");
  await page.getByText("미리보기 적용").click();
  assert.equal(
    await page.getByLabel("수량", { exact: true }).inputValue(),
    "3",
  );
  let arrived, release;
  const started = new Promise((r) => (arrived = r)),
    gate = new Promise((r) => (release = r));
  await page.route("**/api/public/resolve", async (route) => {
    const response = await route.fetch();
    if (route.request().postDataJSON().link.endsWith("=A")) {
      arrived();
      await gate;
    }
    await route.fulfill({ response });
  });
  await page.getByRole("button", { name: "조회", exact: true }).click();
  await started;
  const link = page.getByLabel("상품 링크", { exact: true });
  await link.fill("https://market.example/product?id=B");
  await link.press("Enter");
  await page.getByText("기본상품", { exact: true }).waitFor();
  const oldResponse = page.waitForResponse(
    (r) =>
      r.url().endsWith("/resolve") &&
      r.request().postDataJSON().link.endsWith("=A"),
  );
  release();
  await oldResponse;
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  assert.ok(
    await page.getByText("가상 쌀", { exact: false }).first().isVisible(),
  );
  assert.ok((await page.locator("main").innerText()).includes("24,000원"));
  assert.equal(
    await page.getByLabel("우편번호", { exact: true }).inputValue(),
    "01234",
  );
  console.log(
    "PASS grid: pasted cells/error preview, read-only prices, registered base option, late response ignored.",
  );
} finally {
  await br.close();
}
