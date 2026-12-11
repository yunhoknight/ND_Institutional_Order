import React, { useState, useEffect } from "react";
import { api, message, upload } from "./api";
import { ReceiptLinks } from "./ReceiptLinks";
import { DocumentPreview } from "./DocumentPreview";
import { QuotePaper } from "./QuotePaper";
import type { Sheet } from "./quoteDocument";
import "./quotation.css";
import "./staff-work.css";
import { Icon } from "./Icon";
const columns = {
  items: [
    "상품행키",
    "상품코드",
    "상품명",
    "옵션조합코드",
    "옵션명/값",
    "공급업체코드",
    "업체명",
    "과세구분",
    "판매단가",
    "할인단가",
    "수량",
  ],
  destinations: [
    "배송지키",
    "수령인",
    "연락처",
    "우편번호",
    "기본주소",
    "상세주소",
    "배송요청",
  ],
  matches: ["상품행키", "배송지키", "수량"],
};
const labels = {
  items: "주문 상품",
  destinations: "배송지",
  matches: "수량 배정",
};
type Group = keyof typeof columns;
type Manual = Record<Group, Record<string, string>[]>;
function blank(k: Group) {
  return Object.fromEntries(columns[k].map((c) => [c, ""]));
}
const initial = {
  org: "",
  contact: "",
  phone: "",
  payment: "법인카드",
  other: "",
};
function NewOrder({ orders }: { orders: any[] }) {
  const [b, setB] = useState(initial),
    [m, setM] = useState<Manual>({
      items: [blank("items")],
      destinations: [blank("destinations")],
      matches: [blank("matches")],
    }),
    [p, setP] = useState<any>(),
    [msg, setMsg] = useState(""),
    [key, setKey] = useState(crypto.randomUUID()),
    [working, setWorking] = useState(false);
  const related = orders.filter((o) => b.org && o.org === b.org);
  return (
    <section>
      <h2>관리자 주문등록</h2>
      {(["org", "contact", "phone"] as const).map((k, i) => (
        <label key={k}>
          {["기관명", "주문자명", "연락처"][i]}
          <input
            list={k === "org" ? "orgs" : undefined}
            value={b[k]}
            onChange={(e) => setB({ ...b, [k]: e.target.value })}
          />
        </label>
      ))}
      <datalist id="orgs">
        {Array.from(new Set(orders.map((o) => o.org))).map((n) => (
          <option key={n}>{n}</option>
        ))}
      </datalist>
      <label>
        결제예정 수단
        <select
          value={b.payment}
          onChange={(e) => setB({ ...b, payment: e.target.value })}
        >
          {["신용카드", "법인카드", "계좌이체", "기타"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      {b.payment === "기타" && (
        <label>
          기타 설명
          <input
            value={b.other}
            onChange={(e) => setB({ ...b, other: e.target.value })}
          />
        </label>
      )}
      {!!related.length && (
        <p>
          같은 기관의 주문 {related.length}건이 있습니다. 중복 여부를
          확인하세요.{" "}
          <button
            onClick={async () => {
              try {
                const d = await api("orders/" + related[0].id);
                setB({ ...b, contact: d.contact, phone: d.phone });
              } catch (e) {
                setMsg(message(e));
              }
            }}
          >
            최근 연락처 불러오기
          </button>
        </p>
      )}
      <p>
        <a href="/api/orders/example" download="order.xlsx">
          상품·배송지·배정 엑셀 양식
        </a>
      </p>
      <input
        type="file"
        accept=".xlsx"
        aria-label="주문 엑셀"
        onChange={async (e) => {
          setP(null);
          const f = e.target.files?.[0];
          if (f)
            try {
              const result = await upload("orders/preview", f);
              setP(result);
              if (!result.errors.length) setM(result.manual);
              setMsg(
                result.errors.join(" · ") ||
                  (result.duplicate
                    ? "동일 파일 미리보기 이력이 있습니다"
                    : "파일 검증 완료"),
              );
            } catch (err) {
              setMsg(message(err));
            }
        }}
      />
      {p && (
        <button
          onClick={() => {
            setP(null);
            setMsg("수기 편집으로 전환했습니다");
          }}
        >
          수기로 편집
        </button>
      )}
      {(Object.keys(columns) as Group[]).map((k) => (
        <div key={k}>
          <h3>{labels[k]}</h3>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {columns[k].map((f) => (
                    <th key={f}>{f}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {m[k].map((r, i) => (
                  <tr key={i}>
                    {columns[k].map((f) => (
                      <td key={f}>
                        <input
                          aria-label={labels[k] + " " + (i + 1) + " " + f}
                          readOnly={!!p}
                          value={r[f] ?? ""}
                          onChange={(e) =>
                            setM({
                              ...m,
                              [k]: m[k].map((x, j) =>
                                i === j ? { ...x, [f]: e.target.value } : x,
                              ),
                            })
                          }
                        />
                      </td>
                    ))}
                    {!p && (
                      <td>
                        <button
                          onClick={() =>
                            setM({ ...m, [k]: m[k].filter((_, j) => j !== i) })
                          }
                        >
                          삭제
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!p && (
            <button onClick={() => setM({ ...m, [k]: [...m[k], blank(k)] })}>
              행 추가
            </button>
          )}
        </div>
      ))}
      <button
        disabled={working || !!p?.errors.length}
        onClick={async () => {
          setWorking(true);
          try {
            const r = await api(
              "orders",
              { buyer: b, manual: p ? null : m, previewId: p?.id || null },
              key,
            );
            location.href = "/orders/" + r.id;
          } catch (e: any) {
            setMsg(message(e));
            if (e.status === 422) setKey(crypto.randomUUID());
          } finally {
            setWorking(false);
          }
        }}
      >
        주문 등록
      </button>
      <p role="status">{msg}</p>
    </section>
  );
}
import { Quotation } from "./Quotation";


type Can = (action: string) => boolean;

function Detail({ id, can }: { id: string; can: Can }) {
  const [d, setD] = useState<any>(),
    [msg, setMsg] = useState("");
  const show = setD;
  useEffect(() => {
    api("orders/" + id)
      .then(show)
      .catch((e) => setMsg(message(e)));
  }, [id]);
  async function edit(fields: object) {
    try {
      show(
        await api("orders/" + id + "/edit", {
          version: d.edit_version,
          ...fields,
        }),
      );
      setMsg("저장했습니다");
    } catch (e) {
      setMsg(message(e));
    }
  }
  if (!d) return <p>{msg || "주문을 불러오는 중입니다."}</p>;
  const suppliers = new Map<string, string>();
  for (const item of d.order_item) {
    const code = item.snapshot.공급업체코드;
    if (!suppliers.has(code)) suppliers.set(code, item.supplier_name || `업체명 미등록 · ${item.snapshot.상품명}`);
  }
  return (
    <div className="staff-work">
      <a className="work-back" href="/orders">← 주문 목록</a>
      <header className="work-detail-head">
      <h1>{d.org} 주문 상세</h1>
      <p className="work-meta"><span>{d.order_no}</span><span>{d.channel}</span><span className="state-pill" data-state={d.state_label}>{d.state_label}</span></p>
      <div className="work-actions">
      {can("READ_QUOTE") && <a className="quote-open" href={location.pathname + "?view=quote"}>
        견적서 미리보기 · 출력
      </a>}
      {can("COMPLETE_PAYMENT") && d.quote_issued && (!d.confirmation || d.payment) &&
        <a className="quote-open" href={"/payments/"+id}>결제관리 열기</a>}
      {can("DOWNLOAD_ORDER") && (d.payment || d.confirmation) &&
        <a className="quote-open" href={"/purchases/"+id}>발주관리 열기</a>}
      {((d.state_label === "견적 확정" && can("PRICE_QUOTE")) || (d.state_label === "결제완료" && can("COMPLETE_PAYMENT")) || (d.state_label === "최종 확정" && d.payment && can("CONFIRM_ORDER"))) && <button type="button" onClick={async () => {
        const description = d.state_label === "최종 확정" ? "최종 발주서" : d.state_label === "결제완료" ? "결제 기록과 증빙" : "확정 견적";
        if (!confirm(`${description}을 삭제하고 이전 단계로 돌아갈까요?`)) return;
        try { show(await api("orders/" + id + "/rollback", {version: d.edit_version})); setMsg("이전 단계로 되돌렸습니다"); }
        catch (e) { setMsg(message(e)); }
      }}>← 이전 단계로 되돌리기</button>}
      </div>
      </header>
      <section>
        <h2>접수 당시 정보</h2>
        <dl className="work-facts">
          <div><dt>주문자</dt><dd>{d.contact}</dd></div>
          <div><dt>연락처</dt><dd>{d.phone}</dd></div>
          <div><dt>결제예정 수단</dt><dd>{d.overview.payment} {d.overview.other}</dd></div>
          <div><dt>접수시각</dt><dd>{new Date(d.received).toLocaleString("ko-KR", {timeZone:"Asia/Seoul"})}</dd></div>
          <div><dt>판매가 합계</dt><dd>{d.sale_total.toLocaleString()}원</dd></div>
          <div><dt>예상 할인가</dt><dd>{d.discount_total.toLocaleString()}원</dd></div>
          <div><dt>가격 버전</dt><dd>{d.revision}</dd></div>
        </dl>
        <label>
          내부 담당자
          <select
            disabled={!!d.confirmation || !can("ALLOCATE")}
            value={d.assignee}
            onChange={(e) => edit({ assignee: e.target.value })}
          >
            {Array.from(new Set<string>(["미배정", d.assignee, ...d.assignees])).map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      </section>
      <section>
        <h2>상품별 검산</h2>
        {d.order_item.map((x: any) => {
          const sum = d.allocation.filter((m: any) => m.item_key === x.item_key)
              .reduce((n: number, m: any) => n + Number(m.qty), 0),
            diff = x.qty - sum;
          return (
            <p key={x.item_key}>
              <strong>
                {x.snapshot.상품명} {x.snapshot["옵션명/값"]}
              </strong>{" "}
              · {x.item_key} · {x.snapshot.과세구분} · 판매{" "}
              {x.snapshot.판매단가}원 / 할인 {x.snapshot.할인단가}원 · 주문{" "}
              {x.qty} / 배정 {sum} ·{" "}
              {diff === 0
                ? "일치"
                : diff > 0
                  ? "미배정 " + diff
                  : "초과 " + -diff}
            </p>
          );
        })}
        <h3>공급업체 확인</h3>
        <ul className="supplier-checks">
          {Array.from(suppliers, ([code, name]) => {
            const checked = d.checks.some((x: any) => x.supplier === code);
            return <li key={code}>
              <strong>{name}</strong>
              <button aria-label={name + (checked ? " 확인 완료" : " 확인")}
                disabled={checked || !!d.confirmation || !can("VERIFY_SUPPLIER")}
                onClick={() => edit({ supplier: code })}>{checked ? "확인 완료" : "확인"}</button>
            </li>;
          })}
        </ul>
      </section>
      <section><h2>현재 배송 배정</h2>
        <div className="scroll order-list"><table><thead><tr>{["상품명","옵션","배정수량","수령인","연락처","우편번호","배송지"].map(k=><th key={k}>{k}</th>)}</tr></thead>
          <tbody>{d.allocation.map((a:any)=>{
            const product=d.order_item.find((i:any)=>i.item_key===a.item_key).snapshot;
            const dest=d.destination.find((v:any)=>v.dest_key===a.dest_key).details;
            return <tr key={JSON.stringify([a.item_key,a.dest_key])}><td>{product.상품명}</td><td>{product["옵션명/값"] || "기본상품"}</td><td>{a.qty}</td><td>{dest.name}</td><td>{dest.phone}</td><td>{dest.zip}</td><td>{dest.address} {dest.detail}</td></tr>;
          })}</tbody></table></div>
      </section>
      <section>
        <h2>접수 원본 행</h2>
        {d.intake_row.map((r: any) => (
          <details key={r.position_no}>
            <summary>
              {r.position_no}행　{r.original.snapshot?.상품명}{" "}
              {r.original.input?.qty}　{r.original.input?.delivery.name}
            </summary>
            <>
              {r.original.input ? (
                <div>
                  <p>
                    {r.original.snapshot["옵션명/값"] || "기본상품"} · 판매단가{" "}
                    {r.original.snapshot.판매단가}원 · 할인단가{" "}
                    {r.original.snapshot.할인단가}원 · {r.original.input.qty}개
                  </p>
                  <p>
                    {r.original.input.delivery.name} ·{" "}
                    {r.original.input.delivery.phone} · (
                    {r.original.input.delivery.zip}){" "}
                    {r.original.input.delivery.address}{" "}
                    {r.original.input.delivery.detail}
                  </p>
                  <p>
                    배송 요청사항 {r.original.input.delivery.memo || "없음"}
                  </p>
                </div>
              ) : (
                (Object.keys(columns) as Group[]).map((k) => (
                  <div className="scroll" key={k}>
                    <h3>{labels[k]}</h3>
                    <table>
                      <thead>
                        <tr>
                          {columns[k].map((f) => (
                            <th key={f}>{f}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {r.original[k]?.map(
                          (record: Record<string, string>, i: number) => (
                            <tr key={i}>
                              {columns[k].map((f) => (
                                <td key={f}>{record[f]}</td>
                              ))}
                            </tr>
                          ),
                        )}
                      </tbody>
                    </table>
                  </div>
                ))
              )}
            </>
          </details>
        ))}
      </section>
      <p role="status">{msg}</p>
    </div>
  );
}
function QuoteLinks({id, number, ready}: {id: string; number: string; ready: boolean}) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [open, setOpen] = useState(false), [sheet, setSheet] = useState<Sheet>();
  async function preview() {
    setBusy(true); setError("");
    try { setSheet(await api("orders/"+id+"/quote")); setOpen(true); }
    catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }
  return <div className="document-actions">
    <button type="button" disabled={busy} aria-label={number+" 견적서 미리보기"} onClick={preview}>{ready ? "미리보기" : "초안 보기"}</button>
    {open && sheet && <DocumentPreview title={number+" 견적서"} onClose={() => setOpen(false)}><QuotePaper sheet={sheet} /></DocumentPreview>}
    {ready && <button type="button" disabled={busy} aria-label={number+" 견적서 PDF 다운로드"}
      onClick={async () => {
        setBusy(true); setError("");
        try {
          const sheet = await api("orders/"+id+"/quote");
          const {downloadQuote} = await import("./downloadQuote");
          await downloadQuote(sheet,number);
        } catch (err) { setError(message(err)); }
        finally { setBusy(false); }
      }}>{busy ? "생성 중…" : "PDF 다운로드"}</button>}
    {error && <small role="alert">{error}</small>}
  </div>;
}

export function Orders({ can }: { can: Can }) {
  const id = location.pathname.split("/")[2];
  const [rows, setRows] = useState<any[]>([]),
    [all, setAll] = useState<any[]>([]),
    [msg, setMsg] = useState(""),
    [loading, setLoading] = useState(true),
    [create, setCreate] = useState(false);
  useEffect(() => {
    if (!id)
      api("orders")
        .then((r) => {
          setRows(r);
          setAll(r);
        })
        .catch((e) => setMsg(message(e)))
        .finally(() => setLoading(false));
  }, [id]);
  if (id && new URLSearchParams(location.search).get("view") === "quote")
    return can("READ_QUOTE") ? <Quotation id={id} manager={can("PRICE_QUOTE")} /> : <p>견적서 열람 권한이 없습니다.</p>;
  if (id) return <Detail id={id} can={can} />;
  return (
    <div className="staff-work">
      <div className="page-top">
        <h1>주문 관리</h1>
        {can("CREATE_ORDER") && <button className="primary" onClick={() => setCreate(!create)}>
          {!create && <Icon name="plus" />}{create ? "등록 닫기" : "신규 주문 등록"}
        </button>}
      </div>
      {create && <NewOrder orders={all} />}
      <form
        className="search-panel work-search"
        onSubmit={async (e) => {
          e.preventDefault();
          setLoading(true);
          setMsg("");
          try {
            setRows(
              await api(
                "orders?" +
                  new URLSearchParams(new FormData(e.currentTarget) as any),
              ),
            );
          } catch (err) {
            setMsg(message(err));
          } finally {
            setLoading(false);
          }
        }}
      >
        <h2>주문 검색</h2>
        <div className="work-search-row">
          <label>기관명<input name="org" placeholder="기관명 입력" /></label>
          <label>주문번호<input name="order_no" placeholder="예: N2026-00001" /></label>
          <button className="primary" disabled={loading}>{loading ? "조회 중…" : "검색"}</button>
        </div>
        <details className="work-extra-filters">
          <summary>상세 검색 조건</summary>
          <div>{Object.entries({
          channel: "접수경로",
          state_label: "상태",
          assignee: "담당자",
          from: "시작일",
          to: "종료일",
        }).map(([k, v]) => (
          <label key={k}>
            {v}
            <input
              name={k}
              type={["from", "to"].includes(k) ? "date" : "text"}
            />
          </label>
        ))}</div>
        </details>
      </form>
      <p role="status">{msg}</p>
      <div className="list-heading">
        <h2>주문 목록</h2>
        {!loading && <span>{rows.length.toLocaleString()}건</span>}
      </div>
      {loading ? <p className="work-empty" role="status">주문을 불러오는 중입니다.</p> : !rows.length ? (
        <p className="work-empty">해당하는 주문이 없습니다.</p>
      ) : (
        <div className="scroll order-list work-results">
          <table>
            <thead>
              <tr>
                {[
                  "기관 / 주문번호",
                  "접수경로",
                  "접수시각",
                  "예상 할인가",
                  "상태",
                ].map((x) => (
                  <th key={x}>{x}</th>
                ))}
                {can("READ_QUOTE") && <th scope="col">견적서</th>}
                {can("COMPLETE_PAYMENT") && <th scope="col">결제 영수증</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.id}>
                  <td>
                    <a className="work-order-link" href={"/orders/" + x.id}>
                      <strong>{x.org}</strong><small>{x.order_no}</small>
                    </a>
                  </td>
                  <td data-label="접수경로">{x.channel}</td>
                  <td data-label="접수시각">
                    {new Date(x.received).toLocaleString("ko-KR", {
                      timeZone: "Asia/Seoul",
                      hour12: false,
                    })}
                  </td>
                  <td data-label="예상 할인가" className="work-amount">{x.discount_total.toLocaleString()}원</td>
                  <td data-label="상태">
                    <span
                      className="state-pill" data-state={x.state_label}
                    >
                      {x.state_label}
                    </span>
                  </td>
                  {can("READ_QUOTE") && <td data-label="견적서"><QuoteLinks id={x.id} number={x.order_no} ready={!!x.quote_available} /></td>}
                  {can("COMPLETE_PAYMENT") && <td data-label="결제 영수증">{x.receipt_available
                    ? <div className="document-actions"><ReceiptLinks id={x.id} label={x.order_no+" 결제 영수증"} /></div>
                    : <span className="document-empty">미등록</span>}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
