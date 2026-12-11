import assert from "node:assert/strict";
import { chromium } from "playwright";
const root =
  process.env.DEMO_URL?.replace(/\/api\/$/, "") || "http://127.0.0.1:8187";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const page = await browser.newPage();
  await page.goto(root + "/orders");
  await page.getByLabel("비밀번호").fill("local-demo");
  await page.getByLabel("아이디",{exact:true}).fill("manager");
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await page.getByText("신규 주문 등록").click();
  const form = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "관리자 주문등록" }) });
  await form.getByLabel("기관명", { exact: true }).fill("가상 남도연수원");
  await form.getByText("최근 연락처 불러오기").click();
  await page.waitForFunction(
    () => document.querySelector("section input[list]") !== null,
  );
  await form.getByLabel("주문자명", { exact: true }).fill("가상 담당 변경");
  await form.getByLabel("연락처", { exact: true }).fill("01000000001");
  await form.getByLabel("주문 엑셀").setInputFiles("fixtures/order.xlsx");
  await form.getByText("파일 검증 완료").waitFor();
  await form.getByText("수기로 편집").click();
  await form.getByLabel("주문 상품 1 할인단가", { exact: true }).fill("8900");
  await form.getByLabel("주문 상품 1 업체명", { exact: true }).fill("가상 공급 협동조합");
  await form.getByRole("button", { name: "주문 등록", exact: true }).click();
  await page.getByRole("heading", { name: "접수 당시 정보" }).waitFor();
  assert.ok((await page.locator("main").innerText()).includes("할인 8900원"));
  assert.ok((await page.locator("main").innerText()).includes("관리자 수기"));
  await page.getByRole("heading",{name:"현재 배송 배정"}).waitFor();
  assert.equal(await page.getByRole("button",{name:"가상 공급 협동조합 확인",exact:true}).count(),1);
  assert.ok(await page.getByRole("link",{name:"견적서 미리보기 · 출력"}).isVisible());
  assert.equal(await page.getByRole("button",{name:"배송지 확정 및 대량주문 양식 생성"}).count(),0);
  console.log("PASS manual order and intake snapshot, read-only allocations and quotation entry.");
} finally {
  await browser.close();
}
