import assert from "node:assert/strict";
import { chromium } from "playwright";

// Use the isolated, seeded test server, not the user's working template.
const root = "http://127.0.0.1:8191";
const browser = await chromium.launch({ channel: "msedge" });
try {
  const page = await browser.newPage();
  const http = page.context().request;
  const post = (path, data) => http.post(root + "/api/" + path, {
    data, headers: {"X-Demo-Request":"1"},
  });
  const path = "settings/quote-template";
  for (const user of ["operator", "uploader"]) {
    await post("login",{user,password:"local-demo"});
    assert.equal((await http.get(root+"/api/"+path)).status(),403);
    assert.equal((await post(path,{})).status(),403);
  }
  await post("login",{user:"manager",password:"local-demo"});
  const previous = await (await http.get(root+"/api/"+path)).json();
  assert.equal((await post(path,{...previous,company:" "})).status(),422);
  await page.goto(root+"/orders");
  await page.getByRole("link",{name:"환경설정",exact:true}).click();
  await page.getByRole("navigation",{name:"환경설정 하위 메뉴"}).waitFor();
  assert.deepEqual(await page.getByRole("navigation",{name:"환경설정 하위 메뉴"}).getByRole("link").allTextContents(),["상품 게시","양식관리","담당자 계정 관리"]);
  await page.getByRole("link",{name:"양식관리"}).click();
  const fields = {
    "상호 (필수)":"가상 공급자","사업자등록번호":"1234567890","대표자":"가상 대표",
    "사업장소재지":"가상로 10","전화번호":"000-000-0000","이메일":"quote@example.invalid",
    "송금계좌번호":"가상은행 000-001-002",
  };
  for (const [label,value] of Object.entries(fields))
    await page.getByLabel(label,{exact:true}).fill(value);
  await page.getByRole("button",{name:"저장",exact:true}).click();
  await page.getByText("공급자 정보를 저장했습니다.").waitFor();
  assert.equal((await post(path,previous)).status(),409);
  await page.reload();
  await page.locator('input[value="가상 공급자"]').waitFor();
  assert.equal(await page.getByLabel("송금계좌번호").inputValue(),"가상은행 000-001-002");
  const [order]=await (await http.get(root+"/api/orders")).json();
  await page.goto(root+"/orders/"+order.id+"?view=quote");
  await page.emulateMedia({media:"print"});
  const issuer=page.locator(".quote-paper .issuer");
  for (const v of ["가상 공급자","123-45-67890","가상 대표","가상로 10","000-000-0000","quote@example.invalid"])
    await issuer.getByText(v,{exact:true}).waitFor();
  await page.locator(".quote-foot").getByText("* 송금 계좌번호 : 가상은행 000-001-002",{exact:true}).waitFor();
  await page.pdf({path:".local/quote-supplier-check.pdf",preferCSSPageSize:true,printBackground:true});
  console.log("PASS manager save, reload, registration normalization, concurrent edit protection, access control and all six print fields");
} finally {await browser.close();}
