import { useEffect, useRef } from "react";

type Policy = Record<string, string>;

function amount(value: string | undefined) {
  if (value === undefined || !/^\d+$/.test(value)) return "금액 미등록";
  return Number(value).toLocaleString("ko-KR") + "원";
}

function region(allowed: string | undefined, fee: string | undefined) {
  if (allowed === "N") return "배송 불가";
  if (allowed === "Y") return amount(fee);
  return fee === undefined ? "배송 여부 미확인" : amount(fee) + " · 배송 여부 미확인";
}

export function deliveryFee(policy: Policy = {}, sale: number, qty: number): string {
  if (!Number.isSafeInteger(qty) || qty < 1) return "수량 확인";
  const threshold = Number(policy.무료배송기준금액);
  if (policy.무료배송여부 === "Y" || policy.배송비유형 === "FREE" ||
      (threshold > 0 && sale * qty >= threshold)) return "0원";
  if (!/^\d+$/.test(policy.기본배송비 ?? "")) return "금액 확인 필요";
  const unit = Number(policy.배송비부과기준수량 || "0");
  let charges = 1;
  if (policy.배송비부과기준 === "SINGLE") {
    if (!Number.isSafeInteger(unit) || unit < 0) return "부과 단위 확인";
    if (unit > 0) charges = Math.ceil(qty / unit);
  }
  return amount(String(Number(policy.기본배송비) * charges));
}

export function DestinationShipping({policy = {}, area, hasAddress}: {
  policy?: Policy; area?: string; hasAddress: boolean;
}) {
  if (!hasAddress) return <>배송지 입력</>;
  if (area === "REGULAR") return <>0원<small>일반지역</small></>;
  if (area === "JEJU") return <>{region(policy.제주배송여부, policy.제주지역배송비)}<small>제주</small></>;
  if (area === "REMOTE") return <>{region(policy.도서산간배송여부, policy.도서산간지역배송비)}<small>도서산간</small></>;
  return <>{area ? "확인 필요" : "배송지 확인 중"}</>;
}

export function ShippingConditionsDialog({product, onClose}: {
  product: {name: string; label: string; shipping?: Policy};
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const policy = product.shipping ?? {};
  const free = policy.배송비유형 === "FREE" || policy.무료배송여부 === "Y";
  const criterion = policy.배송비부과기준;
  const entries: [string, string | false | undefined][] = [
    ["기본배송비", free ? "무료" : amount(policy.기본배송비)],
    ["무료배송 기준", Number(policy.무료배송기준금액) > 0 && amount(policy.무료배송기준금액) + " 이상"],
    ["부과 기준", criterion === "BUNDLE" ? "묶음배송" : criterion === "SINGLE" ? "개별배송" : criterion],
    ["기준 수량", policy.배송비부과기준수량 !== "0" && policy.배송비부과기준수량],
    ["제주 추가배송비", region(policy.제주배송여부, policy.제주지역배송비)],
    ["도서산간 추가배송비", region(policy.도서산간배송여부, policy.도서산간지역배송비)],
    ["배송정책 상태", policy.배송비정책조회상태 !== "조회됨" && policy.배송비정책조회상태],
    ["배송 안내", policy.배송안내문구],
  ];
  return <dialog ref={dialog} className="shipping-dialog" aria-labelledby="shipping-title"
    onClose={e => { if (!e.currentTarget.open) onClose(); }}>
    <h2 id="shipping-title">배송 조건</h2>
    <p className="shipping-product-name">{product.name}{product.label && " · " + product.label}</p>
    {Object.keys(policy).length > 0 ? <>
      <dl>{entries.map(([label, value]) => value && <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <p>배송비는 해당 행의 판매합계와 수량을 기준으로 계산합니다. 지역 추가배송비는 배송 1회 기준입니다.</p>
    </> : <p>게시된 배송 조건이 없습니다. 담당자에게 배송비를 확인해 주세요.</p>}
    <footer><button type="button" onClick={() => dialog.current?.close()}>닫기</button></footer>
  </dialog>;
}
