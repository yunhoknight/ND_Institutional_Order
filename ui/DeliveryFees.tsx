import { useState } from "react";
import { api, message } from "./api";
import { ShippingConditionsDialog } from "./ProductShipping";

type Fee = "base" | "extra";
type Allocation = {
  item_key: string; dest_key: string; qty: number;
  base_fee: number | null; extra_fee: number | null;
  estimate: Record<Fee, number | null> & {area: string; blocked: boolean};
};
type Product = {name: string; label: string; shipping: Record<string,string>};
const regions: Record<string,string> = {REGULAR:"일반지역", JEJU:"제주", REMOTE:"도서산간"};
const won = (n: number) => n.toLocaleString("ko-KR") + "원";
const feeNames = {base:"배송비", extra:"추가배송비"};

export function DeliveryFees({order, manager, onSaved}: {
  order: any; manager: boolean; onSaved: (order: any) => void;
}) {
  const rows: Allocation[] = order.allocation;
  const [draft, setDraft] = useState(() => rows.map(a => ({
    base: a.base_fee?.toString() ?? "", extra: a.extra_fee?.toString() ?? "",
  })));
  const [product, setProduct] = useState<Product>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const editable = manager && !order.quote_issued && !order.payment && !order.confirmation;
  const edits = rows.map((a,i) => ({
    item:a.item_key, destination:a.dest_key,
    base:draft[i].base === "" ? null : Number(draft[i].base),
    extra:draft[i].extra === "" ? null : Number(draft[i].extra),
  }));
  const changed = edits.filter((f,i) => f.base !== rows[i].base_fee || f.extra !== rows[i].extra_fee);
  const sum = (key: Fee) => rows.reduce((n,a,i) => n + (edits[i][key] ?? a.estimate[key] ?? 0), 0);
  const base = sum("base"), extra = sum("extra");
  const unresolved = rows.some((a,i) => (edits[i].base ?? a.estimate.base) == null ||
    (edits[i].extra ?? a.estimate.extra) == null);

  function cell(i:number, key:Fee) {
    const estimate = rows[i].estimate[key];
    const value = draft[i][key];
    const label = (i+1) + "행 " + feeNames[key];
    return <td className="fee-number">
      {editable ? <input type="number" aria-label={label} min="0" max="100000000" step="1"
        disabled={busy} placeholder={estimate == null ? "확인 필요" : won(estimate)}
        value={value} onChange={e => setDraft(draft.map((r,n) => n === i ? {...r,[key]:e.target.value} : r))}/>
        : <strong>{value !== "" ? won(Number(value)) : estimate == null ? "확인 필요" : won(estimate)}</strong>}
      {value !== "" && <small>수정 · 정책 {estimate == null ? "미확인" : won(estimate)}</small>}
      {key === "base" && <button type="button" className="shipping-conditions-link" aria-haspopup="dialog"
        onClick={() => {
          const {snapshot, shipping} = order.order_item.find((x:any) => x.item_key === rows[i].item_key);
          setProduct({name:snapshot.상품명, label:snapshot["옵션명/값"], shipping});
        }}>배송 조건</button>}
      {key === "extra" && <small className={rows[i].estimate.blocked ? "fee-warning" : ""}>
        {regions[rows[i].estimate.area] ?? "지역 미확인"}{rows[i].estimate.blocked && " · 배송 불가"}
      </small>}
    </td>;
  }
  return <section className="delivery-fees">
    <h2>현재 배송 배정</h2>
    <form onSubmit={async e => {
      e.preventDefault();
      if (!editable || busy || !changed.length) return;
      setBusy(true);
      try {
        onSaved(await api("orders/"+order.id+"/edit", {version:order.edit_version, fees:changed}));
      } catch (err) { setError(message(err)); }
      finally { setBusy(false); }
    }}>
      <div className="fee-summary">
        <span>배송비 {won(base)}</span><span>추가배송비 {won(extra)}</span>
        <strong>합계 {won(base+extra)}</strong>
        {changed.length > 0 && <small role="status">저장 전 변경 {changed.length}건</small>}
        {editable && <button disabled={busy || !changed.length}>배송비 저장</button>}
      </div>
      {editable && <p>금액은 원 단위입니다. 입력값을 지우고 저장하면 상품의 배송조건을 다시 적용합니다.</p>}
      {manager && !editable && <p>배송비는 견적 확정 전 단계에서 수정할 수 있습니다.</p>}
      {rows.some(a => a.estimate.blocked) && <p className="fee-warning">상품 배송조건상 배송할 수 없는 지역이 있습니다. 해당 배송지를 확인해 주세요.</p>}
      {unresolved && <p className="fee-warning">확인되지 않은 배송비는 합계에서 제외됩니다. 견적 확정 전에 금액을 확인해 주세요.</p>}
      {order.quote_issued && order.quote_shipping !== base+extra &&
        <p className="fee-warning">확정 견적의 배송비 합계는 {won(order.quote_shipping)}입니다. 현재 배정과 차이가 있습니다.</p>}
      {error && <p role="alert">{error}</p>}
      <div className="scroll order-list"><table><thead><tr>
        {["상품명","옵션","배정수량","배송비 (원)","추가배송비 (원)","수령인","연락처","우편번호","배송지"].map(k=><th key={k}>{k}</th>)}
      </tr></thead><tbody>{rows.map((a,i) => {
        const item = order.order_item.find((x:any) => x.item_key === a.item_key).snapshot;
        const dest = order.destination.find((x:any) => x.dest_key === a.dest_key).details;
        return <tr key={i}><td>{item.상품명}</td><td>{item["옵션명/값"] || "기본상품"}</td><td>{a.qty}</td>
          {cell(i,"base")}{cell(i,"extra")}<td>{dest.name}</td><td>{dest.phone}</td><td>{dest.zip}</td>
          <td className="fee-address">{dest.address} {dest.detail}</td></tr>;
      })}</tbody></table></div>
    </form>
    {product && <ShippingConditionsDialog product={product} onClose={() => setProduct(undefined)}/>}
  </section>;
}
