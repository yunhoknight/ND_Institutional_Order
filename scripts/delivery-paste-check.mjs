import assert from "node:assert/strict";
import {chromium} from "playwright";

// Writes a synthetic order only to the isolated test instance.
const root="http://127.0.0.1:8191";
const browser=await chromium.launch({channel:"msedge"});
try{
  const page=await browser.newPage();
  await page.goto(root+"/request-order");
  const cell=(label,i=0)=>page.locator(".grid").getByLabel(label,{exact:true}).nth(i);
  const paste=async(label,index,text)=>cell(label,index).evaluate((input,text)=>{
    const clipboardData=new DataTransfer();
    clipboardData.setData("text/plain",text);
    input.focus();
    input.dispatchEvent(new ClipboardEvent("paste",{clipboardData,bubbles:true,cancelable:true}));
  },text);
  const dlg=page.getByRole("dialog");
  await page.getByLabel("기관명",{exact:true}).fill("가상 붙여넣기 기관");
  await page.getByLabel("주문자명",{exact:true}).fill("가상 주문자");
  await page.getByLabel("연락처",{exact:true}).fill("01000000000");
  await cell("상품 링크").fill("https://market.example/product?id=A");
  await page.getByRole("button",{name:"조회",exact:true}).click();
  await cell("옵션").selectOption("01");
  await cell("수량").fill("3");
  await page.getByRole("button",{name:"상품 복제",exact:true}).click();
  await cell("수량",1).fill("7");
  await cell("수령인").fill("기존 수령");
  await cell("상세주소",1).fill("보존할 상세");
  const tsv='우편번호\t수령인\t기본주소\t연락처\t상세주소\t배송메모\r\n01234\t가상 하나\t가상로 1\t01000000001\t101호\t"문 앞\n보관"\r\n02345\t가상 둘\t가상로 2\t01000000002\t\t\r\n';
  await paste("수령인",0,tsv);
  await dlg.getByText("표시된 기존 배송정보 1칸을 바꿉니다.").waitFor();
  await dlg.getByRole("button",{name:"취소"}).click();
  assert.equal(await cell("수령인").inputValue(),"기존 수령");
  await paste("수령인",0,tsv);
  await dlg.getByRole("button",{name:"배송지 2행 적용"}).click();
  assert.equal(await cell("상세주소",1).inputValue(),"보존할 상세");
  assert.equal(await cell("배송 요청사항").inputValue(),"문 앞 보관");
  assert.equal(await cell("우편번호").inputValue(),"01234");
  assert.equal(await cell("수령인",1).inputValue(),"가상 둘");
  assert.equal(await cell("수량",1).inputValue(),"7");
  assert.equal(await cell("옵션",1).inputValue(),"01");

  // Start midway down the grid and midway across the delivery columns.
  await paste("우편번호",1,"03456\t가상로 3\r\n04567\t가상로 4");
  await dlg.getByLabel("추가 행에 시작 행의 상품·옵션·수량 복사").check();
  await dlg.getByRole("button",{name:"배송지 2행 적용"}).click();
  assert.equal(await cell("수량",2).inputValue(),"7");
  assert.equal(await cell("수령인",2).inputValue(),"");
  assert.equal(await cell("기본주소",1).inputValue(),"가상로 3");
  await cell("수령인",2).fill("가상 셋"); await cell("수령인 연락처",2).fill("01000000003");
  await page.getByRole("button",{name:"배송지 엑셀 붙여넣기"}).click();
  await dlg.getByLabel("시작 행").selectOption("3");
  await dlg.getByLabel("엑셀 배송지 범위").fill("가상 넷\t01000000004");
  await dlg.getByRole("button",{name:"배송지 1행 적용"}).click();
  assert.equal(await cell("상품 링크",3).inputValue(),"");
  assert.equal(await cell("수령인",3).inputValue(),"가상 넷");
  page.once("dialog",d=>d.accept());
  await page.getByRole("button",{name:"삭제",exact:true}).last().click();
  await page.getByRole("button",{name:"주문 접수하기"}).click();
  await page.getByText("주문이 접수되었습니다").waitFor();
  const number=(await page.locator("main").innerText()).match(/\bN\d{4}-\d{5}\b/)[0];
  const client=page.context().request;
  await client.post(root+"/api/login",{headers:{"X-Demo-Request":"1"},data:{user:"manager",password:"local-demo"}});
  const order=(await (await client.get(root+"/api/orders?order_no="+number)).json())[0];
  const detail=await (await client.get(root+"/api/orders/"+order.id)).json();
  assert.deepEqual(detail.intake_row.map(r=>[r.original.input.qty,r.original.input.delivery.zip]),[[3,"01234"],[7,"03456"],[7,"04567"]]);
  assert.equal(detail.discount_total,153000);
  console.log("PASS delivery grid: Excel TSV, header mapping, quoted newline, cancel, blank preservation, offset paste, optional product copy and persisted order.");
}finally{await browser.close();}
