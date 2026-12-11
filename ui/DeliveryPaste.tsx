import { useEffect, useMemo, useRef, useState } from "react";
import "./delivery-paste.css";

export const fields = {
  name: "수령인",
  phone: "수령인 연락처",
  zip: "우편번호",
  address: "기본주소",
  detail: "상세주소",
  memo: "배송 요청사항",
};
export type DeliveryField = keyof typeof fields;
export type Address = Record<DeliveryField, string>;
const keys = Object.keys(fields) as DeliveryField[];
type Column = DeliveryField | "";
const aliases: Record<DeliveryField, string[]> = {
  name: [
    "이름",
    "성명",
    "수령인",
    "수령인명",
    "수취인",
    "수취인명",
    "수령자",
    "받는분",
    "받는사람",
  ],
  phone: [
    "연락처",
    "전화번호",
    "휴대폰번호",
    "휴대전화",
    "수령인연락처",
    "수령자연락처",
    "수취인연락처",
    "수령인전화번호",
  ],
  zip: ["우편번호", "배송지우편번호"],
  address: ["주소", "주소지", "기본주소", "배송지", "배송지주소", "도로명주소"],
  detail: ["상세주소", "나머지주소", "주소상세"],
  memo: [
    "배송요청사항",
    "배송요청",
    "배송메모",
    "요청사항",
    "배송메시지",
    "배송메세지",
    "비고",
  ],
};
function headerKey(value: string): Column {
  const name = value.replace(/[\s*()]/g, "");
  return keys.find((k) => aliases[k].includes(name)) ?? "";
}

// Excel escapes quotes by doubling them and encloses multiline cells in quotes.
function readClipboard(text: string): string[][] {
  if (text.length > 1_000_000)
    throw new Error("복사 범위가 너무 큽니다. 배송지 열만 선택해 주세요.");
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false;
  const source = text.replace(/\r\n?/g, "\n");
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '"' && quoted) {
      if (source[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"' && cell === "" && !quoted) {
      quoted = true;
    } else if (!quoted && (ch === "\t" || ch === "\n")) {
      row.push(cell);
      cell = "";
      if (row.length > 64)
        throw new Error("한 번에 64열까지 읽을 수 있습니다.");
      if (ch === "\n") {
        rows.push(row);
        row = [];
        if (rows.length > 501)
          throw new Error("배송지는 한 번에 500행까지 입력할 수 있습니다.");
      }
    } else cell += ch;
  }
  if (quoted)
    throw new Error(
      "닫히지 않은 따옴표가 있습니다. 엑셀 셀 범위를 다시 복사하세요.",
    );
  row.push(cell);
  if (row.length > 64) throw new Error("한 번에 64열까지 읽을 수 있습니다.");
  rows.push(row);
  while (rows.length && rows[rows.length - 1].every((v) => !v.trim()))
    rows.pop();
  return rows;
}

