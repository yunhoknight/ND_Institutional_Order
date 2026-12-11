import assert from "node:assert/strict";
import { chromium } from "playwright";

// Uses the attached national index and the isolated H2 demo seed.
const base="http://127.0.0.1:8191";
const browser=await chromium.launch({channel:"msedge"});
try {
  const page=await browser.newPage();
  const post=(path,data,extra={})=>page.request.post(base+"/api/public/"+path,{data,
    headers:{"X-Demo-Request":"1",...extra}});
  const street="서울특별시 강남구 선릉로8길 13";
  const response=await post("postcodes/check",[
    {zip:"06325",address:street}, {zip:"01234",address:street}, {zip:"00000",address:street},
    {zip:"6325",address:street}, {zip:"06325",address:"서울 강남구 개포동 164-5"},
    {zip:"06325",address:"가상 주소"}, {zip:"59222",address:"전남광주통합특별시 강진군 강진읍 교촌길 49-3"},
  ]);
  assert.equal(response.status(),200,await response.text());
  const checks=await response.json();
  assert.deepEqual(checks.map(x=>x.status),["matched","mismatch","unknown","format","matched","unverified","matched"]);
  assert.deepEqual(checks.slice(1,4).map(x=>x.suggested),["06325","06325","06325"]);
  const link="https://market.example/product?id=A";
  const {revision}=await(await post("resolve",{link})).json();
  const shipment={buyer:{org:"가상 기관",contact:"가상 담당자",phone:"01000000000",payment:"신용카드"},
    rows:[{id:"synthetic",link,option:"01",qty:3,revision,delivery:{name:"가상 수령",phone:"01000000000",zip:"01234",address:street}}]};
  for (const path of ["validate","submit"]) {
    const bad=await post(path,shipment,{"Idempotency-Key":crypto.randomUUID()});
    assert.equal(bad.status(),422);assert.match((await bad.json()).details,/1행.*06325/);
  }
  shipment.rows[0].delivery.zip="06325";
  assert.equal((await post("validate",shipment)).status(),200);
  await page.goto(base+"/request-order");
  await page.getByRole("button",{name:"배송지 엑셀 붙여넣기"}).click();
  const dialog=page.getByRole("dialog");
  await dialog.getByLabel("엑셀 배송지 범위").fill("우편번호\t기본주소\n01234\t"+street);
  await dialog.getByRole("button",{name:"배송지 1행 적용"}).click();
  const grid=page.locator(".grid");
  await grid.getByRole("button",{name:"추천 06325 적용"}).click();
  await grid.getByText("주소와 우편번호가 일치합니다.").waitFor();
  assert.equal(await grid.getByLabel("우편번호",{exact:true}).inputValue(),"06325");
  await grid.getByLabel("우편번호",{exact:true}).fill("99999");
  await grid.getByText("주소 자료에 없는 우편번호입니다.").waitFor();
  console.log("PASS format, leading zero, road/lot/merged region, missing and wrong postcode, server submission guard, Excel paste and correction");
} finally { await browser.close(); }
