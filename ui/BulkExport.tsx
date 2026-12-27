import { useState } from "react";
import { api, message } from "./api";

type Address = {
  name: string;
  phone: string;
  zip: string;
  address: string;
  detail: string;
  memo: string;
};
type Product = {
  item: string;
  code: string;
  option: string;
  supplierName: string;
  supplyPrice: string;
};
type Allocation = { item: string; dest: string; qty: string; fee: string };
const addressHeaders: [keyof Address, string][] = [
  ["name", "수령인"],
  ["phone", "연락처"],
  ["zip", "우편번호"],
  ["address", "기본주소"],
  ["detail", "상세주소"],
  ["memo", "배송 요청사항"],
];
const won = (n: number) => n.toLocaleString("ko-KR") + "원";

export function BulkExport({
  order,
  canConfirm,
  canAllocate,
  onConfirm,
}: {
  order: any;
  canConfirm: boolean;
  canAllocate: boolean;
  onConfirm: (d: any) => void;
}) {
  const [editing, setEditing] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [email, setEmail] = useState(order.overview.email || "");
  const [products, setProducts] = useState<Product[]>(() =>
    order.order_item.map((i: any) => ({
      item: i.item_key,
      code: i.snapshot.상품코드,
      option: i.snapshot.옵션조합코드 === "BASE" ? "" : i.snapshot.옵션조합코드,
      supplierName: i.supplier_name || i.snapshot.업체명 || "",
      supplyPrice: i.snapshot.공급단가 || "",
    })),
  );
  const [addresses, setAddresses] = useState<Record<string, Address>>(() =>
    Object.fromEntries(
      order.destination.map((d: any) => [d.dest_key, d.details]),
    ),
  );
  const [rows, setRows] = useState<Allocation[]>(() =>
    order.allocation.map((a: any) => ({
      item: a.item_key,
      dest: a.dest_key,
      qty: String(a.qty),
      fee: String(
        order.allocation.length === 1 ? order.quote_shipping || 0 :
          (a.base_fee ?? a.estimate.base ?? 0) + (a.extra_fee ?? a.estimate.extra ?? 0),
      ),
    })),
  );
  const final = !!order.confirmation,
    writable = canConfirm && !final && !!order.payment;
  if (!order.payment && !final)
    return <p>결제관리에서 결제완료 처리 후 배송지를 확정할 수 있습니다.</p>;
  const items = new Map<string, any>(
    order.order_item.map((i: any) => [i.item_key, i]),
  );
  const quantities = new Map<string, number>();
  for (const r of rows)
    quantities.set(r.item, (quantities.get(r.item) || 0) + Number(r.qty));
  const unbalanced = order.order_item.filter(
    (i: any) => quantities.get(i.item_key) !== i.qty,
  );
  const totalFee = rows.reduce((n, r) => n + Number(r.fee), 0);
  const duplicate =
    new Set(rows.map((r) => JSON.stringify([r.item, r.dest]))).size !==
    rows.length;
  function change(i: number, patch: Partial<Allocation>) {
    setRows((current) =>
      current.map((r, n) => (n === i ? { ...r, ...patch } : r)),
    );
  }
  const allocations = () =>
    rows.map((r) => ({ 상품행키: r.item, 배송지키: r.dest, 수량: r.qty }));
  const assignedAddresses = () =>
    Object.fromEntries(rows.map((r) => [r.dest, addresses[r.dest]]));
  async function saveDraft() {
    setBusy(true);
    setError("");
    try {
      onConfirm(
        await api("orders/" + order.id + "/edit", {
          version: order.edit_version,
          matches: allocations(),
          destinations: assignedAddresses(),
        }),
      );
      setEditing(false);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <h2>{final ? "확정 배송지" : "배송지 확인"}</h2>
      {order.payment && (
        <p>
          {order.payment.payment_method} · 결제완료 금액{" "}
          {won(order.payment.paid_amount)}
        </p>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            !writable ||
            busy ||
            !window.confirm(
              "표의 배송지와 배정 수량을 확정하고 대량주문 양식을 생성할까요?",
            )
          )
            return;
          setBusy(true);
          setError("");
          try {
            onConfirm(
              await api("orders/" + order.id + "/confirm", {
                version: order.edit_version,
                email,
                products: products.map((p) => ({
                  ...p,
                  supplyPrice:
                    p.supplyPrice === "" ? null : Number(p.supplyPrice),
                })),
                allocations: allocations(),
                destinations: assignedAddresses(),
                freight: rows.map((r) => ({
                  item: r.item,
                  destination: r.dest,
                  amount: Number(r.fee),
                })),
              }),
            );
            setEditing(false);
          } catch (err) {
            setError(message(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        {canAllocate && !final && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setEditing(!editing)}
          >
            {editing ? "표 검토" : "배송정보·배정 수정"}
          </button>
        )}
        <div className="scroll dispatch-grid">
          <table>
            <thead>
              <tr>
                {[
                  "상품명",
                  "옵션",
                  "주문수량",
                  "배정수량",
                  "배송지",
                  ...addressHeaders.map(([, v]) => v),
                  ...(writable ? ["배송비 (원)"] : []),
                  ...(editing ? ["행 관리"] : []),
                ].map((k) => (
                  <th key={k}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const item = items.get(r.item),
                  destination = addresses[r.dest],
                  n = i + 1;
                return (
                  <tr key={i}>
                    <td>
                      {editing ? (
                        <select
                          aria-label={n + "행 상품"}
                          value={r.item}
                          onChange={(e) => change(i, { item: e.target.value })}
                        >
                          {order.order_item.map((v: any) => (
                            <option key={v.item_key} value={v.item_key}>
                              {v.snapshot.상품명} ·{" "}
                              {v.snapshot["옵션명/값"] || "기본상품"}
                            </option>
                          ))}
                        </select>
                      ) : (
                        item.snapshot.상품명
                      )}
                    </td>
                    <td>{item.snapshot["옵션명/값"] || "기본상품"}</td>
                    <td>{item.qty}</td>
                    <td>
                      {editing ? (
                        <input
                          aria-label={n + "행 배정수량"}
                          type="number"
                          required
                          min="1"
                          max={item.qty}
                          value={r.qty}
                          onChange={(e) => change(i, { qty: e.target.value })}
                        />
                      ) : (
                        r.qty
                      )}
                    </td>
                    <td>
                      {editing ? (
                        <select
                          aria-label={n + "행 배송지"}
                          value={r.dest}
                          onChange={(e) => change(i, { dest: e.target.value })}
                        >
                          {Object.entries(addresses).map(([k, v]) => (
                            <option key={k} value={k}>
                              {k} · {v.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        r.dest
                      )}
                    </td>
                    {addressHeaders.map(([key, label]) => (
                      <td key={key}>
                        {editing ? (
                          <input
                            aria-label={n + "행 " + label}
                            value={destination[key] || ""}
                            maxLength={
                              key === "zip"
                                ? 5
                                : key === "phone"
                                  ? 25
                                  : key === "name"
                                    ? 100
                                    : 250
                            }
                            required={[
                              "name",
                              "phone",
                              "zip",
                              "address",
                            ].includes(key)}
                            onChange={(e) =>
                              setAddresses({
                                ...addresses,
                                [r.dest]: {
                                  ...destination,
                                  [key]: e.target.value,
                                },
                              })
                            }
                          />
                        ) : (
                          destination[key] || "—"
                        )}
                      </td>
                    ))}
                    {writable && (
                      <td>
                        <input
                          type="number"
                          required
                          min="0"
                          max="100000000"
                          aria-label={n + "행 배송비"}
                          value={r.fee}
                          onChange={(e) => change(i, { fee: e.target.value })}
                        />
                      </td>
                    )}
                    {editing && (
                      <td>
                        <button
                          type="button"
                          onClick={() =>
                            setRows(rows.filter((_, j) => i !== j))
                          }
                        >
                          삭제
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {editing && (
          <button
            type="button"
            disabled={busy || duplicate}
            onClick={saveDraft}
          >
            배송정보·배정 저장
          </button>
        )}
        {editing && (
          <button
            type="button"
            onClick={() =>
              setRows([
                ...rows,
                {
                  item: order.order_item[0].item_key,
                  dest: order.destination[0].dest_key,
                  qty: "1",
                  fee: "0",
                },
              ])
            }
          >
            배정 행 추가
          </button>
        )}
        {writable && (
          <>
            <details>
              <summary>업로드 양식의 상품코드·공급단가 확인</summary>
              {products.map((p, i) => (
                <fieldset key={p.item}>
                  <legend>
                    {items.get(p.item).snapshot.상품명} ·{" "}
                    {items.get(p.item).snapshot["옵션명/값"] || "기본상품"}
                  </legend>
                  {(
                    ["code", "option", "supplierName", "supplyPrice"] as const
                  ).map((k, j) => (
                    <label key={k}>
                      {
                        [
                          "하위 상품코드",
                          "하위상품 옵션코드",
                          "공급업체명",
                          "공급단가",
                        ][j]
                      }
                      <input
                        type={k === "supplyPrice" ? "number" : "text"}
                        min="0"
                        max="100000000"
                        value={p[k]}
                        onChange={(e) =>
                          setProducts(
                            products.map((v, n) =>
                              n === i ? { ...v, [k]: e.target.value } : v,
                            ),
                          )
                        }
                      />
                    </label>
                  ))}
                </fieldset>
              ))}
            </details>
            <label>
              주문자 이메일
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <p>
              견적 배송비 {won(order.quote_shipping)} · 배정 배송비{" "}
              {won(totalFee)}
            </p>
            {unbalanced.map((v: any) => (
              <p key={v.item_key}>
                {v.snapshot.상품명} · 주문 {v.qty}개 / 배정{" "}
                {quantities.get(v.item_key) || 0}개
              </p>
            ))}
            {duplicate && <p>같은 상품과 배송지의 중복 행을 합쳐 주세요.</p>}
            <button
              className="primary"
              disabled={
                busy ||
                !!unbalanced.length ||
                duplicate ||
                totalFee !== Number(order.quote_shipping)
              }
            >
              배송지 확정 및 대량주문 양식 생성
            </button>
          </>
        )}
      </form>
      {error && <p role="alert">{error}</p>}
      {final && (
        <>
          <p>
            확정자 {order.confirmation.confirmed_by} · 배송비 포함{" "}
            {won(order.confirmation.gross_total)} · 모의 처리
          </p>
          <a
            className="quote-open"
            href={"/api/orders/" + order.id + "/bulk.xlsx"}
          >
            대량주문 엑셀 내려받기
          </a>
        </>
      )}
    </section>
  );
}
