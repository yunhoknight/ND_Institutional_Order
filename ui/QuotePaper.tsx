import { quoteDocument, quoteWidths, type QuoteCell, type Sheet } from "./quoteDocument";

function rows(data: QuoteCell[][]) {
  return data.map((row, i) => <tr key={i}>{row.map((c, j) => {
    const Cell = c.heading ? "th" : "td";
    return <Cell key={j} colSpan={c.span} className={c.amount ? "amount" : undefined}>
      {c.emphasis && <b>{c.emphasis}</b>}{c.text}
      {c.watermark && <span style={{color:"#888", fontSize:"0.85em", whiteSpace:"nowrap"}}> {c.watermark}</span>}
    </Cell>;
  })}</tr>);
}
function columns(widths: number[]) {
  return <colgroup>{widths.map((w,i) => <col key={i} style={{width:w+"%"}} />)}</colgroup>;
}
export function QuotePaper({sheet}: {sheet: Sheet}) {
  const doc = quoteDocument(sheet);
  return <div className="quote-paper">
    <h2>견 적 서</h2>
    <div className="issuer-title">공 급 자</div>
    <div className="quote-head">
      <table className="recipient">{columns(quoteWidths.recipient)}<tbody>{rows(doc.recipient)}</tbody></table>
      <table className="issuer">{columns(quoteWidths.issuer)}<tbody>{rows(doc.issuer)}</tbody></table>
    </div>
    <p className="quote-intro">※ 아래와 같이 견적합니다.</p>
    <table className="quote-items">{columns(quoteWidths.items)}
      <thead>{rows([doc.headings])}</thead><tbody>{rows(doc.items)}</tbody>
      <tbody className="quote-foot">{rows(doc.footer)}</tbody>
    </table>
  </div>;
}
