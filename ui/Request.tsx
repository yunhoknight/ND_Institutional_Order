import React, { useEffect, useRef, useState } from "react";
import { api, message } from "./api";
import { Icon } from "./Icon";
import "./consumer.css";
import { deliveryFee, DestinationShipping, ShippingConditionsDialog } from "./ProductShipping";
import { usePostcodes } from "./usePostcodes";
import { AddressSearch } from "./AddressSearch";
import {
  DeliveryPaste,
  fields,
  type Address,
  type PasteStart,
} from "./DeliveryPaste";
const empty = (): Address => ({
  name: "",
  phone: "",
  zip: "",
  address: "",
  detail: "",
  memo: "",
});
type Option = {
  product: string;
  name: string;
  option: string;
  label: string;
  sale: number;
  discount: number;
  status: string;
  shipping?: Record<string, string>;
};
const row = () => ({
  id: crypto.randomUUID(),
  link: "",
  option: "",
  qty: "1",
  revision: 0,
  options: [] as Option[],
  published: "",
  error: "",
  delivery: empty(),
});
type Row = ReturnType<typeof row>;
const money = (n: number) => n.toLocaleString("ko-KR") + "원";
const defaultBuyer = {
  org: "", contact: "", phone: "", payment: "신용카드", other: "", email: "", shipDate: "", note: "",
};
export type EditableOrder = {
  org: string; phone: string; orderNo: string; version: number;
  buyer: typeof defaultBuyer;
  rows: (Pick<Row, "id" | "link" | "option" | "revision" | "delivery"> & { qty: number })[];
};
export function Request({ edit, onBack }: {
  edit?: EditableOrder;
  onBack?: (savedContact?: Pick<EditableOrder, "org" | "phone">) => void;
} = {}) {
  const [rows, setRows] = useState([row()]),
    [buyer, setBuyer] = useState(defaultBuyer),
    [msg, setMsg] = useState(""),
    [receipt, setReceipt] = useState<any>(),
    [busy, setBusy] = useState(false);
  const [paste, setPaste] = useState(""),
    [mapping, setMapping] = useState([
      "link",
      "qty",
      "name",
      "phone",
      "zip",
      "address",
      "detail",
      "memo",
    ]);
  useEffect(() => {
    if (!edit) return;
    setBuyer(edit.buyer);
    const initial: Row[] = edit.rows.map((x) => ({ ...row(), ...x, qty: String(x.qty), options: [], published: "", error: "" }));
    setRows(initial);
    for (const x of initial) void resolve(x);
  }, []);
  useEffect(() => {
    if (!edit && location.hash.startsWith("#receipt=")) {
      const id = location.hash.slice(9);
      api("public/receipt/" + encodeURIComponent(id))
        .then((r) =>
          setReceipt({
            number: r.order_no,
            received: r.received,
            discount: r.discount_total,
          }),
        )
        .catch((e) => setMsg(message(e)));
    }
  }, []);
  const seq = useRef(new Map<string, number>());
  const gridRef = useRef<HTMLDivElement>(null);
  const [searchId, setSearchId] = useState<string | null>(null);
  const pendingDetail = useRef<string | null>(null);
  useEffect(() => {
    if (searchId || !pendingDetail.current) return;
    const detail = document.getElementById("detail-" + pendingDetail.current) as HTMLInputElement | null;
    pendingDetail.current = null;
    detail?.focus();
    detail?.select();
  }, [searchId]);
  const [deliveryPaste, setDeliveryPaste] = useState<PasteStart | null>(null);
  const [shippingProduct, setShippingProduct] = useState<Option | null>(null);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [pasteNotice, setPasteNotice] = useState("");
  const postcodeFor = usePostcodes(rows);
  function applyDelivery(
    index: number,
    patches: Partial<Address>[],
    copyProduct: boolean,
  ) {
    const anchor = rows[index];
    const extra = Array.from(
      { length: Math.max(0, index + patches.length - rows.length) },
      () => {
        const fresh = row();
        return copyProduct && anchor
          ? { ...anchor, id: fresh.id, error: "", delivery: fresh.delivery }
          : fresh;
      },
    );
    setRows((current) =>
      [...current, ...extra].map((r, i) => {
        const patch = patches[i - index];
        return patch ? { ...r, delivery: { ...r.delivery, ...patch } } : r;
      }),
    );
    setDeliveryPaste(null);
    setPasteNotice(
      `${index + 1}행부터 배송지를 적용했습니다.` +
        (extra.length && !copyProduct
          ? " 새 행의 상품과 수량을 입력하세요."
          : ""),
    );
    requestAnimationFrame(() => scrollGroup(true));
  }
  function scrollGroup(delivery: boolean) {
    const grid = gridRef.current;
    const first = grid?.querySelector<HTMLElement>(
      "thead th[data-delivery-start]",
    );
    if (grid && first)
      grid.scrollTo({
        left: delivery
          ? first.getBoundingClientRect().left -
            grid.getBoundingClientRect().left +
            grid.scrollLeft -
            40
          : 0,
        behavior: "instant",
      });
  }
  const [pending, setPending] = useState(
    !!sessionStorage.getItem("pending-order"),
  );
  const [changes, setChanges] = useState<string[]>([]);
  function update(id: string, patch: Partial<Row>) {
    setRows((old) => old.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  }
  async function resolve(x: Row) {
    const ticket = (seq.current.get(x.id) || 0) + 1;
    seq.current.set(x.id, ticket);
    try {
      const d = await api("public/resolve", { link: x.link });
      if (seq.current.get(x.id) !== ticket) return;
      const choice =
        d.options.find((o: Option) => o.option === x.option) ||
        (d.options.length === 1 ? d.options[0] : undefined);
      update(x.id, {
        revision: d.revision,
        options: d.options,
        option: choice?.option || "",
        published: d.published,
        error: "",
      });
      return choice as Option | undefined;
    } catch (e) {
      if (seq.current.get(x.id) === ticket)
        update(x.id, {
          options: [],
          option: "",
          revision: 0,
          error: message(e),
        });
    }
  }
  const selected = (x: Row) => x.options.find((o) => o.option === x.option);
  const used = rows.filter(
    (x) => x.link || Object.values(x.delivery).some(Boolean) || x.qty !== "1",
  );
  const total = (k: "sale" | "discount") =>
    used.reduce((a, x) => a + (selected(x)?.[k] || 0) * Number(x.qty), 0);
  async function submit() {
    if (busy) return;
    setSubmitAttempted(true);
    setBusy(true);
    setMsg("");
    try {
      if (edit) {
        const data = { buyer, rows: used.map(({ id, link, option, qty, revision, delivery }) => ({ id, link, option, qty: Number(qty), revision, delivery })) };
        const result = await api("public/order-edit", { org: edit.org, phone: edit.phone, orderNo: edit.orderNo, version: edit.version, order: data });
        setReceipt(result);
        return;
      }
      let entry = JSON.parse(sessionStorage.getItem("pending-order") || "null");
      if (!entry) {
        const data = {
          buyer,
          rows: used.map(({ id, link, option, qty, revision, delivery }) => ({
            id,
            link,
            option,
            qty: Number(qty),
            revision,
            delivery,
          })),
        };
        await api("public/validate", data);
        entry = { key: crypto.randomUUID(), data };
        sessionStorage.setItem("pending-order", JSON.stringify(entry));
        setPending(true);
      }
      const result = await api("public/submit", entry.data, entry.key);
      setReceipt(result);
      history.replaceState(null, "", "#receipt=" + result.id);
      sessionStorage.removeItem("pending-order");
      setPending(false);
    } catch (e: any) {
      if (!edit && (e.status === 409 || e.status === 422)) {
        sessionStorage.removeItem("pending-order");
        setPending(false);
      }
      if (e.message === "가격 버전 변경") {
        const diffs = [];
        for (const x of used) {
          const old = selected(x),
            next = await resolve(x);
          diffs.push(
            (old?.name || x.link) +
              " · 판매 " +
              money(old?.sale || 0) +
              " → " +
              money(next?.sale || 0) +
              " / 할인 " +
              money(old?.discount || 0) +
              " → " +
              (next ? money(next.discount) : "조회 필요"),
          );
        }
        setChanges(diffs);
      }
      setMsg(message(e));
    } finally {
      setBusy(false);
    }
  }
  if (receipt)
    return (
      <section className="consumer-receipt">
        <span className="consumer-icon"><Icon name="order" /></span>
        <h1>{edit ? "주문이 수정되었습니다" : "주문이 접수되었습니다"}</h1>
        <p>담당자가 가격과 배송 배정을 확인합니다.</p>
        <dl>
          <div><dt>주문번호</dt><dd>{receipt.number}</dd></div>
          <div><dt>접수일시</dt><dd>{new Date(receipt.received).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}</dd></div>
          <div><dt>예상 할인가</dt><dd>{money(receipt.discount)}</dd></div>
        </dl>
        <div className="consumer-receipt-actions">
          {edit && onBack
            ? <button className="primary" onClick={() => onBack({org: buyer.org, phone: buyer.phone})}>이전 주문 조회</button>
            : <a className="primary" href="/order-status">이전 주문 조회</a>}
          <a href="/request-order">새 주문 접수</a>
        </div>
      </section>
    );
  const pasted = paste
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) =>
      Object.fromEntries(
        line.split("\t").map((value, i) => [mapping[i] || "skip", value]),
      ),
    );
  return (
    <div className="consumer-request">
      <div className="page-title">
        {edit && <button type="button" className="consumer-back" disabled={busy} onClick={() => onBack?.()}>← 조회 결과로 돌아가기</button>}
        <h1>{edit ? "주문 수정" : "기관 주문 접수"}</h1>
        <p>{edit && <strong>{edit.orderNo} · </strong>}상품 링크로 가격을 조회하고, 상품별 수량과 배송지를 입력하세요.</p>
        <p className="bulk-discount">20개 이상 대량주문 시 <strong>기본 할인율 10%</strong>가 적용됩니다.</p>
      </div>
      <fieldset className="entry-layout" disabled={busy || (!edit && pending)}>
        <section className="buyer-panel" id="buyer-info">
          <div className="panel-heading">
            <h2>
              <Icon name="person" />
              주문자 정보
            </h2>
            <small>
              <b className="required-dot" /> 필수 항목
            </small>
          </div>
          <div className="buyer-fields">
            {(
              Object.entries({
                org: "기관명",
                contact: "주문자명",
                phone: "연락처",
                payment: "결제예정 수단",
                email: "이메일 (선택)",
                shipDate: "요청출고일 (선택)",
                note: "메모 (선택)",
              }) as [keyof typeof buyer, string][]
            ).map(([k, label]) =>
              k === "payment" ? (
                <label key={k}>
                  <span>
                    {label}
                    <b className="required-dot" aria-hidden="true" />
                  </span>
                  <select
                    value={buyer.payment}
                    onChange={(e) =>
                      setBuyer({ ...buyer, payment: e.target.value })
                    }
                  >
                    {["신용카드", "법인카드", "계좌이체", "기타"].map(
                      (method) => (
                        <option key={method}>{method}</option>
                      ),
                    )}
                  </select>
                </label>
              ) : (
                <label key={k} className={"buyer-" + k}>
                  <span>
                    {label.replace(" (선택)", "")}
                    {["org", "contact", "phone"].includes(k) && (
                      <b className="required-dot" aria-hidden="true" />
                    )}
                  </span>
                  <input
                    aria-label={label}
                    placeholder={
                      {
                        org: "기관명 입력",
                        contact: "이름 입력",
                        phone: "010-0000-0000",
                        email: "name@example.com",
                        note: "주문 시 전달할 내용",
                        shipDate: "",
                        payment: "",
                        other: "",
                      }[k]
                    }
                    value={buyer[k]}
                    type={k === "shipDate" ? "date" : k === "phone" ? "tel" : k === "email" ? "email" : "text"}
                    autoComplete={({ org: "organization", contact: "name", phone: "tel", email: "email" } as Record<string,string>)[k]}
                    onChange={(e) =>
                      setBuyer({ ...buyer, [k]: e.target.value })
                    }
                  />
                </label>
              ),
            )}
            {buyer.payment === "기타" && (
              <label>
                기타 설명
                <input
                  value={buyer.other}
                  onChange={(e) =>
                    setBuyer({ ...buyer, other: e.target.value })
                  }
                />
              </label>
            )}
          </div>
        </section>
        <aside className="order-summary" aria-label="주문 요약">
          <div className="summary-top">
            <h2>주문 요약</h2>
            <Icon name="order" />
          </div>
          <div className="summary-value">
            <small>예상 할인가</small>
            <strong>
              {total("discount").toLocaleString("ko-KR")}
              <em>원</em>
            </strong>
          </div>
          <dl>
            {[
              [
                "상품·옵션",
                new Set(
                  used
                    .filter((x) => selected(x))
                    .map((x) =>
                      JSON.stringify([selected(x)!.product, x.option]),
                    ),
                ).size,
                "종",
              ],
              ["총 수량", used.reduce((n, x) => n + Number(x.qty), 0), "개"],
              ["배송 행", used.length, "행"],
            ].map(([label, value, unit]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  {value}
                  <em>{unit}</em>
                </dd>
              </div>
            ))}
          </dl>
        </aside>
        <section className="product-panel" id="product-info">
          <div className="panel-heading">
            <h2>
              <Icon name="ship" />
              상품 및 배송지
            </h2>
            <div className="group-switch">
              <button onClick={() => scrollGroup(false)}>상품 정보</button>
              <button onClick={() => scrollGroup(true)}>
                배송 정보 <Icon name="arrow" />
              </button>
            </div>
          </div>
          <div className="delivery-paste-bar">
            <button
              onClick={() =>
                setDeliveryPaste({ index: 0, field: "name", text: "" })
              }
            >
              배송지 엑셀 붙여넣기
            </button>
            <span>
              배송지 셀을 선택하고 Ctrl+V로 여러 행을 붙여넣을 수 있습니다.
            </span>
          </div>
          {pasteNotice && (
            <p className="paste-notice" role="status">
              {pasteNotice}
            </p>
          )}
          <div
            className="scroll grid"
            ref={gridRef}
            tabIndex={0}
            aria-label="상품과 배송정보 입력 표"
          >
            <table>
              <thead>
                <tr className="group-head">
                  <th colSpan={11}>상품 정보</th>
                  <th colSpan={6}>배송 정보</th>
                  <th>편집</th>
                </tr>
                <tr>
                  {[
                    "행",
                    "상품 링크",
                    "상품명",
                    "옵션",
                    "수량",
                    "배송비",
                    "추가배송비",
                    "판매단가",
                    "할인단가",
                    "판매합계",
                    "할인합계",
                    ...Object.values(fields),
                    "행 작업",
                  ].map((x) => (
                    <th key={x} scope="col" data-delivery-start={x === fields.name ? true : undefined}>{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((x, i) => {
                  const o = selected(x);
                  const postalCheck = postcodeFor(x.delivery);
                  const checkRequired = submitAttempted && used.includes(x);
                  const zipError = postalCheck?.error || (checkRequired && !x.delivery.zip.trim());
                  const missingAddress = checkRequired && !x.delivery.address.trim();
                  const addressMismatch = postalCheck?.status === "mismatch";
                  const reviewAddress = postalCheck?.status === "unverified" && Boolean(x.delivery.address.trim());
                  const addressHint = missingAddress ? "기본주소를 입력하세요."
                    : addressMismatch ? "우편번호와 주소가 다릅니다. 두 값을 확인하세요."
                    : reviewAddress ? "주소 일치를 확인할 수 없습니다. 도로명과 건물번호 또는 지번을 확인하세요." : "";
                  return (
                    <tr key={x.id}>
                      <td className="row-index">
                        {i + 1} {x.error}
                      </td>
                      <td>
                        <div className="lookup">
                          <input
                            aria-label="상품 링크"
                            placeholder="https://www.jnmall.kr/product/1-55"
                            value={x.link}
                            onChange={(e) => {
                              seq.current.set(
                                x.id,
                                (seq.current.get(x.id) || 0) + 1,
                              );
                              update(x.id, {
                                link: e.target.value,
                                option: "",
                                options: [],
                                revision: 0,
                                published: "",
                              });
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") resolve(x);
                            }}
                          />
                          <button onClick={() => resolve(x)}>조회</button>
                        </div>
                      </td>
                      <td>
                        {x.options[0]?.name || <span className="muted">—</span>}
                        <small>
                          {x.published &&
                            new Date(x.published).toLocaleString("ko-KR", {
                              timeZone: "Asia/Seoul",
                            })}
                        </small>
                      </td>
                      <td>
                        {x.options.length === 1 && o?.option === "BASE" ? (
                          "기본상품"
                        ) : (
                          <select
                            aria-label="옵션"
                            value={x.option}
                            onChange={(e) =>
                              update(x.id, { option: e.target.value })
                            }
                          >
                            <option value="">옵션 선택</option>
                            {x.options.map((o) => (
                              <option
                                disabled={o.status !== "판매"}
                                key={o.option}
                                value={o.option}
                              >
                                {o.label || "기본"} · {o.status}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>
                      <td>
                        <input
                          aria-label="수량"
                          type="number"
                          min="1"
                          value={x.qty}
                          onChange={(e) =>
                            update(x.id, { qty: e.target.value })
                          }
                        />
                      </td>
                      <td data-label="배송비" className="fee-cell">
                        {o ? <>
                          <strong>{deliveryFee(o.shipping, o.sale, Number(x.qty))}</strong>
                          <button type="button" className="shipping-conditions-link" aria-haspopup="dialog"
                            onClick={() => setShippingProduct(o)}>배송 조건</button>
                        </> : x.options.length ? "옵션 선택" : "—"}
                      </td>
                      <td data-label="추가배송비" className="fee-cell" aria-live="polite">
                        {o ? <DestinationShipping policy={o.shipping}
                            area={postalCheck && (postalCheck.shippingArea ?? "UNKNOWN")}
                            hasAddress={Boolean(x.delivery.zip || x.delivery.address)} />
                          : x.options.length ? "옵션 선택" : "—"}
                      </td>
                      {[
                        o?.sale,
                        o?.discount,
                        o && o.sale * Number(x.qty),
                        o && o.discount * Number(x.qty),
                      ].map((n, i) => (
                        <td key={i} data-label={["판매단가","할인단가","판매합계","할인합계"][i]}>{n === undefined ? "—" : money(n)}</td>
                      ))}
                      {(Object.keys(fields) as (keyof Address)[]).map((k) => (
                        <td key={k}>
                          <label>
                            <span className="mobile">{fields[k]}</span>
                            <input
                              aria-label={fields[k]}
                              id={k === "detail" ? "detail-" + x.id : undefined}
                              aria-invalid={(k === "zip" && zipError) || (k === "address" && (missingAddress || addressMismatch)) || undefined}
                              data-needs-review={k === "address" && reviewAddress || undefined}
                              aria-describedby={k === "zip" && (postalCheck || zipError) ? "zip-check-"+x.id
                                : k === "address" && addressHint ? "address-check-"+x.id : undefined}
                              value={x.delivery[k]}
                              onPaste={(e) => {
                                const text =
                                  e.clipboardData.getData("text/plain");
                                if (!/[\t\r\n]/.test(text)) return;
                                e.preventDefault();
                                setDeliveryPaste({ index: i, field: k, text });
                              }}
                              onKeyDown={(e) => {
                                if (
                                  e.key !== "Enter" ||
                                  e.nativeEvent.isComposing
                                )
                                  return;
                                e.preventDefault();
                                const tr = e.currentTarget.closest("tr");
                                const next = e.shiftKey
                                  ? tr?.previousElementSibling
                                  : tr?.nextElementSibling;
                                next
                                  ?.querySelector<HTMLInputElement>(
                                    `input[aria-label="${fields[k]}"]`,
                                  )
                                  ?.focus();
                              }}
                              onChange={(e) =>
                                update(x.id, {
                                  delivery: {
                                    ...x.delivery,
                                    [k]: e.target.value,
                                  },
                                })
                              }
                            />
                          </label>
                          {k === "zip" && <button type="button" className="find-address"
                            aria-label={`${i+1}행 주소 검색`} aria-haspopup="dialog"
                            onClick={() => setSearchId(x.id)}>주소 검색</button>}
                          {k === "zip" && (postalCheck || zipError) && (
                            <div className="zip-check" id={"zip-check-"+x.id} aria-live="polite"
                              data-error={zipError}>
                              {postalCheck?.message || "우편번호를 입력하세요."}
                              {postalCheck?.suggested && <button type="button" onClick={() =>
                                update(x.id,{delivery:{...x.delivery,zip:postalCheck.suggested}})}>
                                추천 {postalCheck.suggested} 적용
                              </button>}
                            </div>
                          )}
                          {k === "address" && addressHint && <div className="zip-check" data-error="true"
                            id={"address-check-"+x.id} aria-live="polite">{addressHint}</div>}
                        </td>
                      ))}
                      <td>
                        <button onClick={() =>
                          setRows([...rows, { ...x, id: crypto.randomUUID(), delivery: empty() }])
                        }>
                          상품 복제
                        </button>
                        {i > 0 && Object.values(x.delivery).some(value => value.trim()) && (
                          <button
                            disabled={!selected(rows[i - 1])}
                            title="바로 위 행에서 선택한 상품·옵션·수량을 이 행에 복사합니다."
                            onClick={() => {
                              const above = rows[i - 1];
                              // Ignore an earlier lookup for the product being replaced.
                              seq.current.set(x.id, (seq.current.get(x.id) || 0) + 1);
                              update(x.id, {
                                link: above.link,
                                options: above.options,
                                option: above.option,
                                qty: above.qty,
                                revision: above.revision,
                                published: above.published,
                                error: "",
                              });
                            }}
                          >
                            위 상품 복사
                          </button>
                        )}
                        {i > 0 && (
                          <button
                            onClick={() => {
                              if (
                                !Object.values(x.delivery).some(Boolean) ||
                                confirm("기존 배송정보를 덮어쓸까요?")
                              )
                                update(x.id, {
                                  delivery: { ...rows[i - 1].delivery },
                                });
                            }}
                          >
                            위 배송지 복사
                          </button>
                        )}
                        <button
                          onClick={() => {
                            if (confirm("행을 삭제할까요?"))
                              setRows(rows.filter((r) => r.id !== x.id));
                          }}
                        >
                          삭제
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="row-tools">
            <button onClick={() => setRows([...rows, row()])}>
              <Icon name="plus" />행 추가
            </button>
            <details>
              <summary>여러 셀 붙여넣기</summary>
              <textarea
                aria-label="탭으로 구분한 셀"
                value={paste}
                onChange={(e) => setPaste(e.target.value)}
              />
              {mapping.map((v, i) => (
                <select
                  key={i}
                  value={v}
                  aria-label={i + 1 + "열"}
                  onChange={(e) =>
                    setMapping(
                      mapping.map((x, j) => (j === i ? e.target.value : x)),
                    )
                  }
                >
                  {Object.entries({
                    skip: "건너뛰기",
                    link: "상품 링크",
                    qty: "수량",
                    ...fields,
                  }).map(([k, n]) => (
                    <option key={k} value={k}>
                      {n}
                    </option>
                  ))}
                </select>
              ))}
              {pasted.map((p, i) => (
                <p key={i}>
                  {i + 1}행 · {Object.values(p).join(" / ")}{" "}
                  {(!p.link || !/^\d+$/.test(p.qty) || +p.qty < 1) &&
                    "링크·수량 확인"}
                </p>
              ))}
              <button
                disabled={
                  !pasted.length ||
                  pasted.some(
                    (p) => !p.link || !/^\d+$/.test(p.qty) || +p.qty < 1,
                  )
                }
                onClick={() => {
                  setRows([
                    ...used,
                    ...pasted.map((p) => ({
                      ...row(),
                      link: p.link,
                      qty: p.qty,
                      delivery: Object.assign(
                        empty(),
                        Object.fromEntries(
                          Object.entries(p).filter(([k]) => k in fields),
                        ),
                      ),
                    })),
                  ]);
                  setPaste("");
                }}
              >
                미리보기 적용
              </button>
            </details>
          </div>
        </section>
      </fieldset>
      {shippingProduct && <ShippingConditionsDialog product={shippingProduct} onClose={() => setShippingProduct(null)} />}
      {searchId && <AddressSearch onClose={() => setSearchId(null)} onSelect={(zip, address) => {
        setRows(old => old.map(row => row.id === searchId
          ? { ...row, delivery: { ...row.delivery, zip, address } } : row));
        pendingDetail.current = searchId;
        setSearchId(null);
      }} />}
      {deliveryPaste && (
        <DeliveryPaste
          start={deliveryPaste}
          targets={rows.map((r) => ({
            delivery: r.delivery,
            product: r.options[0]?.name || r.link,
          }))}
          onApply={applyDelivery}
          onClose={() => setDeliveryPaste(null)}
        />
      )}
      <section className="submit-panel" id="submit-order">
        <div>
          <strong>
            접수 예정 금액 <b>{money(total("discount"))}</b>
          </strong>
          <p>
            판매가 {money(total("sale"))} · 절감{" "}
            {money(total("sale") - total("discount"))} · 배송비는 각 행에 별도 표시되며 견적에서 확정됩니다.
          </p>
        </div>
        {changes.map((x, i) => (
          <p key={i}>{x}</p>
        ))}
        <button className="primary" disabled={busy} onClick={submit}>
          {busy ? "저장 중…" : edit ? (changes.length ? "변경 가격 확인 후 수정 저장" : "주문 수정 저장") : pending
            ? "같은 접수키로 결과 확인"
            : changes.length
              ? "변경 가격 확인 후 접수"
              : "주문 접수하기"}
          <Icon name="arrow" />
        </button>
        <p role="status">{msg}</p>
      </section>
    </div>
  );
}
