import { useState } from "react";
import { api, message, upload } from "./api";

type Summary = {
  rows:number; added:number; updated:number; unchanged:number; missing:number;
  offersAdded:number; offersUpdated:number; offersStopped:number;
};
type Preview = {
  id:string; file:string; summary:Summary;
  examples:{type:string; key:string; name:string; fields:string[]}[];
};

export function DailyCatalog({canPublish,onApplied}:{canPublish:boolean;onApplied:()=>void}) {
  const [file,setFile]=useState<File>(), [preview,setPreview]=useState<Preview>();
  const [busy,setBusy]=useState(false), [msg,setMsg]=useState("");
  async function compare() {
    if(!file) return;
    setBusy(true); setPreview(undefined); setMsg("원본과 현재 게시본을 비교하고 있습니다.");
    try {
      const result:Preview=await upload("admin/daily-catalog/preview",file);
      setPreview(result); setMsg(result.id?"":"이미 반영된 파일입니다. 변경 사항이 없습니다.");
    } catch(e){setMsg(message(e));} finally{setBusy(false);}
  }
  async function apply() {
    if(!preview?.id) return;
    setBusy(true);
    try {
      await api("admin/daily-catalog/"+preview.id+"/apply",{});
      setPreview({...preview,id:""}); setMsg("CSV 변경 사항을 반영했습니다."); onApplied();
    } catch(e){setMsg(message(e));} finally{setBusy(false);}
  }
  const s=preview?.summary;
  return <section>
    <h2>일일 상품목록 CSV</h2>
    <p>전체 상품목록을 올리세요. 파일에서 빠진 상품·옵션은 원본을 보관하고 소비자 판매를 중지합니다.</p>
    <label>상품목록 CSV (최대 32MB)<input type="file" accept=".csv" disabled={busy}
      onChange={e=>{setFile(e.target.files?.[0]);setPreview(undefined);setMsg("");}}/></label>
    <button disabled={busy || !file} onClick={compare}>변경 내역 비교</button>
    {s && preview && <>
      <h3>{preview.file} · {s.rows.toLocaleString()}행</h3>
      <p>원본 신규 {s.added.toLocaleString()} · 수정 {s.updated.toLocaleString()} · 동일 {s.unchanged.toLocaleString()} · 파일 누락 {s.missing.toLocaleString()}</p>
      <p>소비자 게시 신규 {s.offersAdded.toLocaleString()} · 변경 {s.offersUpdated.toLocaleString()} · 판매 중지 {s.offersStopped.toLocaleString()}</p>
      {preview.examples.length>0 && <details><summary>원본 변경 예시 {preview.examples.length}건</summary>
        <div className="scroll"><table><thead><tr><th>구분</th><th>상품·옵션</th><th>상품명</th><th>변경 항목</th></tr></thead>
          <tbody>{preview.examples.map(x=><tr key={x.key}><td>{x.type}</td><td>{x.key}</td><td>{x.name}</td><td>{x.fields.join(", ")}</td></tr>)}</tbody>
        </table></div></details>}
      {canPublish && preview.id && <button className="primary" disabled={busy} onClick={apply}>변경 사항 반영</button>}
    </>}
    <p role="status">{msg}</p>
  </section>;
}
