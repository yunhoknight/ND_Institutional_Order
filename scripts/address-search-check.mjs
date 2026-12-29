import assert from "node:assert/strict";
import { chromium } from "playwright";

// Run against h2-demo. No orders are submitted. Use --live to exercise Kakao.
const live = process.argv.includes("--live");
const browser = await chromium.launch({ channel: "msedge" });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(12000);
  const sdk = "https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js";
  let attempts = 0;
  await page.route(sdk, route => {
    if (++attempts === 1) return route.abort();
    if (live) return route.continue();
    return route.fulfill({ contentType: "application/javascript", body: `
      window.kakao = { Postcode: class {
        constructor(options) { this.options = options; }
        embed(host) {
          const button = document.createElement("button");
          button.textContent = "서울 중구 세종대로 110";
          button.onclick = () => this.options.oncomplete({zonecode:"04524", address:button.textContent});
          host.appendChild(button);
        }
      }};
    ` });
  });
  await page.goto("http://127.0.0.1:8191/request-order");
  const field = (name, i) => page.locator('input[aria-label="'+name+'"]').nth(i);
  await page.getByRole("button", {name:"행 추가", exact:true}).click();
  assert.equal(attempts, 0);
  const open = i => page.getByRole("button", {name:i+"행 주소 검색"}).click();
  await open(1);
  await page.getByText(/직접 입력해 주세요/).first().waitFor();
  await page.getByRole("dialog").getByText("닫기").click();
  await field("우편번호", 0).fill("12345");
  await field("상세주소", 1).fill("3층");
  await open(2);
  const address = "서울 중구 세종대로 110";
  if (live) {
    const frame = page.frameLocator('iframe[title="우편번호서비스 레이어 프레임"]').frameLocator("iframe").first();
    const input = frame.locator("input:visible").first();
    await input.fill(address);
    await input.press("Enter");
    await frame.getByText(address, {exact:false}).first().click();
  } else await page.getByText(address, { exact:true }).click();
  await page.getByRole("dialog").waitFor({state:"hidden"});
  await page.locator('input[aria-label="상세주소"]:focus').waitFor();
  assert.equal(await field("우편번호", 0).inputValue(), "12345");
  assert.equal(await field("기본주소", 0).inputValue(), "");
  assert.equal(await field("우편번호", 1).inputValue(), "04524");
  assert.equal(await field("기본주소", 1).inputValue(), address);
  assert.equal(await field("상세주소", 1).inputValue(), "3층");
  console.log("Address search passed", live ? "Kakao" : "fixture");
} finally { await browser.close(); }
