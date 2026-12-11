import { useEffect, useRef, useState } from "react";
import { api, message } from "./api";

type Entry = { row: number; data: Record<string, string | null> };
type Result = { source: { file_name: string; row_count: number }[]; rows: Entry[]; more: boolean };
const columns = ["하위상품코드", "상품명", "옵션명", "하위상품판매가", "옵션판매가", "공급업체명"];

export function ProductReference() {
  const [result, setResult] = useState<Result>();
  const [input, setInput] = useState(""), [term, setTerm] = useState("");
  const [error, setError] = useState("");
  const request = useRef(0);
  async function load(q: string, after = 0) {
    const id = ++request.current;
    try {
      const data: Result = await api("admin/product-reference?" + new URLSearchParams({ q, after: String(after) }));
      if (id !== request.current) return;
      setTerm(q);
      setError("");
      setResult(prev => after && prev ? { ...data, rows: [...prev.rows, ...data.rows] } : data);
    } catch (e) {
      if (id === request.current) setError(message(e));
    }
  }
  useEffect(() => { void load(""); return () => { request.current++; }; }, []);
  if (!result?.source.length && !error) return null;
  return <section>
    <h2>상품 원본 조회</h2>
    {result?.source[0] && <p>{result.source[0].file_name} · 상품·옵션 {result.source[0].row_count.toLocaleString("ko-KR")}행</p>}
    <form onSubmit={e => { e.preventDefault(); void load(input); }}>
      <label>상품명·원상품/하위상품 번호 또는 코드 <input value={input} onChange={e => setInput(e.target.value)} /></label>
      <button>검색</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {result && (result.rows.length ? <div className="scroll"><table>
      <thead><tr>{columns.map(k => <th key={k}>{k}</th>)}<th>원본 상세</th></tr></thead>
      <tbody>{result.rows.map(({row, data}) => <tr key={row}>
        {columns.map(k => <td key={k}>{data[k] ?? "—"}</td>)}
        <td><details><summary>상세</summary><dl>{Object.entries(data).map(([key,value]) =>
          <div key={key}><dt>{key}</dt><dd>{value ?? "—"}</dd></div>)}</dl></details></td>
      </tr>)}</tbody>
    </table></div> : <p>검색 결과가 없습니다.</p>)}
    {result?.more && <button onClick={() => void load(term, result.rows[result.rows.length-1].row)}>더 보기</button>}
  </section>;
}
