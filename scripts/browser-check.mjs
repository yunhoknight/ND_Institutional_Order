import { chromium } from "playwright";
import assert from "node:assert/strict";
const root =
  process.env.DEMO_URL?.replace(/\/api\/$/, "") || "http://127.0.0.1:8187";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
  headless: true,
});
try {
  const staff = await browser.newPage();
  const user = await browser.newPage();
  await staff.goto(root + "/settings/catalog-imports");
  await staff.getByLabel("비밀번호").fill("local-demo");
  await staff.getByLabel("아이디",{exact:true}).fill("manager");
  await staff.getByRole("button", { name: "로그인", exact: true }).click();
  async function publish(kind) {
    await staff
      .getByLabel("상품 엑셀")
      .setInputFiles("fixtures/" + kind + ".xlsx");
    const done = staff.waitForResponse((r) =>
      r.url().includes("/api/admin/publish/"),
    );
    await staff.getByText("활성본으로 게시").click();
    assert.equal((await done).status(), 200);
  }
  await publish("normal");
  await user.goto(root + "/");
  await user.getByRole("navigation", {name:"기관 주문 서비스"}).getByRole("link", {name:"주문 접수",exact:true}).click();
  await user.getByLabel("기관명", { exact: true }).fill("가상 브라우저 기관");
  await user.getByLabel("주문자명").fill("가상 담당자");
  await user.getByLabel("연락처", { exact: true }).fill("01000000000");
  await user
    .getByLabel("상품 링크", { exact: true })
    .fill("https://market.example/product?id=A");
  await user.getByRole("button", { name: "조회", exact: true }).click();
  await user.getByLabel("옵션", { exact: true }).selectOption("01");
  await user.getByLabel("수량", { exact: true }).fill("3");
  for (const [name, value] of Object.entries({
    수령인: "가상 원본",
    "수령인 연락처": "01000000000",
    우편번호: "01234",
    기본주소: "가상로 1",
  }))
    await user.getByLabel(name, { exact: true }).fill(value);
  await user.getByRole("button", { name: "상품 복제", exact: true }).click();
  assert.equal(
    await user.getByLabel("수령인", { exact: true }).nth(1).inputValue(),
    "",
  );
  await user.getByText("위 배송지 복사").click();
  assert.equal(
    await user.getByLabel("수령인", { exact: true }).nth(1).inputValue(),
    "가상 원본",
  );
  await user.getByLabel("수량", { exact: true }).nth(1).fill("7");
  assert.equal(await user.getByRole("button", {name:"전체 복제"}).count(), 0);
  await user.getByRole("button", {name:"행 추가"}).click();
  const third = user.locator(".grid tbody tr").nth(2);
  const copyAbove = third.getByRole("button",{name:"위 상품 복사",exact:true});
  assert.equal(await copyAbove.count(),0);
  await third.getByLabel("수령인",{exact:true}).fill("별도 수령인");
  await third.getByLabel("기본주소",{exact:true}).fill("별도 배송지");
  await copyAbove.click();
  assert.equal(await user.locator(".grid tbody tr").count(),3);
  assert.equal(await third.getByLabel("상품 링크",{exact:true}).inputValue(),"https://market.example/product?id=A");
  assert.equal(await third.getByLabel("옵션",{exact:true}).inputValue(),"01");
  assert.equal(await third.getByLabel("수량",{exact:true}).inputValue(),"7");
  assert.equal(await third.getByLabel("수령인",{exact:true}).inputValue(),"별도 수령인");
  assert.equal(await third.getByLabel("기본주소",{exact:true}).inputValue(),"별도 배송지");
  user.once("dialog", (d) => d.accept());
  await user.getByRole("button", { name: "삭제", exact: true }).last().click();
  await publish("changed");
  await user.getByText("주문 접수하기").click();
  await user.getByText("변경 가격 확인 후 접수").waitFor();
  assert.ok((await user.locator("main").innerText()).includes("9,500원"));
  await user.setViewportSize({ width: 390, height: 844 });
  const delivery = user.getByLabel("수령인", { exact: true }).first();
  await delivery.focus();
  await user.keyboard.press("Tab");
  assert.equal(
    await user.locator(":focus").getAttribute("aria-label"),
    "수령인 연락처",
  );
  assert.equal(
    await user
      .locator(".grid tbody tr")
      .first()
      .evaluate((e) => getComputedStyle(e).display),
    "grid",
  );
  await user.getByText("변경 가격 확인 후 접수").click();
  await user.getByText("주문이 접수되었습니다").waitFor();
  const receipt = await user.locator("main").innerText();
  const no = receipt.match(/\bN\d{4}-\d{5}\b/)[0];
  const visitor = await browser.newPage();
  await visitor.goto(root + "/request-order");
  assert.equal(await visitor.getByRole("link", {name:"환경설정"}).count(), 0);
  await visitor.getByRole("link", {name:"기관 주문 홈",exact:true}).click();
  await visitor.getByRole("navigation", {name:"기관 주문 서비스"}).getByRole("link", {name:"이전 주문 조회",exact:true}).click();
  const org = visitor.getByLabel("기관명"), phone = visitor.getByLabel("담당자 연락처");
  await org.fill("가상 브라우저 기관");
  await phone.fill("010-0000-0001");
  const lookup = visitor.getByRole("button", {name:"주문 조회"});
  await lookup.click();
  await visitor.getByText("입력한 정보와 일치하는 접수 내역이 없습니다.").waitFor();
  await org.fill("다른 기관");
  await phone.fill("010-0000-0000");
  await lookup.click();
  await visitor.getByText("입력한 정보와 일치하는 접수 내역이 없습니다.").waitFor();
  await org.fill("가상 브라우저 기관");
  await lookup.click();
  await visitor.getByRole("row").filter({hasText:no}).getByText("주문 접수 · 담당자 확인 대기").waitFor();
  assert.equal(await visitor.getByText("가상 원본").count(),0);
  await staff.goto(root + "/admin");
  const listing = await (await staff.request.get(root + "/api/orders")).json();
  const total = listing.reduce((sum, order) => sum + order.sale_total, 0);
  const amount = staff.locator(".order-metrics > div").filter({has:staff.getByText("총 주문금액",{exact:true})});
  await amount.getByText(total.toLocaleString("ko-KR")+"원",{exact:true}).waitFor();
  const savings = listing.reduce((sum, order) => sum + order.sale_total - order.discount_total, 0);
  const savingsMetric = staff.locator(".order-metrics > div").filter({has:staff.getByText("예상 할인합계",{exact:true})});
  await savingsMetric.getByText(savings.toLocaleString("ko-KR")+"원",{exact:true}).waitFor();
  await staff.goto(root + "/orders");
  await staff.getByText("가상 브라우저 기관 · " + no, { exact: true }).click();
  await staff.getByText("접수 당시 정보").waitFor();
  const verify = staff.getByRole("button",{name:"가상 나주배 농원 확인",exact:true});
  await verify.click();
  await staff.getByRole("button",{name:"가상 나주배 농원 확인 완료",exact:true}).waitFor();
  await staff.reload();
  const done = staff.getByRole("button",{name:"가상 나주배 농원 확인 완료",exact:true});
  await done.waitFor();
  assert.ok(await done.isDisabled());
  assert.ok(
    (await staff.locator("main").innerText()).includes(
      "할인 9500원 · 주문 10 / 배정 10",
    ),
  );
  console.log(
    "PASS browser: Excel publish → option selection → shipping copy/clone → changed-price reconfirmation → receipt → admin detail; mobile row and keyboard.",
  );
} finally {
  await browser.close();
}
