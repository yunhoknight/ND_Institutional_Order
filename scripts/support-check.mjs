import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";

// Dedicated H2 demo with the default fictitious order. This check creates notices and inquiries.
const root = "http://127.0.0.1:8198";
const browser = await chromium.launch({channel: "msedge"});
try {
  const staff = await browser.newPage();
  const user = await browser.newPage({viewport: {width: 390, height: 844}});
  const headers = {"X-Demo-Request": "1"};
  const tag = randomUUID().slice(0, 8);
  const notice = "배송 일정 안내 " + tag;
  const title = "배송일 문의 " + tag;
  const phone = "010-0000-0000";
  const org = "가상 남도연수원";
  const post = (page, path, data) => page.request.post(root + "/api/" + path, {headers, data});

  assert.equal((await post(user, "admin/notices", {title: notice, body:"안내"})).status(), 403);
  assert.equal((await user.request.get(root+"/api/admin/inquiries")).status(), 403);
  await staff.goto(root + "/admin");
  await staff.getByLabel("아이디", {exact:true}).fill("manager");
  await staff.getByLabel("비밀번호").fill("local-demo");
  await staff.getByRole("button", {name:"로그인"}).click();
  const mainNav = staff.getByRole("navigation",{name:"주요 메뉴"});
  await mainNav.getByRole("link",{name:"환경설정"}).click();
  assert.equal(await mainNav.getByRole("link",{name:"공지사항 관리"}).count(),0);
  await staff.getByRole("navigation",{name:"환경설정 하위 메뉴"}).getByRole("link",{name:"공지사항 관리"}).click();
  assert.equal(new URL(staff.url()).pathname,"/settings/notices");
  await staff.goto(root + "/admin/notices");
  assert.equal(new URL(staff.url()).pathname,"/settings/notices");
  await staff.getByLabel("제목").fill(notice);
  await staff.getByLabel("내용").fill("가상 기관 배송 일정을 안내합니다.");
  await staff.getByRole("button",{name:"공지 게시"}).click();
  await staff.getByText("공지사항을 게시했습니다.").waitFor();
  await user.goto(root);
  const section = user.getByRole("region",{name:"공지사항"});
  const nav = await user.getByRole("navigation",{name:"기관 주문 서비스"}).boundingBox();
  const box = await section.boundingBox();
  assert.ok(nav && box && box.y >= nav.y + nav.height);
  await section.getByText(notice).click();
  await section.getByText("가상 기관 배송 일정을 안내합니다.").waitFor();

  await user.getByRole("navigation",{name:"주요 메뉴"}).getByRole("link",{name:"1:1 문의"}).click();
  await user.getByLabel("기관명").fill(org);
  await user.getByLabel("담당자 연락처").fill(phone);
  await user.getByLabel("제목").fill("일반 문의 " + tag);
  await user.getByLabel("내용").fill("일반 접수 문의입니다.");
  await user.getByRole("button",{name:"문의 등록"}).click();
  const code = await user.locator(".support-receipt p strong").innerText();
  const general = await (await post(user,"public/inquiries/lookup",{code,phone})).json();
  assert.equal(general.order_no, null);
  assert.equal(general.reply, null);
  assert.equal((await post(user,"public/inquiries/lookup",{code,phone:"01011112222"})).status(), 404);

  await user.getByRole("navigation",{name:"주요 메뉴"}).getByRole("link",{name:"이전 주문 조회"}).click();
  await user.getByLabel("기관명").fill(org);
  await user.getByLabel("담당자 연락처").fill(phone);
  await user.getByRole("button",{name:"주문 조회"}).click();
  const row = user.locator(".lookup-results tbody tr").first();
  const orderNo = await row.locator("td").nth(1).innerText();
  await row.getByRole("button",{name:orderNo+" 주문 문의"}).click();
  const form = user.locator("form").filter({has:user.getByRole("heading",{name:"주문 문의 등록"})});
  assert.equal(await form.getByLabel("기관명").inputValue(), org);
  await form.getByLabel("제목").fill(title);
  await form.getByLabel("내용").fill("주문 상품을 다음 주에 받을 수 있나요?");
  await form.getByRole("button",{name:"문의 등록"}).click();
  const receipt = await user.locator(".support-receipt p").filter({hasText:"문의번호"}).locator("strong").innerText();
  for (const wrong of [{org:"다른 기관"}, {phone:"01011112222"}, {orderNo:"N1900-00000"}]) {
    const result = await post(user,"public/inquiries",{orderNo,org,phone,title,body:"접수 점검",...wrong});
    assert.equal(result.status(), 404);
  }
  await staff.getByRole("navigation",{name:"주요 메뉴"}).getByRole("link",{name:"1:1 문의 관리"}).click();
  const entry = staff.locator("details").filter({has:staff.getByText(title,{exact:true})});
  await entry.locator("summary").click();
  assert.ok(await entry.getByRole("link",{name:orderNo}).isVisible());
  await entry.getByLabel("답변 내용").fill("요청하신 일정을 확인했습니다.");
  const answered = staff.waitForResponse(r => r.url().endsWith("/answer"));
  await entry.getByRole("button",{name:"답변 등록"}).click();
  const response = await answered;
  assert.equal(response.status(),200);
  assert.equal((await user.request.post(response.url(),{headers,data:{body:"변경"}})).status(),403);
  assert.equal((await staff.request.post(response.url(),{headers,data:{body:"변경"}})).status(),409);
  await user.getByRole("link",{name:"답변 조회로 이동"}).click();
  await user.getByLabel("기관명").fill(org);
  await user.getByLabel("담당자 연락처").fill(phone);
  await user.getByRole("button",{name:"답변 조회"}).click();
  const result = user.getByRole("region",{name:"문의 조회 결과"});
  await result.getByText(title,{exact:true}).click();
  await result.getByText("요청하신 일정을 확인했습니다.").waitFor();
  assert.ok(await result.getByText("일반 문의 " + tag,{exact:true}).isVisible());
  assert.deepEqual(await (await post(user,"public/inquiries/search",{org:"다른 기관",phone})).json(), []);
  assert.deepEqual(await (await post(user,"public/inquiries/search",{org,phone:"01011112222"})).json(), []);
  assert.ok((await result.innerText()).includes(orderNo));
  console.log("PASS home notice placement, general and order inquiries, ownership checks, staff reply, private answer lookup and duplicate answer protection");
} finally { await browser.close(); }
