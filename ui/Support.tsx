import { FormEvent, useEffect, useState } from "react";
import { api, message } from "./api";
import "./support.css";

type Notice = { id: number; title: string; body: string; created_at: string };
type Thread = Omit<Notice, "id"> & { order_no: string | null; reply: string | null; replied_at: string | null };
type InboxItem = Thread & { id: number; org: string; phone: string; order_id: string | null };
export type OrderContact = { orderNo: string; org: string; phone: string };
const date = (value: string) => new Date(value).toLocaleDateString("ko-KR", {timeZone:"Asia/Seoul"});
const fields = (form: HTMLFormElement) => Object.fromEntries(new FormData(form));

// Both lists are ordered by descending ID. Loading older entries keeps open details in place.
function useList<T extends { id: number }>(path: string) {
  const [rows, setRows] = useState<T[]>([]);
  const [busy, setBusy] = useState(true), [more, setMore] = useState(false);
  const [error, setError] = useState(""), [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    setBusy(true); setError("");
    api(path).then((items: T[]) => {
      if (active) { setRows(items); setMore(items.length === 10); }
    }).catch(e => { if (active) setError(message(e)); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [path, attempt]);
  async function loadMore() {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const items: T[] = await api(path + "?before=" + rows[rows.length-1].id);
      setRows(prev => [...prev, ...items]); setMore(items.length === 10);
    } catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }
  return { rows, busy, error, more, loadMore, reload: () => retry(x => x+1) };
}

function ListFooter({list, empty}: {list: ReturnType<typeof useList>; empty: string}) {
  return <>
    {list.error && <p role="alert">{list.error} <button type="button" onClick={list.rows.length ? list.loadMore : list.reload}>다시 시도</button></p>}
    {list.busy && <p role="status">불러오는 중…</p>}
    {!list.busy && !list.error && !list.rows.length && <p>{empty}</p>}
    {list.more && !list.error && <button type="button" disabled={list.busy} onClick={list.loadMore}>이전 글 더 보기</button>}
  </>;
}

export function Notices({admin = false}: {admin?: boolean}) {
  const list = useList<Notice>("public/notices");
  const [busy,setBusy] = useState(false), [feedback,setFeedback] = useState("");
  async function publish(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true); setFeedback("");
    try {
      await api("admin/notices", fields(form)); form.reset();
      setFeedback("공지사항을 게시했습니다."); list.reload();
    } catch (err) { setFeedback(message(err)); }
    finally { setBusy(false); }
  }
  return <div className="support-area">
    {admin && <><h1>공지사항 관리</h1><form className="support-form" onSubmit={publish}>
      <h2>공지 등록</h2>
      <MessageFields />
      <button className="primary" disabled={busy}>공지 게시</button>
      <p role="status">{feedback}</p>
    </form></>}
    <section aria-label="공지사항" className="support-list">
      <h2>{admin ? "게시된 공지사항" : "공지사항"}</h2>
      {list.rows.map(row => <details key={row.id}>
        <summary><strong>{row.title}</strong><time dateTime={row.created_at}>{date(row.created_at)}</time></summary>
        <p className="support-text">{row.body}</p>
      </details>)}
      <ListFooter list={list} empty="등록된 공지사항이 없습니다." />
    </section>
  </div>;
}

function MessageFields() {
  return <>
    <label>제목<input name="title" maxLength={150} required /></label>
    <label>내용<textarea name="body" maxLength={4000} rows={5} required /></label>
  </>;
}

export function InquiryForm({order}: {order?: OrderContact}) {
  const [code,setCode] = useState(""), [error,setError] = useState(""), [busy,setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const result = await api("public/inquiries", {...fields(e.currentTarget), orderNo: order?.orderNo});
      setCode(result.code.match(/.{4}/g).join("-"));
    } catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }
  if (code) return <section className="support-receipt" role="status">
    <h2>문의를 접수했습니다</h2>
    {order && <p>관련 주문 {order.orderNo}</p>}
    <p>문의번호 <strong>{code}</strong></p>
    <p>1:1 문의 메뉴의 ‘답변 조회’에서 기관명과 담당자 연락처로 문의 및 답변을 확인할 수 있습니다.</p>
    <a href="/inquiries#lookup">답변 조회로 이동</a>
  </section>;
  return <form className="support-form" onSubmit={submit}>
    <h2>{order ? "주문 문의 등록" : "일반 문의 등록"}</h2>
    {order && <p>관련 주문 <strong>{order.orderNo}</strong></p>}
    <div className="support-pair">
      <label>기관명<input name="org" required maxLength={150} defaultValue={order?.org} readOnly={!!order} /></label>
      <label>담당자 연락처<input name="phone" type="tel" required maxLength={25} defaultValue={order?.phone} readOnly={!!order} /></label>
    </div>
    <MessageFields />
    <button className="primary" disabled={busy}>{busy ? "접수 중…" : "문의 등록"}</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}