type Target = { delivery: Address; product: string };
export type PasteStart = { index: number; field: DeliveryField; text: string };
export function DeliveryPaste({
  start,
  targets,
  onApply,
  onClose,
}: {
  start: PasteStart;
  targets: Target[];
  onApply: (
    index: number,
    patches: Partial<Address>[],
    copyProduct: boolean,
  ) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState(start.text),
    [index, setIndex] = useState(start.index);
  const [header, setHeader] = useState<boolean | null>(null),
    [columns, setColumns] = useState<Record<number, Column>>({});
  const [copyProduct, setCopyProduct] = useState(false);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const parsed = useMemo(() => {
    try {
      return { rows: readClipboard(text), error: "" };
    } catch (e) {
      return { rows: [], error: (e as Error).message };
    }
  }, [text]);
  const first = parsed.rows[0] ?? [],
    detected = first.map(headerKey);
  const hasHeader =
    header ??
    ((parsed.rows.length > 1 &&
      detected.some(Boolean) &&
      first.filter((v) => v.trim()).every((v) => !!headerKey(v))) ||
      (parsed.rows.length > 1 && detected.filter(Boolean).length >= 2));
  const data = hasHeader ? parsed.rows.slice(1) : parsed.rows;
  const width = Math.max(0, ...parsed.rows.map((r) => r.length));
  const mapping = Array.from(
    { length: width },
    (_, i) =>
      columns[i] ??
      (hasHeader
        ? detected[i] || ""
        : keys[keys.indexOf(start.field) + i] || ""),
  );
  const chosen = mapping.filter(Boolean);
  const patches = data.map((r) => {
    const patch: Partial<Address> = {};
    r.forEach((value, i) => {
      const key = mapping[i];
      if (key && value.trim())
        patch[key] = value.replace(/[\t\n]+/g, " ").trim();
    });
    return patch;
  });
  // Keep interior empty rows aligned with the grid, but don't append unused trailing rows.
  while (patches.length && !Object.keys(patches[patches.length - 1]).length)
    patches.pop();
  const added = Math.max(0, index + patches.length - targets.length);
  const overwrites = patches.reduce(
    (count, p, i) =>
      count +
      keys.filter(
        (k) =>
          p[k] &&
          targets[index + i]?.delivery[k] &&
          targets[index + i].delivery[k] !== p[k],
      ).length,
    0,
  );
  const error =
    parsed.error ||
    (chosen.length !== new Set(chosen).size
      ? "같은 배송 항목이 두 번 연결되었습니다. 열을 다시 선택하세요."
      : "") ||
    (patches.length && index + patches.length > 500
      ? "주문은 최대 500행까지 입력할 수 있습니다."
      : "");
  const canCopy = added > 0 && !!targets[index]?.product;
  const warnings = patches.flatMap((p, i) => {
    const bad: string[] = [];
    if (p.zip && !/^\d{5}$/.test(p.zip)) bad.push("우편번호 5자리");
    if (
      p.phone &&
      (!/^[0-9 +()-]{8,25}$/.test(p.phone) ||
        p.phone.replace(/\D/g, "").length < 8)
    )
      bad.push("연락처");
    return bad.length ? [`${index + i + 1}행 ${bad.join("·")}`] : [];
  });
  return (
    <dialog
      ref={dialog}
      className="delivery-dialog"
      aria-labelledby="delivery-title"
      onCancel={onClose}
    >
      <h2 id="delivery-title">배송지 엑셀 붙여넣기</h2>
      <p>
        엑셀에서 배송지 범위를 복사해 붙여넣으세요. 빈 셀은 기존 값을
        유지합니다.
      </p>
      <textarea
        autoFocus={!start.text}
        aria-label="엑셀 배송지 범위"
        placeholder="수령인　연락처　우편번호　기본주소　상세주소　배송 요청사항"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setColumns({});
          setHeader(null);
        }}
      />
      <div className="paste-options">
        <label>
          시작 행
          <select
            value={index}
            onChange={(e) => setIndex(Number(e.target.value))}
          >
            {targets.map((r, i) => (
              <option key={i} value={i}>
                {i + 1}행 · {r.product || "상품 미선택"}
              </option>
            ))}
            <option value={targets.length}>
              {targets.length + 1}행 · 새 행
            </option>
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={hasHeader}
            onChange={(e) => {
              setHeader(e.target.checked);
              setColumns({});
            }}
          />
          첫 줄은 열 제목
        </label>
      </div>
      {width > 0 && (
        <div className="delivery-preview">
          <table>
            <thead>
              <tr>
                <th>주문 행</th>
                {mapping.map((k, i) => (
                  <th key={i}>
                    {hasHeader && <small>{first[i]}</small>}
                    <select
                      aria-label={`엑셀 ${i + 1}열 연결`}
                      value={k}
                      onChange={(e) =>
                        setColumns({
                          ...columns,
                          [i]: e.target.value as Column,
                        })
                      }
                    >
                      <option value="">건너뛰기</option>
                      {keys.map((f) => (
                        <option value={f} key={f}>
                          {fields[f]}
                        </option>
                      ))}
                    </select>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((r, i) => (
                <tr key={i}>
                  <th>{index + i + 1}</th>
                  {mapping.map((k, j) => (
                    <td
                      key={j}
                      className={
                        k &&
                        r[j]?.trim() &&
                        targets[index + i]?.delivery[k] &&
                        targets[index + i].delivery[k] !== patches[i]?.[k]
                          ? "replaced"
                          : undefined
                      }
                    >
                      {r[j] || "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {added > 0 && (
        <p>
          새 행 {added}개가 추가됩니다.{" "}
          {canCopy ? (
            <label className="paste-check">
              <input
                type="checkbox"
                checked={copyProduct}
                onChange={(e) => setCopyProduct(e.target.checked)}
              />
              추가 행에 시작 행의 상품·옵션·수량 복사
            </label>
          ) : (
            "새 행의 상품과 수량을 확인하세요."
          )}
        </p>
      )}
      {overwrites > 0 && (
        <p role="status">표시된 기존 배송정보 {overwrites}칸을 바꿉니다.</p>
      )}
      {warnings.length > 0 && (
        <p role="status">적용 후 확인할 항목 · {warnings.join(", ")}</p>
      )}
      {error && <p role="alert">{error}</p>}
      <footer>
        <button onClick={onClose}>취소</button>
        <button
          className="primary"
          disabled={!patches.length || !!error}
          onClick={() => onApply(index, patches, canCopy && copyProduct)}
        >
          배송지 {patches.length}행 적용
        </button>
      </footer>
    </dialog>
  );
}
