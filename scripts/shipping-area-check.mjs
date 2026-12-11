import assert from "node:assert/strict";
import { chromium } from "playwright";

// Uses the 261122 shipping catalog and the local national postcode index.
const base = process.env.DEMO_URL || "http://127.0.0.1:8193";
const browser = await chromium.launch({channel:"msedge"});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(12000);
  const cases = [
    ["06325","서울 강남구 선릉로8길 13","REGULAR"],
    ["63283","제주특별자치도 제주시 사라봉3길 20-1","JEJU"],
    ["23105","인천 옹진군 대청면 대청로 22","REMOTE"],
    ["33418","","UNKNOWN"],
    ["33418","충남 보령시 교동길 11","REGULAR"],
    ["33418","충남 보령시 금오농장길 100-10","REMOTE"],
    ["06325","제주특별자치도 제주시 사라봉3길 20-1","UNKNOWN"],
    ["56349","전북특별자치도 부안군 위도면 거륜길 2","UNKNOWN"],
  ];
  const response = await page.request.post(base+"/api/public/postcodes/check",{
    headers:{"X-Demo-Request":"1"},data:cases.map(([zip,address])=>({zip,address}))
  });
  assert.equal(response.status(),200);
  assert.deepEqual((await response.json()).map(r=>r.shippingArea),cases.map(r=>r[2]));
  await page.goto(base+"/request-order");
  const grid = page.locator(".grid");
  const link = grid.getByLabel("상품 링크",{exact:true}).first();
  const row = grid.locator("tbody tr").first();
  const fee = row.locator('[data-label="배송비"]');
  const extra = row.locator('[data-label="추가배송비"]');
  const labels = await grid.locator("thead tr").last().locator("th").allTextContents();
  assert.deepEqual(labels.slice(4,9), ["수량","배송비","추가배송비","판매단가","할인단가"]);
  assert.equal(await fee.innerText(),"—");
  assert.equal(await extra.innerText(),"—");
  await link.fill("https://www.jnmall.kr/product/1-55");
  await link.press("Enter");
  await fee.getByText("3,000원",{exact:true}).waitFor();
  const trigger = fee.getByRole("button",{name:"배송 조건"});
  await trigger.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog",{name:"배송 조건"});
  await dialog.waitFor();
  assert.ok(await dialog.evaluate(el=>el.matches(":modal")));
  assert.match(await dialog.innerText(),/35,000원 이상/);
  assert.match(await dialog.innerText(),/제주 추가배송비\s+5,000원/);
  await page.keyboard.press("Escape");
  await dialog.waitFor({state:"detached"});
  assert.ok(await trigger.evaluate(el=>document.activeElement === el));
  await extra.filter({hasText:"배송지 입력"}).waitFor();
  const qty = row.getByLabel("수량",{exact:true});
  await qty.fill("12");
  await fee.getByText("0원",{exact:true}).waitFor();
  await qty.fill("1");
  await fee.getByText("3,000원",{exact:true}).waitFor();
  const addr = grid.getByLabel("기본주소",{exact:true}).first();
  for (const [index,expected] of [[1,"5,000원\n제주"],[0,"0원\n일반지역"],
                                  [2,"5,000원\n도서산간"],[6,"확인 필요"]]) {
    await grid.getByLabel("우편번호",{exact:true}).first().fill(cases[index][0]);
    await addr.fill(cases[index][1]);
    await page.waitForFunction(expected=>document.querySelector('tbody td[data-label="추가배송비"]')?.innerText.trim() === expected,expected);
  }
  const zip = row.getByLabel("우편번호",{exact:true});
  await row.getByRole("button",{name:"추천 63283 적용"}).waitFor();
  const border = el => getComputedStyle(el).borderTopColor;
  for (const field of [addr,zip]) {
    assert.equal(await field.getAttribute("aria-invalid"),"true");
    assert.equal(await field.evaluate(border),"rgb(180, 35, 24)");
  }
  await row.getByRole("button",{name:"추천 63283 적용"}).click();
  await row.getByText("주소와 우편번호가 일치합니다.",{exact:true}).waitFor();
  assert.notEqual(await addr.evaluate(border),"rgb(180, 35, 24)");
  assert.notEqual(await zip.evaluate(border),"rgb(180, 35, 24)");
  await addr.fill("가상 배송지");
  await row.getByText(/주소 일치를 확인할 수 없습니다/).waitFor();
  assert.equal(await addr.evaluate(border),"rgb(180, 35, 24)");
  await addr.fill(cases[1][1]);
  await row.getByText("주소와 우편번호가 일치합니다.",{exact:true}).waitFor();
  await link.fill("https://www.jnmall.kr/product/48-68");
  await link.press("Enter");
  await grid.getByLabel("우편번호",{exact:true}).first().fill(cases[1][0]);
  await extra.filter({hasText:"배송 불가"}).waitFor();
  await page.setViewportSize({width:390,height:844});
  await trigger.click();
  await dialog.waitFor();
  assert.match(await dialog.innerText(),/제주 추가배송비\s+배송 불가/);
  assert.ok(await dialog.evaluate(el=>el.scrollWidth <= el.clientWidth));
  await dialog.getByRole("button",{name:"닫기"}).click();
  await dialog.waitFor({state:"detached"});
  assert.ok(await trigger.evaluate(el=>document.activeElement === el));
  console.log("PASS published fees, regional availability, mixed postcodes, mismatched addresses and source discrepancies");
} finally {
  await browser.close();
}
