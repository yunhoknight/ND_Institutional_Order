import { useEffect, useState } from "react";
import { api, message } from "./api";

type Statistics = {
  count: number;
  saleTotal: number;
  waiting: number;
  confirmed: number;
  estimatedSavings: number;
};

export function OrderStatistics() {
  const [stats, setStats] = useState<Statistics>();
  const [error, setError] = useState("");
  useEffect(() => {
    api("orders/statistics").then(setStats).catch(e => setError(message(e)));
  }, []);
  const metrics = stats && [
    { label: "전체 주문", value: stats.count, unit: "건" },
    { label: "총 주문금액", value: stats.saleTotal, unit: "원", note: "전체 주문 · 할인 전 상품금액" },
    { label: "예상 할인합계", value: stats.estimatedSavings, unit: "원", note: "접수 시 판매금액 − 할인 후 상품금액" },
    { label: "담당자 확인대기", value: stats.waiting, unit: "건" },
    { label: "최종 확정", value: stats.confirmed, unit: "건" },
  ];
  return <div className="home-statistics">
    <h2>주문 관리 통계</h2>
    {error ? <p role="alert">{error}</p> : !metrics ? <p role="status">통계를 불러오는 중입니다.</p> :
      <dl className="order-metrics">{metrics.map(({label, value, unit, note}) =>
        <div key={label} className={label === "총 주문금액" ? "metric-total" : undefined}>
          <dt>{label}</dt>
          <dd>{value.toLocaleString("ko-KR")}<small>{unit}</small></dd>
          {note && <small className="metric-basis">{note}</small>}
        </div>
      )}</dl>}
  </div>;
}
