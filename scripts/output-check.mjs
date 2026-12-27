import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { proofFile } from "./proof-fixture.mjs";

// Run against a dedicated h2-demo test instance (README).
const root = "http://127.0.0.1:8191";
const browser = await chromium.launch({ channel: "msedge" });
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const client = page.context().request,
    headers = { "X-Demo-Request": "1" };
  async function post(path, data, more = {}) {
    return client.post(root + "/api/" + path, {
      data,
      headers: { ...headers, ...more },
    });
  }
  async function login(user) {
    assert.equal(
      (await post("login", { user, password: "local-demo" })).status(),
      200,
    );
  }
  await login("manager");
  const buyer = {
    org: "가상 교육연수원",
    contact: "가상 주문자",
    phone: "01000000000",
    payment: "법인카드",
    email: "demo@example.invalid",
  };
  const manual = {
    items: [
      {
        상품행키: "I1",
        상품코드: "00189",
        상품명: "한과 만들기 체험 꾸러미",
        옵션조합코드: "01",
        "옵션명/값": "기본 구성",
        공급업체코드: "S01",
        과세구분: "과세",
        판매단가: "16000",
        할인단가: "15000",
        수량: "5",
        기본배송비: "3000",
        무료배송기준금액: "40000",
        제주배송여부: "Y",
        제주지역배송비: "4000",
      },
      {
        상품행키: "I2",
        상품코드: "001",
        상품명: "가상 나주배",
        옵션조합코드: "BASE",
        "옵션명/값": "",
        공급업체코드: "S02",
        과세구분: "면세",
        판매단가: "10000",
        할인단가: "9000",
        수량: "1",
      },
    ],
    destinations: ["D1", "D2"].map((key, i) => ({
      배송지키: key,
      수령인: "가상 수령" + (i + 1),
      연락처: "01000000000",
      우편번호: i === 0 ? "63000" : "01000",
      기본주소: "가상로 " + (i + 1),
      상세주소: "교육실",
      배송요청: "방문 전 연락",
    })),
    matches: [
      ["I1", "D1", "3"],
      ["I1", "D2", "2"],
      ["I2", "D2", "1"],
    ].map(([i, d, q]) => ({ 상품행키: i, 배송지키: d, 수량: q })),
  };
  const created = await post(
    "orders",
    { buyer, manual },
    { "Idempotency-Key": crypto.randomUUID() },
  );
  assert.equal(created.status(), 200, await created.text());
  const { id } = await created.json();
  const path = "orders/" + id,
    download = root + "/api/" + path + "/bulk.xlsx";
  assert.equal((await client.get(download)).status(), 409);
  const inputs = {
    version: 1,
    payment: "신용카드",
    email: buyer.email,
    evidence: "",
    products: [
      {
        item: "I1",
        code: "00189",
        option: "01",
        supplierName: "",
        supplyPrice: null,
      },
      {
        item: "I2",
        code: "001",
        option: "",
        supplierName: "",
        supplyPrice: null,
      },
    ],
    freight: [
      { item: "I1", destination: "D1", amount: 2100 },
      { item: "I1", destination: "D2", amount: 1000 },
      { item: "I2", destination: "D2", amount: 1900 },
    ],
  };
  await login("operator");
  assert.equal((await post(path + "/confirm", inputs)).status(), 403);
  await login("manager");
  assert.equal(
    (await post(path + "/confirm", { ...inputs, version: 0 })).status(),
    409,
  );
  assert.equal(
    (await post(path + "/confirm", { ...inputs, freight: [] })).status(),
    422,
  );
  await page.goto(root + "/" + path);
  assert.equal((await post(path + "/confirm", inputs)).status(),422);
  const delivery = page.locator(".delivery-fees");
  await delivery.getByText("합계 7,000원").waitFor();
  await delivery.getByText("배송 조건").first().click();
  await page.getByRole("dialog").getByText("40,000원 이상").waitFor();
  await page.getByRole("button",{name:"닫기", exact:true}).click();
  await delivery.getByLabel("1행 배송비",{exact:true}).fill("1000");
  await delivery.getByLabel("1행 추가배송비").fill("1100");
  await delivery.getByLabel("2행 배송비",{exact:true}).fill("1000");
  await delivery.getByLabel("3행 배송비",{exact:true}).fill("1000");
  await delivery.getByLabel("3행 추가배송비").fill("900");
  await delivery.getByText("배송비 저장").click();
  await page.getByText("배송비를 저장했습니다").waitFor();
  await page.reload();
  await delivery.getByText("합계 5,000원").waitFor();
  await page.getByText("견적서 미리보기 · 출력").click();
  const scenario = process.argv[2] ?? "15";
  assert.ok(["10","15","percent","fixed"].includes(scenario));
  const custom = scenario === "percent" || scenario === "fixed";
  const expected = { "10":86000, "15":81500, percent:83750, fixed:82654 }[scenario];
  const note = { "10":"10%", "15":"15%", percent:"12.5%", fixed:"12,346원" }[scenario];
  const totalText = expected.toLocaleString("ko-KR") + "원";
  await page.getByLabel("확정 할인율").selectOption(custom ? "other" : scenario);
  if (custom) {
    const terms = {version:2,issued:"2026-11-20",validUntil:"2026-12-20",shipping:5000};
    for (const invalid of [{customRate:100.01},{customRate:0.005},{fixedDiscount:90001},{fixedDiscount:-1},{rate:15,fixedDiscount:10}])
      assert.equal((await post(path+"/quote",{...terms,...invalid})).status(),422);
    await page.getByLabel("할인 방식").selectOption(scenario);
    await page.getByLabel(scenario === "fixed" ? "주문 전체 할인금액 (원)" : "직접 입력 할인율 (%)")
      .fill(scenario === "fixed" ? "12346" : "12.5");
  }
  const discountNote = page.locator(".quote-foot").getByText("* 대량주문 할인 "+note+" 적용", { exact: true });
  assert.equal(await discountNote.count(), 0);
  assert.equal(await page.getByLabel("배송비 (원)",{exact:true}).inputValue(),"3,000");
  assert.equal(await page.getByLabel("추가배송비 (원)").inputValue(),"2,000");
  await page.getByRole("button",{name:"견적 금액 확정",exact:true}).click();
  await page.getByText("견적 금액을 저장했습니다.").waitFor();
  assert.equal((await post(path+"/edit",{version:3,fees:[
    {item:"I1", destination:"D1", base:0, extra:0}
  ]})).status(),422);
  await page.reload();
  await page.locator(".quote-foot b").filter({hasText:totalText}).waitFor();
  await discountNote.waitFor();
  const quoteRows = await page.locator(".quote-items > tbody:first-of-type tr").evaluateAll(rows =>
    rows.map(row => Array.from(row.cells, cell => cell.textContent.trim())));
  const feeIndex = quoteRows.findIndex(row => row[1] === "└ 배송비");
  assert.ok(feeIndex > 0);
  assert.equal(quoteRows[feeIndex-1][0],"00189");
  assert.deepEqual(quoteRows.filter(row => row[1].startsWith("└ ")).map(row =>
    [row[0],row[1],row[4],row[5],row[6]]), [
      ["00189","└ 배송비","1,818","182","2,000"],
      ["00189","└ 추가배송비","1,000","100","1,100"],
      ["001","└ 배송비","1,000","0","1,000"],
      ["001","└ 추가배송비","900","0","900"],
    ]);
  assert.equal(quoteRows[feeIndex+2][0],"001");
  assert.equal(await page.getByLabel("확정 할인율").inputValue(),custom ? "other" : scenario);
  if (custom) assert.equal(await page.getByLabel("할인 방식").inputValue(),scenario);
  assert.equal((await post(path + "/confirm", inputs)).status(),409);
  assert.equal((await post(path + "/confirm", {...inputs,version:3,discountRate:10})).status(),422);
  await page.getByRole("link",{name:/주문 상세/}).click();
  await page.getByRole("link",{name:"결제관리 열기"}).click();
  await page.getByLabel("확정 결제수단").selectOption("계좌이체");
  assert.equal(await page.getByRole("option",{name:"무통장입금"}).count(),0);
  await page.getByLabel("증빙 종류 (선택)").selectOption("현금영수증");
  assert.ok(await page.getByRole("button",{name:"결제완료 처리"}).isDisabled());
  const paymentPath=root+"/api/"+path+"/payment";
  const listPage = await page.context().newPage();
  await listPage.goto(root + "/payments");
  const paymentRow = listPage.locator("tbody tr").filter({has: listPage.locator(`a[href="/payments/${id}"]`)});
  await paymentRow.getByText("미등록", {exact:true}).waitFor();
  assert.equal(await paymentRow.getByRole("link", {name:/다운로드|미리보기/}).count(), 0);
  assert.equal((await client.get(paymentPath + "/proof?preview=true")).status(), 404);
  const unsupported=await client.post(paymentPath,{headers,multipart:{version:"3",method:"무통장입금",proof:proofFile}});
  assert.equal(unsupported.status(),422);
  const invalid=await client.post(paymentPath,{headers,multipart:{version:"3",method:"신용카드",proof:{...proofFile,buffer:Buffer.from("invalid")}}});
  assert.equal(invalid.status(),422);
  const receiptFile = {...proofFile, name:"가상 결제증빙.png"};
  await page.getByLabel(/결제증빙 파일/).setInputFiles(receiptFile);
  await page.getByRole("button",{name:"결제완료 처리"}).click();
  await page.getByRole("heading",{name:"결제완료",exact:true}).waitFor();
  assert.deepEqual(await (await client.get(paymentPath+"/proof")).body(),proofFile.buffer);
  await listPage.reload();
  await paymentRow.getByText(receiptFile.name, {exact:true}).waitFor();
  const previewResponse = await client.get(paymentPath + "/proof?preview=true");
  assert.match(previewResponse.headers()["content-disposition"], /^inline;/);
  assert.equal(previewResponse.headers()["content-type"], "image/png");
  assert.deepEqual(await previewResponse.body(), receiptFile.buffer);
  await paymentRow.getByRole("button", {name:/미리보기/}).click();
  const paymentPreview = listPage.getByRole("dialog");
  await paymentPreview.locator("iframe").contentFrame().locator("img").waitFor();
  await paymentPreview.getByRole("button",{name:"미리보기 닫기"}).click();
  const [proofDownload] = await Promise.all([
    listPage.waitForEvent("download"), paymentRow.getByRole("link", {name:/다운로드/}).click(),
  ]);
  assert.equal(proofDownload.suggestedFilename(), receiptFile.name);
  assert.deepEqual(await fs.readFile(await proofDownload.path()), receiptFile.buffer);
  await listPage.goto(root + "/orders");
  const orderRow = listPage.getByRole("row").filter({has:listPage.locator(`a[href="/orders/${id}"]`)});
  await orderRow.getByRole("button",{name:/견적서 미리보기/}).click();
  const quotePreview = listPage.getByRole("dialog");
  await quotePreview.locator(".quote-foot b").filter({hasText:totalText}).waitFor();
  await quotePreview.getByRole("button",{name:"미리보기 닫기"}).click();
  const [quotePdf] = await Promise.all([listPage.waitForEvent("download"),
    orderRow.getByRole("button",{name:/견적서 PDF 다운로드/}).click()]);
  assert.match(quotePdf.suggestedFilename(), /^견적서_N\d{4}-\d{5}\.pdf$/);
  await fs.mkdir("output/examples", {recursive:true});
  await quotePdf.saveAs("output/examples/주문목록_견적서.pdf");
  assert.equal((await fs.readFile(await quotePdf.path())).subarray(0,5).toString(), "%PDF-");
  await orderRow.getByRole("button",{name:/결제 영수증 미리보기/}).click();
  const receiptPreview = listPage.getByRole("dialog");
  await receiptPreview.locator("iframe").contentFrame().locator("img").waitFor();
  await receiptPreview.getByRole("button",{name:"미리보기 닫기"}).click();
  const [orderReceipt] = await Promise.all([listPage.waitForEvent("download"),
    orderRow.getByRole("link",{name:/결제 영수증 다운로드/}).click()]);
  assert.deepEqual(await fs.readFile(await orderReceipt.path()),receiptFile.buffer);
  await listPage.close();
  const duplicate=await client.post(paymentPath,{headers,multipart:{version:"3",method:"신용카드",proof:proofFile}});
  assert.equal(duplicate.status(),409);
  assert.equal((await post(path+"/quote",{version:4,rate:10,issued:"2026-11-20",validUntil:"2026-12-20",shipping:0})).status(),409);
  await page.getByRole("link",{name:"발주관리 열기"}).click();
  await page.locator(".dispatch-grid").waitFor();
  assert.equal(await page.locator(".dispatch-grid tbody tr").count(),3);
  await page.getByRole("button",{name:"배송정보·배정 수정"}).click();
  await page.getByLabel("1행 기본주소",{exact:true}).fill("가상 확정주소 101");
  await page.getByLabel("1행 배정수량",{exact:true}).fill("2");
  assert.ok(await page.getByRole("button",{name:"배송지 확정 및 대량주문 양식 생성"}).isDisabled());
  await page.getByLabel("1행 배정수량",{exact:true}).fill("3");
  assert.equal(await page.getByLabel("1행 배송비",{exact:true}).inputValue(),"2100");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button",{name:"배송지 확정 및 대량주문 양식 생성"}).click();
  const button = page.getByText("대량주문 엑셀 내려받기");
  await button.waitFor();
  const final=await (await client.get(root+"/api/"+path)).json();
  assert.equal(final.payment.paid_amount,expected);
  assert.equal(final.confirmation.gross_total,expected);
  assert.equal(final.confirmation.payment_method,"계좌이체");
  assert.deepEqual(final.intake_row[0].original.destinations,manual.destinations);
  assert.equal(final.destination.find(d=>d.dest_key==="D1").details.address,"가상 확정주소 101");
  await fs.mkdir("output/examples", { recursive: true });
  const saved = page.waitForEvent("download");
  await button.click();
  await (await saved).saveAs("output/examples/모의_대량주문.xlsx");
  const again = await client.get(download);
  assert.equal(again.status(), 200);
  assert.deepEqual(
    await again.body(),
    await fs.readFile("output/examples/모의_대량주문.xlsx"),
  );
  assert.equal(
    (await post(path + "/edit", { version: 2, assignee: "operator" })).status(),
    409,
  );
  await page.getByRole("link",{name:"주문 상세",exact:true}).click();
  await page.getByText("견적서 미리보기 · 출력").click();
  await page.locator(".quote-paper").waitFor();
  assert.ok((await page.locator(".quote-foot").innerText()).includes(totalText));
  await page.emulateMedia({ media: "print" });
  assert.ok(await discountNote.isVisible());
  assert.ok(await page.getByLabel("확정 할인율").isDisabled());
  assert.ok(await page.getByLabel("추가배송비 (원)").isDisabled());
  await page.pdf({
    path: "output/examples/모의_견적서.pdf",
    preferCSSPageSize: true,
    printBackground: true,
    displayHeaderFooter: false,
  });
  await login("operator");
  const listWithoutReceipts = await (await client.get(root+"/api/orders")).json();
  const quoteOnly = listWithoutReceipts.find(order => order.id === id);
  assert.ok(quoteOnly.quote_available);
  assert.ok(!("receipt_available" in quoteOnly));
  await login("uploader");
  for (const url of [paymentPath+"/proof", paymentPath+"/proof?preview=true", root+"/api/orders?work=payments"])
    assert.equal((await client.get(url)).status(), 403);
  assert.equal((await client.get(download)).status(), 403);
  assert.equal(
    (await client.get(root + "/api/" + path + "/quote")).status(),
    403,
  );
  console.log(
    "PASS quote PDF, role and version checks, confirmed XLSX download, immutable allocations and repeat export",
  );
} finally {
  await browser.close();
}
