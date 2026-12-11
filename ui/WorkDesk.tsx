import { useEffect, useState } from "react";
import { api, message } from "./api";
import { BulkExport } from "./BulkExport";
import { ReceiptLinks } from "./ReceiptLinks";
import "./staff-work.css";

const money = (n: number) => n.toLocaleString("ko-KR") + "원";

export function WorkDesk({
  payments,
  can,
}: {
  payments: boolean;
  can: (action: string) => boolean;
}) {
  const area = payments ? "payments" : "purchases",
    title = payments ? "결제관리" : "발주관리";
  const id = location.pathname.split("/")[2];
  const [rows, setRows] = useState<any[]>([]),
    [order, setOrder] = useState<any>(),
    [error, setError] = useState("");
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState("전체"),
    [loaded, setLoaded] = useState(false);
  useEffect(() => {
    api(id ? "orders/" + id : "orders?work=" + area)
      .then((data) => (id ? setOrder(data) : setRows(data)))
      .catch((e) => setError(message(e)))
      .finally(() => setLoaded(true));
  }, [id, area]);
  const status = (r: any) =>
    payments
      ? r.state_label === "견적 확정"
        ? "결제 대기"
        : "결제완료"
      : r.state_label === "최종 확정"
        ? "배송지 확정"
        : "배송지 확인 대기";
  const visible = rows.filter(
    (r) =>
      (filter === "전체" || status(r) === filter) &&
      (r.org + " " + r.order_no)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <div className="staff-work">
      {id && <a className="work-back" href={"/" + area}>← {title} 목록</a>}
      <h1>{title}</h1>
      {error && <p role="alert">{error}</p>}
      {id ? (
        <>
          {!loaded && <p role="status" className="work-empty">주문을 불러오는 중입니다.</p>}
          {order && (
            <>
              <header className="work-detail-head">
              <h2>{order.org}</h2>
              <p className="work-meta">
                <span>{order.order_no}</span><span className="state-pill" data-state={order.state_label}>{order.state_label}</span><span>모의 처리</span>
              </p>
              <a href={"/orders/" + id}>주문 상세</a>
              </header>
              {payments ? (
                <PaymentForm
                  key={order.edit_version}
                  order={order}
                  onSave={setOrder}
                  canPurchase={can("DOWNLOAD_ORDER")}
                />
              ) : (
                <BulkExport
                  key={order.id}
                  canAllocate={can("ALLOCATE")}
                  order={order}
                  canConfirm={can("CONFIRM_ORDER")}
                  onConfirm={setOrder}
                />
              )}
            </>
          )}
        </>
      ) : (
        <>
          <div className="search-panel work-desk-search">
            <label>
              기관명·주문번호
              <input placeholder="기관명 또는 주문번호 입력" type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <label>
              처리 상태
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                {(payments
                  ? ["전체", "결제 대기", "결제완료"]
                  : ["전체", "배송지 확인 대기", "배송지 확정"]
                ).map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="list-heading"><h2>주문 목록</h2>{loaded && <span>{visible.length.toLocaleString()}건</span>}</div>
          {!loaded ? <p role="status" className="work-empty">주문을 불러오는 중입니다.</p> : !visible.length ? (
            <p className="work-empty">
              {payments
                ? "해당하는 견적 확정 주문이 없습니다."
                : "해당하는 결제완료 또는 발주 확정 주문이 없습니다."}
            </p>
          ) : (
            <div className="scroll order-list work-results">
              <table>
                <thead>
                  <tr>
                    {["기관명", "주문번호", "접수일", "상태"].map((k) => (
                      <th key={k}>{k}</th>
                    ))}
                    {payments && <th scope="col">결제증빙</th>}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((r) => (
                    <tr key={r.id}>
                      <td className="work-org">
                        <a href={"/" + area + "/" + r.id}>{r.org}</a>
                      </td>
                      <td data-label="주문번호">
                        <a href={"/" + area + "/" + r.id}>{r.order_no}</a>
                      </td>
                      <td data-label="접수일">
                        {new Date(r.received).toLocaleDateString("ko-KR", {timeZone:"Asia/Seoul"})}
                      </td>
                      <td data-label="상태"><span className="state-pill" data-state={status(r)}>{status(r)}</span></td>
                      {payments && <td data-label="결제증빙">{r.proof_filename ? (
                        <div className="payment-proof">
                          <span>{r.proof_filename}</span>
                          <ReceiptLinks id={r.id} label={r.proof_filename} />
                        </div>
                      ) : "미등록"}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function PaymentForm({
  order,
  onSave,
  canPurchase,
}: {
  order: any;
  onSave: (d: any) => void;
  canPurchase: boolean;
}) {
  const suggested = order.overview.payment;
  const [method, setMethod] = useState(
    suggested === "법인카드"
      ? "신용카드"
      : ["신용카드", "계좌이체"].includes(suggested) ? suggested : "",
  );
  const [evidence, setEvidence] = useState(""),
    [proof, setProof] = useState<File>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  if (order.payment)
    return (
      <section>
        <h2>결제완료</h2>
        <p>
          {order.payment.payment_method} · {money(order.payment.paid_amount)} ·
          처리자 {order.payment.paid_by} ·{" "}
          {new Date(order.payment.paid_at).toLocaleString("ko-KR")}
        </p>
        <p>
          결제증빙{" "}
          <a href={"/api/orders/" + order.id + "/payment/proof"}>
            {order.payment.file_name}
          </a>
        </p>
        {canPurchase && (
          <a className="quote-open" href={"/purchases/" + order.id}>
            발주관리 열기
          </a>
        )}
      </section>
    );
  if (!order.quote_issued || order.confirmation)
    return (
      <p>
        {order.confirmation
          ? "이전 절차로 확정한 주문입니다."
          : "주문관리에서 견적을 먼저 확정하세요."}
      </p>
    );
  const amount = order.quote_total ?? order.order_item.reduce(
    (sum: number, i: any) =>
      sum +
      i.qty *
        (order.quote_rate == null
          ? Number(i.snapshot.할인단가)
          : Math.floor(
              (Number(i.snapshot.판매단가) * (100 - order.quote_rate) + 50) /
                100,
            )),
    Number(order.quote_shipping),
  );
  return (
    <form
      className="template-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!proof || busy) return;
        if (proof.size > 3 * 1024 * 1024 || !proof.size) {
          setError("3MB 이하의 결제증빙 파일을 선택하세요.");
          return;
        }
        const f = new FormData();
        f.set("version", String(order.edit_version));
        f.set("method", method);
        f.set("evidence", evidence);
        f.set("proof", proof);
        setBusy(true);
        setError("");
        try {
          onSave(await api("orders/" + order.id + "/payment", f));
        } catch (err) {
          setError(message(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2>결제 확인</h2>
      <p>
        견적 확정금액 <strong>{money(amount)}</strong> · 배송비{" "}
        {money(order.quote_shipping)} 포함
      </p>
      <fieldset disabled={busy}>
        <label>
          확정 결제수단
          <select
            required
            value={method}
            onChange={(e) => {
              setMethod(e.target.value);
              setEvidence("");
            }}
          >
            <option value="">선택</option>
            {["신용카드", "계좌이체"].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        {method === "계좌이체" && (
          <label>
            증빙 종류 (선택)
            <select
              value={evidence}
              onChange={(e) => setEvidence(e.target.value)}
            >
              <option value="">미기재</option>
              <option>세금계산서</option>
              <option>현금영수증</option>
            </select>
          </label>
        )}
        <label>
          결제증빙 파일 (PDF·JPG·PNG, 최대 3MB)
          <input
            type="file"
            accept=".pdf,.jpg,.jpeg,.png"
            required
            onChange={(e) => setProof(e.target.files?.[0])}
          />
        </label>
      </fieldset>
      <button className="primary" disabled={busy || !proof || !method}>
        결제완료 처리
      </button>
      <p role="status">{error}</p>
    </form>
  );
}