function ThreadBody({thread}: {thread: Thread}) {
  return <>
    <p className="support-text">{thread.body}</p>
    {thread.reply && <div className="support-reply"><strong>담당자 답변</strong> <time>{date(thread.replied_at!)}</time>
      <p className="support-text">{thread.reply}</p></div>}
  </>;
}

function InquiryLookup() {
  const [rows,setRows] = useState<(Thread & {id: number})[]>();
  const [contact,setContact] = useState<{org: string; phone: string}>();
  const [error,setError] = useState(""), [busy,setBusy] = useState(false), [more,setMore] = useState(false);
  async function search(data: {org: string; phone: string}, before?: number) {
    setBusy(true); setError("");
    try {
      const items: (Thread & {id: number})[] = await api("public/inquiries/search", {...data, before});
      setRows(previous => before ? [...(previous ?? []), ...items] : items);
      setMore(items.length === 10);
    } catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }
  return <>
    <form className="support-form" onChange={() => { setRows(undefined); setContact(undefined); setMore(false); setError(""); }} onSubmit={e => {
      e.preventDefault();
      const data = fields(e.currentTarget);
      const next = {org: String(data.org), phone: String(data.phone)};
      setRows(undefined); setContact(next); void search(next);
    }}>
      <h2>문의 답변 조회</h2>
      <p>문의할 때 입력한 기관명과 담당자 연락처로 조회하세요.</p>
      <fieldset disabled={busy} className="support-pair">
        <label>기관명<input name="org" required maxLength={150} /></label>
        <label>담당자 연락처<input name="phone" type="tel" required maxLength={25} /></label>
      </fieldset>
      <button className="primary" disabled={busy}>{busy ? "조회 중…" : "답변 조회"}</button>
      {error && <p role="alert">{error}</p>}
    </form>
    {rows && <section aria-label="문의 조회 결과" className="support-list">
      <h2>문의 내역</h2>
      {!rows.length && <p>입력한 정보와 일치하는 문의 내역이 없습니다.</p>}
      {rows.map(thread => <details key={thread.id}>
        <summary><span className="support-state">{thread.reply ? "답변 완료" : "답변 대기"}</span>
          <strong>{thread.title}</strong><time>{date(thread.created_at)}</time></summary>
        <p>{thread.order_no || "일반 문의"}</p><ThreadBody thread={thread} />
      </details>)}
      {more && contact && <button type="button" disabled={busy} onClick={() => void search(contact, rows[rows.length-1].id)}>이전 문의 더 보기</button>}
    </section>}
  </>;
}

export function InquiryPage() {
  const [lookup,setLookup] = useState(location.hash === "#lookup");
  useEffect(() => {
    const changed = () => setLookup(location.hash === "#lookup");
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);
  return <div className="support-area"><h1>1:1 문의</h1>
    <nav className="settings-subnav" aria-label="문의 메뉴">
      <a href="#write" aria-current={!lookup ? "page" : undefined}>문의 작성</a>
      <a href="#lookup" aria-current={lookup ? "page" : undefined}>답변 조회</a>
    </nav>
    {lookup ? <InquiryLookup /> : <><p>특정 주문에 관한 문의는 <a href="/order-status">이전 주문 조회</a>에서 주문을 선택하세요.</p><InquiryForm /></>}
  </div>;
}

function AnswerForm({id, onAnswer}: {id: number; onAnswer: () => void}) {
  const [busy,setBusy] = useState(false), [error,setError] = useState("");
  return <form className="support-form" onSubmit={async e => {
    e.preventDefault(); setBusy(true); setError("");
    try { await api("admin/inquiries/" + id + "/answer", fields(e.currentTarget)); onAnswer(); }
    catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }}>
    <label>답변 내용<textarea name="body" rows={4} required maxLength={4000} /></label>
    <button className="primary" disabled={busy}>답변 등록</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}

export function InquiryInbox() {
  const list = useList<InboxItem>("admin/inquiries");
  const [feedback,setFeedback] = useState("");
  return <div className="support-area"><h1>1:1 문의 관리</h1>
    <section className="support-list"><h2>접수된 문의</h2>
      <p role="status">{feedback}</p>
      {list.rows.map(row => <details key={row.id}>
        <summary><span className="support-state">{row.reply ? "답변 완료" : "답변 대기"}</span>
          <strong>{row.title}</strong><time>{date(row.created_at)}</time></summary>
        <p>{row.org} · {row.phone} · {row.order_id
          ? <a href={"/orders/" + row.order_id}>{row.order_no}</a> : "일반 문의"}</p>
        <ThreadBody thread={row} />
        {!row.reply && <AnswerForm id={row.id} onAnswer={() => {setFeedback("답변을 등록했습니다."); list.reload();}} />}
      </details>)}
      <ListFooter list={list} empty="접수된 문의가 없습니다." />
    </section>
  </div>;
}
