import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, message } from "./api";
import { Icon } from "./Icon";
import { Request, type EditableOrder } from "./Request";
import { InquiryForm, type OrderContact } from "./Support";
import "./consumer.css";

type Receipt = { order_no: string; received: string; state_label: string };
type Contact = Pick<OrderContact, "org" | "phone">;
const statusLabels: Record<string, string> = {
  "담당자 확인대기": "주문 접수 · 담당자 확인 대기",
  "최종 확정": "배송지 확정 · 발주서 생성",
};
const stages = ["주문 접수", "견적 확정", "결제 완료", "배송지 확정"];

export function OrderStatus() {
  const [rows, setRows] = useState<Receipt[]>();
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState("");
  const [error, setError] = useState("");
  const [contact, setContact] = useState<Contact>({org: "", phone: ""});
  const [editing, setEditing] = useState<EditableOrder>();
  const [selected, select] = useState<OrderContact>();
  const inquiry = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (selected) inquiry.current?.querySelector<HTMLInputElement>('[name="title"]')?.focus();
  }, [selected]);

  async function lookup(data: Contact) {
    setBusy(true);
    setError("");
    setRows(undefined);
    select(undefined);
    try { setRows(await api("public/order-status", data)); }
    catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!busy && !opening) void lookup(contact);
  }
  function updateContact(field: keyof Contact, value: string) {
    setContact({...contact, [field]: value});
    setRows(undefined);
    select(undefined);
    setError("");
  }
  async function editOrder(orderNo: string) {
    setOpening(orderNo);
    setError("");
    try {
      const data = await api("public/order-edit-data", {...contact, orderNo});
      setEditing({...contact, orderNo, ...data});
      window.scrollTo(0, 0);
    } catch (err) { setError(message(err)); }
    finally { setOpening(""); }
  }

  if (editing) return <Request edit={editing} onBack={(savedContact) => {
    setEditing(undefined);
    if (savedContact) {
      setContact(savedContact);
      void lookup(savedContact);
    }
  }} />;

  return <div className="consumer-status">
    <div className="page-title">
      <h1>이전 주문 조회</h1>
      <p>접수한 주문의 진행 상태를 확인하고, 담당자 확인 전에는 주문을 수정할 수 있습니다.</p>
    </div>
    <div className="consumer-lookup-grid">
      <section className="consumer-search" aria-labelledby="lookup-title">
        <div className="consumer-card-heading">
          <span className="consumer-icon"><Icon name="order" /></span>
          <h2 id="lookup-title">주문 정보 조회</h2>
        </div>
        <p>주문할 때 입력한 기관명과 담당자 연락처를 입력하세요.</p>
        <form onSubmit={submit}>
          <fieldset disabled={busy || !!opening}>
            <label>기관명<input name="org" autoComplete="organization" maxLength={150} required placeholder="기관명 입력"
              value={contact.org} onChange={e => updateContact("org", e.target.value)} /></label>
            <label>담당자 연락처<input name="phone" type="tel" autoComplete="tel" maxLength={25} required placeholder="010-0000-0000"
              value={contact.phone} onChange={e => updateContact("phone", e.target.value)} /></label>
            <button className="primary">{busy ? "조회 중…" : "주문 조회"} <Icon name="arrow" /></button>
          </fieldset>
        </form>
      </section>
      <aside className="consumer-stages" aria-labelledby="stages-title">
        <h2 id="stages-title">주문 진행 순서</h2>
        <ol>{stages.map(stage => <li key={stage}>{stage}</li>)}</ol>
        <a href="/inquiries">1:1 문의하기 <Icon name="arrow" /></a>
      </aside>
    </div>
    {error && <p className="consumer-error" role="alert">{error}</p>}
    <div aria-live="polite" aria-busy={busy}>
      {rows && <section className="consumer-results" aria-labelledby="results-title">
        <h2 id="results-title">접수 내역 <span>{rows.length}건</span></h2>
        {rows.length === 0 ? <div className="consumer-no-results">
          <Icon name="list" /><p>입력한 정보와 일치하는 접수 내역이 없습니다.</p>
          <small>기관명과 연락처를 다시 확인하세요.</small>
        </div> : <table>
          <thead><tr><th scope="col">주문번호</th><th scope="col">접수일시</th><th scope="col">진행 상태</th><th scope="col">주문 관리</th></tr></thead>
          <tbody>{rows.map(row => <tr key={row.order_no}>
            <th scope="row">{row.order_no}</th>
            <td><time dateTime={row.received}>{new Date(row.received).toLocaleString("ko-KR", {timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short"})}</time></td>
            <td><span className="consumer-state">{statusLabels[row.state_label] ?? row.state_label}</span></td>
            <td><div className="consumer-result-actions">
              {row.state_label === "담당자 확인대기" && <button type="button" disabled={!!opening}
                onClick={() => void editOrder(row.order_no)}>{opening === row.order_no ? "불러오는 중…" : "주문 수정"}</button>}
              <button type="button" aria-label={row.order_no + " 주문 문의"} aria-expanded={selected?.orderNo === row.order_no}
                onClick={() => select({...contact, orderNo: row.order_no})}>주문 문의</button>
            </div></td>
          </tr>)}</tbody>
        </table>}
      </section>}
    </div>
    {selected && <div ref={inquiry} className="support-area"><InquiryForm key={selected.orderNo} order={selected} /></div>}
  </div>;
}
