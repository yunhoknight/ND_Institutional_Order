import assert from "node:assert/strict";
import { request } from "playwright";

// Isolated H2 server with the normal demo seed and no CSV reference imported.
const client = await request.newContext({baseURL:"http://127.0.0.1:8191/api/",extraHTTPHeaders:{"X-Demo-Request":"1"}});
const base = {
  원상품번호:"700",원상품코드:"00700",하위상품번호:"701",하위상품코드:"00701",상품명:'가상, "선물"',행구분:"BASE",
  하위상품옵션번호:null,옵션명:null,옵션유형:null,공급업체번호:"20",공급업체명:"가상업체",과세구분:"면세",
  하위상품판매가:"10000",옵션판매가:null,하위상품공급단가:"6000",옵션공급단가:null,최소구매수량원문:"1",
  최대구매수량원문:"100",재고관리방식:"UNLIMITED",하위상품재고:null,옵션재고:null,
  원상품승인상태:"APPROVAL",하위상품승인상태:"APPROVAL",원상품판매상태:"ACTIVE",하위상품판매상태:"ACTIVE",
  하위상품노출여부:"Y",원상품판매기간구분:"PERM_SALE",원상품판매시작일:null,원상품판매종료일:null,
  하위상품판매기간구분:"PERM_SALE",하위상품판매시작일:null,하위상품판매종료일:null,배송비정책:"유료"
};
const second={...base,하위상품번호:"702",하위상품코드:"00702",상품명:"가상 쌀"};
const encode=v=>'"'+String(v??"\\N").replaceAll('"','""')+'"';
async function preview(rows,status=200) {
  const keys=Object.keys(rows[0]);
  const csv=[keys.join(","),...rows.map(r=>keys.map(k=>encode(r[k])).join(","))].join("\r\n");
  const result=await client.post("admin/daily-catalog/preview",{multipart:{file:{
    name:"sample.csv",mimeType:"text/csv",buffer:Buffer.from("\ufeff"+csv)
  }}});
  assert.equal(result.status(),status,await result.text());return result.json();
}
async function apply(p,status=200) {
  const response=await client.post("admin/daily-catalog/"+p.id+"/apply");
  assert.equal(response.status(),status,await response.text());return response.json();
}
const revision=async()=>(await(await client.get("admin/catalog")).json()).active.revision;
async function offer(sub) {
  return (await(await client.post("public/resolve",{data:{link:"https://www.jnmall.kr/product/700-"+sub}})).json()).options[0];
}
async function login(user){assert.equal((await client.post("login",{data:{user,password:"local-demo"}})).status(),200);}
try {
  await login("uploader");
  const first=await preview([base,second]);assert.equal(first.summary.offersAdded,2);
  await apply(first,403);
  await login("manager");await apply(first);const rev=await revision();
  await apply(first);assert.equal(await revision(),rev);
  assert.equal((await preview([base,second])).id,"");
  await preview([base,base],422);
  const raw=await preview([{...base,배송비정책:"무료"},second]);
  const change={...base,하위상품판매가:"11000"};
  const stale=await preview([change]);
  await apply(raw);assert.equal(await revision(),rev);await apply(stale,409);
  const delta=await preview([change]);assert.equal(delta.summary.updated,1);assert.equal(delta.summary.missing,1);
  assert.equal(delta.summary.offersStopped,1);await apply(delta);
  assert.equal((await offer("701")).discount,9900);assert.equal((await offer("702")).status,"중지");
  const refs=await(await client.get("admin/product-reference?q=00702")).json();assert.equal(refs.rows.length,1);
  const repeat=await preview([change]);assert.equal(repeat.id,"");
  const back=await preview([change,second]);assert.equal(back.summary.added,0);await apply(back);
  assert.equal((await offer("702")).status,"판매");
  const withFees={...change, 배송비정책번호:"81", 배송비정책조회상태:"조회됨", 배송비유형:"STANDARD",
    기본배송비:"3000", 무료배송기준금액:"50000", 배송비부과기준:"BUNDLE", 배송비부과기준수량:"20",
    제주배송여부:"Y", 제주지역배송비:"0", 도서산간배송여부:"N", 도서산간지역배송비:null,
    배송업체번호:"123", 배송안내문구:"가상 배송 안내", 무료배송여부:"N"};
  const noPolicy={...second, 배송비정책조회상태:"미지정"};
  const checkRow={...second, 하위상품번호:"703", 하위상품코드:"00703", 행구분:"MISSING_OPTION"};
  await apply(await preview([withFees,noPolicy,checkRow]));
  const shown=await offer("701");
  assert.equal(shown.shipping.기본배송비,"3000");
  assert.equal(shown.shipping.제주지역배송비,"0");
  assert.equal(shown.shipping.도서산간배송여부,"N");
  assert.equal(shown.shipping.배송업체번호,undefined);
  assert.equal((await offer("702")).shipping.기본배송비,undefined);
  assert.equal((await offer("702")).shipping.배송비정책조회상태,"미지정");
  const feeChange={...withFees,제주지역배송비:"4500"};
  const next=await preview([feeChange,noPolicy,checkRow]);
  assert.equal(next.summary.offersUpdated,1);await apply(next);
  assert.equal((await offer("701")).shipping.제주지역배송비,"4500");
  await apply(await preview([{...change,배송비정책번호:"81",무료배송여부:"N"},second,checkRow]));
  assert.equal((await offer("701")).shipping.제주지역배송비,"4500");
  await apply(await preview([{...withFees,기본배송비:null,제주지역배송비:null},noPolicy,checkRow]));
  assert.equal((await offer("701")).shipping.기본배송비,undefined);
  await apply(await preview([feeChange,noPolicy,checkRow]));
  console.log("PASS shipping policy publication, zero vs missing, region restriction, policy-only update, legacy headers, explicit clearing");
  console.log("PASS CSV preview, auth, duplicate keys, atomic delta, repeat/no revision, stale preview, retained reference and resumed sale");
} finally {await client.dispose();}
