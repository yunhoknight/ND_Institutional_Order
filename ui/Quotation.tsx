import { useEffect, useState } from "react";
import { api, message } from "./api";
import "./quotation.css";
import { QuotePaper } from "./QuotePaper";
import type { Sheet } from "./quoteDocument";

const won = (n: number) => n.toLocaleString("ko-KR");

export function Quotation({ id, manager }: { id: string; manager: boolean }) {
  const [sheet, setSheet] = useState<Sheet>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [issued, date] = useState(""),
    [valid, end] = useState(""),
    [shipping, fee] = useState("0");
  const [rate, setRate] = useState("receipt");
  const [customType, setCustomType] = useState("percent");
  const [customInput, setCustomInput] = useState("");
  const [notice, setNotice] = useState("");
  const selection = (s: Sheet) => s.customRate != null || s.fixedDiscount != null ? "other" : s.rate == null
    ? (!s.saved && !s.confirmed && s.requiresRate ? "10" : "receipt") : String(s.rate);
  function display(s: Sheet) {
    setSheet(s);
    date(s.issued);
    end(s.validUntil);
    fee(String(s.shipping));
    setRate(selection(s));
    setCustomType(s.fixedDiscount != null ? "fixed" : "percent");
    setCustomInput(String(s.customRate ?? s.fixedDiscount ?? ""));
    setError("");
  }
  useEffect(() => {
    api("orders/" + id + "/quote")
      .then(display)
      .catch((e) => setError(message(e)));
  }, [id]);
  const other = rate === "other";
  const custom = Number(customInput);
  const fixed = customType === "fixed";
  const validDiscount = !other || (customInput !== "" && custom > 0 && (fixed
    ? Number.isSafeInteger(custom) && custom <= (sheet?.saleTotal ?? 0)
    : custom <= 100 && /^\d+(\.\d{1,2})?$/.test(customInput)));
  const merchandise = !sheet || !validDiscount ? null : !other ? sheet.merchandiseByRate[rate]
    : fixed ? sheet.saleTotal - custom : sheet.saleItems.reduce((sum, item) =>
        sum + Math.floor((item.unit * (10000 - Math.round(custom * 100)) + 5000) / 10000) * item.qty, 0);
  const dirty =
    sheet &&
    (issued !== sheet.issued ||
      valid !== sheet.validUntil ||
      Number(shipping) !== sheet.shipping || rate !== selection(sheet) ||
      (other && custom !== (fixed ? sheet.fixedDiscount : sheet.customRate)));
  const editable = manager && !sheet?.confirmed && !sheet?.paid;
  return (
    <div className="quote-view">
      <div className="quote-tools">
        <a href={"/orders/" + id}>← 주문 상세</a>
        <h1>견적서 작성 · 출력</h1>
        {sheet && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                display(await api("orders/" + id + "/quote", {
                  version: sheet.version, rate: rate === "receipt" || other ? null : Number(rate),
                  customRate: other && !fixed ? custom : null, fixedDiscount: other && fixed ? custom : null,
                  issued, validUntil: valid, shipping: Number(shipping),
                }));
                setNotice("견적 금액을 저장했습니다.");
              } catch (err) {
                setError(message(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              견적일
              <input
                type="date"
                disabled={!editable || busy}
                required
                value={issued}
                onChange={(e) => date(e.target.value)}
              />
            </label>
            <label>
              유효기간
              <input
                type="date"
                disabled={!editable || busy}
                required
                min={issued}
                value={valid}
                onChange={(e) => end(e.target.value)}
              />
            </label>
            <label>
              추가배송비 (원)
              <input
                type="number"
                min="0"
                max="100000000"
                required
                disabled={!editable || busy}
                value={shipping}
                onChange={(e) => fee(e.target.value)}
              />
            </label>
            <label>확정 할인율
              <select disabled={!editable || busy} value={rate} onChange={e => setRate(e.target.value)}>
                {(!sheet.requiresRate || rate === "receipt" && sheet.confirmed) && <option value="receipt">접수단가 유지</option>}
                <option value="10">10% 할인</option><option value="15">15% 할인</option>
                <option value="other">기타</option>
              </select>
            </label>
            {other && <>
              <label>할인 방식
                <select value={customType} disabled={!editable || busy} onChange={e => { setCustomType(e.target.value); setCustomInput(""); }}>
                  <option value="percent">정률</option><option value="fixed">정액</option>
                </select>
              </label>
              <label>{fixed ? "주문 전체 할인금액 (원)" : "직접 입력 할인율 (%)"}
                <input type="number" required disabled={!editable || busy} value={customInput}
                  min={fixed ? 1 : 0.01} max={fixed ? sheet.saleTotal : 100} step={fixed ? 1 : 0.01}
                  onChange={e => setCustomInput(e.target.value)}/>
              </label>
            </>}
            {merchandise != null
              ? <p>할인금액 {won(sheet.saleTotal - merchandise)}원 · 배송비 포함 견적금액 {won(merchandise + Number(shipping))}원</p>
              : <p>{fixed ? `배송비를 제외한 상품 합계 내에서 1원 ~ ${won(sheet.saleTotal)}원을 입력하세요.` : "0 초과 100% 이하의 할인율을 소수 둘째 자리까지 입력하세요."}</p>}
            {editable && <button disabled={busy || !validDiscount || sheet.saved && !dirty}>견적 금액 확정</button>}
            <button
              type="button"
              className="primary"
              disabled={busy || !!dirty || !(sheet.confirmed || sheet.saved)}
              onClick={() => window.print()}
            >
              인쇄 / PDF 저장
            </button>
          </form>
        )}
        <p role="status">{error || (dirty ? "변경한 견적 금액을 확정하세요." : notice || (sheet && !sheet.saved && !sheet.confirmed ? "견적 금액을 확정하면 인쇄할 수 있습니다." : ""))}</p>
      </div>
      {sheet && <div className="quote-scroll"><QuotePaper sheet={sheet} /></div>}
    </div>
  );
}
