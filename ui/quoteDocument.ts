import type { Supplier } from "./QuoteTemplate";

type Line = {
  code: string;
  name: string;
  quantity: number;
  unit: number;
  supply: number;
  tax: number;
  gross: number;
  subItem: boolean;
};
export type Sheet = {
  recipient: string;
  supplier: Supplier;
  issued: string;
  validUntil: string;
  lines: Line[];
  total: number;
  shipping: number;
  baseShipping: number;
  confirmed: boolean;
  paid: boolean;
  saved: boolean;
  version: number;
  rate: number | null;
  customRate: number | null;
  fixedDiscount: number | null;
  saleItems: {qty: number; unit: number}[];
  requiresRate: boolean;
  saleTotal: number;
  merchandiseByRate: Record<string, number>;
  mode: string;
};

export type QuoteCell = {
  text: string;
  heading?: boolean;
  span?: number;
  amount?: boolean;
  emphasis?: string;
  watermark?: string;
};

export const quoteWidths = {
  recipient: [28, 72], issuer: [23, 30, 18, 29], items: [17, 29, 5.5, 11, 11, 9, 17.5],
};
const won = (n: number) => n.toLocaleString("ko-KR");
const label = (text: string, span = 1): QuoteCell => ({text, span, heading: true});
const value = (text: string, span = 1): QuoteCell => ({text, span});

// The print view and the downloadable PDF use the same cells and server-calculated totals.
export function quoteDocument(s: Sheet) {
  const supplier = s.supplier;
  const rate = s.customRate ?? s.rate;
  const recipient = [
    [label("견적일"), value(s.issued)], [label("수신"), value(s.recipient)],
    [label("견적금액"), value(won(s.total))], [label("유효기간"), value(s.validUntil)],
  ];
  const issuer = [
    [label("사업자등록번호"), value(supplier.registration || "—", 3)],
    [label("상호"), value(supplier.company), label("대표자"), {text: supplier.representative || "—", watermark: "(직인생략)"}],
    [label("사업장소재지"), value(supplier.address || "—", 3)],
    [label("TEL"), value(supplier.telephone || "—", 3)], [label("E-mail"), value(supplier.email || "—", 3)],
  ];
  const headings = ["품번", "상품명", "수량", "단가", "공급가액", "세액", "합계"].map(text => label(text));
  const items: QuoteCell[][] = s.lines.map(r => [
    value(r.code), value(r.subItem ? "└ " + r.name : r.name),
    value(String(r.quantity)),
    ...[r.unit, r.supply, r.tax, r.gross].map(n => ({text: won(n), amount: true})),
  ]);
  while (items.length < 5) items.push(headings.map(() => value("\u00a0")));
  const kind = s.fixedDiscount != null ? " (정액)" : rate != null ? " ("+rate+"%)" : "";
  const footer: QuoteCell[][] = [
    [label("상품 할인금액"+kind, 2), {text: won(s.saleTotal - s.total + s.shipping)+"원", span: 5, amount: true}],
    [label("견적 금액", 2), {text: " (VAT포함)", emphasis: won(s.total)+"원", span: 5, amount: true, heading: true}],
  ];
  if ((s.saved || s.confirmed) && (s.fixedDiscount != null || rate != null)) {
    footer.push([value("* 대량주문 할인 "+(s.fixedDiscount != null ? won(s.fixedDiscount)+"원" : rate+"%")+" 적용", 7)]);
  }
  footer.push([value("* 결제방법 : 카드결제 / 계좌이체", 7)],
    [value("* 송금 계좌번호 : "+(supplier.bankAccount || "—"), 7)],
    [value("※ 본 견적서는 관리상 직인을 생략하였으며, 날인본이 필요한 경우 별도 요청 시 날인 후 재발급해 드립니다.", 7)],
    [value("* "+s.mode+" · 테스트용 견적서", 7)]);
  return {recipient, issuer, headings, items, footer};
}
