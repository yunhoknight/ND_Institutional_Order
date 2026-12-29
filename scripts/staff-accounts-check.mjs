import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { proofFile } from "./proof-fixture.mjs";

// Run against the isolated h2-demo instance. Creates only synthetic staff there.
const root = "http://127.0.0.1:8191";
const browser = await chromium.launch({channel:"msedge"});
try {
  const admin = await browser.newPage();
  const staff = await browser.newPage();
  const request = (page,path,data) => page.request.fetch(root+"/api/"+path,{
    method:data===undefined ? "GET":"POST", headers:{"X-Demo-Request":"1"}, data,
  });
  const expect = async (page,path,data,status) => {
    const response=await request(page,path,data);
    assert.equal(response.status(),status,path+" "+response.status());
    return response;
  };
  await admin.goto(root+"/settings/staff");
  await admin.getByLabel("아이디",{exact:true}).fill("manager");
  await admin.getByLabel("비밀번호",{exact:true}).fill("local-demo");
  await admin.getByRole("button",{name:"로그인"}).click();
  const managerId="admin-"+randomUUID().slice(0,8), managerPassword=randomUUID();
  await admin.getByRole("button",{name:"관리자 추가"}).click();
  await admin.getByLabel("아이디",{exact:true}).fill(managerId);
  await admin.getByLabel("담당자 이름").fill("가상 관리자");
  await admin.getByLabel("초기 비밀번호").fill(managerPassword);
  await admin.getByRole("button",{name:"관리자 등록",exact:true}).click();
  await admin.getByText("가상 관리자 계정을 저장했습니다.").waitFor();
  const extra=await browser.newPage();
  const extraSession=await (await expect(extra,"login",{user:managerId,password:managerPassword},200)).json();
  assert.ok(extraSession.actions.includes("ADMIN"));
  await extra.goto(root+"/settings/staff");
  await extra.getByRole("button",{name:"관리자 추가"}).waitFor();
  assert.equal(await extra.getByRole("button",{name:"manager 수정"}).isDisabled(),true);
  assert.doesNotMatch(await extra.locator("body").innerText(),/모의\s*처리/);
  await extra.close();
  await admin.getByRole("button",{name:"담당자 추가"}).click();
  const user="test-"+randomUUID().slice(0,8), password=randomUUID();
  await admin.getByLabel("아이디",{exact:true}).fill(user);
  await admin.getByLabel("담당자 이름").fill("가상 담당자");
  await admin.getByLabel("담당자 이메일").fill("test-staff@example.invalid");
  await admin.getByLabel("초기 비밀번호").fill(password);
  await admin.getByRole("checkbox",{name:/주문접수/}).check();
  await admin.getByRole("button",{name:"저장",exact:true}).click();
  await admin.getByText("가상 담당자 계정을 저장했습니다.").waitFor();
  const records=await (await expect(admin,"settings/staff",undefined,200)).json();
  let account=records.find(a=>a.user===user);
  const form=({user,name,groups,revision,enabled})=>({user,name,groups,revision,enabled});
  assert.deepEqual(account.groups,["INTAKE"]);
  assert.equal(account.email,"test-staff@example.invalid");
  await admin.getByRole("button",{name:user+" 수정"}).click();
  await admin.getByLabel("담당자 이메일").fill("updated@example.invalid");
  await admin.getByRole("button",{name:"저장",exact:true}).click();
  await admin.getByText("updated@example.invalid",{exact:true}).waitFor();
  await admin.reload();
  await admin.getByText("updated@example.invalid",{exact:true}).waitFor();
  account=(await (await expect(admin,"settings/staff",undefined,200)).json()).find(a=>a.user===user);
  for(const email of ["bad-address","a@example.invalid,b@example.invalid","a@example.invalid\r\nBcc:b@example.invalid"])
    await expect(admin,"settings/staff/"+user,{...form(account),email},422);
  account=await (await expect(admin,"settings/staff/"+user,form(account),200)).json();
  assert.equal(account.email,"updated@example.invalid");
  account=await (await expect(admin,"settings/staff/"+user,{...form(account),email:""},200)).json();
  assert.equal(account.email,null);
  await expect(admin,"settings/staff",{...form(account),password},409);
  const manager=records.find(a=>a.user==="manager");
  await expect(admin,"settings/staff/manager",{...form(manager),enabled:false},422);
  const link="https://market.example/product?id=A";
  const catalog=await (await expect(staff,"public/resolve",{link},200)).json();
  const created=await staff.request.post(root+"/api/public/submit",{
    headers:{"X-Demo-Request":"1","Idempotency-Key":randomUUID()},
    data:{buyer:{org:"권한 테스트",contact:"가상 담당자",phone:"01000000000",email:"buyer@example.invalid",payment:"법인카드"},
      rows:[{id:"one",link,option:"01",qty:3,revision:catalog.revision,
        delivery:{name:"가상 수령",phone:"01000000000",zip:"01234",address:"가상로 1"}}]},
  });
  assert.equal(created.status(),201);
  const path="orders/"+(await created.json()).id;
  const signIn=async pw=>expect(staff,"login",{user,password:pw},200);
  const change=async changes=>{
    const old=form(account);
    account=await (await expect(admin,"settings/staff/"+user,{...old,...changes},200)).json();
    await expect(admin,"settings/staff/"+user,old,409);
    await expect(staff,"orders",undefined,403);
  };
  await signIn(password);
  await expect(staff,"orders/example",undefined,200);
  await expect(staff,"settings/staff",undefined,403);
  await expect(staff,"settings/staff",{...form(account),role:"manager",password},403);
  const quote=await (await expect(staff,path+"/quote",undefined,200)).json();
  await expect(staff,path+"/quote",{rate:10,issued:quote.issued,validUntil:quote.validUntil,shipping:0,version:quote.version},200);
  await expect(staff,path+"/payment/proof",undefined,403);
  await expect(staff,path+"/edit",{supplier:"S01",version:1},403);
  await staff.goto(root+"/orders");
  await staff.getByRole("button",{name:"신규 주문 등록"}).waitFor();
  assert.equal(await staff.getByRole("link",{name:"담당자 계정 관리"}).count(),0);

  await change({groups:["PURCHASE"]});
  await signIn(password);
  await expect(staff,"admin/catalog",undefined,200);
  await expect(staff,"orders/example",undefined,403);
  await expect(staff,path+"/quote",{},403);
  let detail=await (await expect(staff,path,undefined,200)).json();
  await staff.goto(root+"/"+path);
  await staff.getByText("buyer@example.invalid",{exact:true}).waitFor();
  const assignee = staff.getByRole("combobox",{name:"내부 담당자"});
  const assigned = staff.waitForResponse(r=>r.url()===root+"/api/"+path+"/edit");
  await assignee.selectOption({label:"가상 담당자("+user+")"});
  assert.equal((await assigned).status(),200);
  assert.equal((await (await expect(staff,path,undefined,200)).json()).assignee,user);
  await staff.reload();
  await assignee.waitFor();
  assert.equal(await assignee.inputValue(),user);
  assert.equal(await assignee.locator("option:checked").innerText(),"가상 담당자("+user+")");

  await change({groups:["SETTLEMENT"]});
  await signIn(password);
  await expect(staff,path+"/quote",{},403);
  detail=await (await expect(staff,path,undefined,200)).json();
  const paid=await staff.request.post(root+"/api/"+path+"/payment",{headers:{"X-Demo-Request":"1"},multipart:{method:"신용카드",version:String(detail.edit_version),proof:proofFile}});
  assert.equal(paid.status(),200);
  await expect(staff,path+"/confirm",{},403);
  await expect(staff,"admin/catalog",undefined,403);

  await change({groups:["VERIFICATION"]});
  await signIn(password);
  detail=await (await expect(staff,path,undefined,200)).json();
  await expect(staff,path+"/edit",{version:detail.edit_version,supplier:detail.order_item[0].snapshot.공급업체코드},200);
  await expect(staff,path+"/edit",{version:detail.edit_version,assignee:user},403);
  const reset=randomUUID();
  await change({groups:["INTAKE","VERIFICATION"],password:reset});
  await expect(staff,"login",{user,password},403);
  const both=await (await signIn(reset)).json();
  assert.ok(both.actions.includes("CREATE_ORDER") && both.actions.includes("VERIFY_SUPPLIER"));
  await change({groups:["PURCHASE"]});
  await signIn(reset);
  detail=await (await expect(staff,path,undefined,200)).json();
  const item=detail.order_item[0];
  await expect(staff,path+"/confirm",{version:detail.edit_version,payment:"신용카드",email:"",evidence:"",
    products:[{item:item.item_key,code:item.snapshot.상품코드,option:item.snapshot.옵션조합코드,supplierName:"",supplyPrice:null}],
    freight:[{item:item.item_key,destination:"one",amount:0}]},200);
  await expect(staff,path+"/bulk.xlsx",undefined,200);
  await change({enabled:false});
  await expect(staff,"login",{user,password:reset},403);
  await expect(staff,"public/resolve",{link:"https://market.example/product?id=A"},200);
  await admin.reload();
  const remove = id => admin.getByRole("button",{name:id+" 삭제",exact:true});
  const dialog = admin.getByRole("dialog");
  await remove(user).click();
  await dialog.getByRole("button",{name:"취소"}).click();
  await remove(user).click();
  await dialog.getByRole("button",{name:"계정 삭제"}).click();
  await remove(user).waitFor({state:"detached"});
  assert.equal(await remove("manager").count(),0);
  const candidate="promote-"+randomUUID().slice(0,8);
  await expect(admin,"settings/staff",{user:candidate,name:"승격 확인",password,groups:["INTAKE"],enabled:true},200);
  await expect(staff,"login",{user:candidate,password},200);
  await admin.reload();
  await admin.getByRole("button",{name:candidate+" 관리자 권한 부여"}).click();
  await dialog.getByRole("button",{name:"관리자 권한 부여"}).click();
  await admin.getByText(/관리자 권한을 부여했습니다/).waitFor();
  await expect(staff,"orders",undefined,403);
  const elevated=await (await expect(staff,"login",{user:candidate,password},200)).json();
  assert.ok(elevated.actions.includes("ADMIN"));
  await expect(staff,"settings/staff",undefined,200);
  await remove(candidate).click();
  await dialog.getByRole("button",{name:"계정 삭제"}).click();
  await remove(candidate).waitFor({state:"detached"});
  await expect(staff,"settings/staff",undefined,403);
  await expect(staff,"login",{user:candidate,password},403);
  console.log("PASS promotion, staff and manager deletion, cancellation and access revocation");
  console.log("PASS staff creation, UI visibility, four permission groups, combined access, stale edits, password reset and deactivation");
} finally {await browser.close();}
