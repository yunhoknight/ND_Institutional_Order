import { useEffect, useState } from "react";
import { api, message } from "./api";

export type Supplier = {
  revision: number;
  company: string;
  registration: string;
  representative: string;
  address: string;
  telephone: string;
  email: string;
  bankAccount: string;
};

const fields = [
  ["company", "상호", 120],
  ["registration", "사업자등록번호", 12],
  ["representative", "대표자", 80],
  ["address", "사업장소재지", 250],
  ["telephone", "전화번호", 40],
  ["email", "이메일", 200],
  ["bankAccount", "송금계좌번호", 120],
] as const;

export function QuoteTemplate() {
  const [saved, setSaved] = useState<Supplier>();
  const [draft, setDraft] = useState<Supplier>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  function show(value: Supplier) {
    setSaved(value);
    setDraft(value);
  }
  async function reload() {
    setBusy(true);
    try {
      show(await api("settings/quote-template"));
      setNotice("");
    } catch (e) {
      setNotice(message(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void reload();
  }, []);
  const dirty = draft && saved && fields.some(([k]) => draft[k] !== saved[k]);
  return (
    <>
      <h1>양식관리</h1>
      <form className="template-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            show(await api("settings/quote-template", draft));
            setNotice("공급자 정보를 저장했습니다.");
          } catch (err) {
            setNotice(message(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2>견적서 공급자 정보</h2>
        <p>
          저장한 정보는 견적서에 표시되며 송금계좌번호는 하단 송금 안내에 들어갑니다. 빈 항목은
          ‘—’로 출력됩니다.
        </p>
        {draft && (
          <fieldset disabled={busy}>
            {fields.map(([k, label, max]) => (
              <label key={k}>
                {label}
                {k === "company" ? " (필수)" : ""}
                <input
                  value={draft[k]}
                  required={k === "company"}
                  maxLength={max}
                  type={
                    k === "email" ? "email" : k === "telephone" ? "tel" : "text"
                  }
                  placeholder={
                    k === "registration" ? "000-00-00000" : undefined
                  }
                  onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
                />
              </label>
            ))}
          </fieldset>
        )}
        <button className="primary" disabled={busy || !dirty}>
          저장
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (
              !dirty ||
              confirm("작성 중인 내용을 버리고 저장된 정보를 불러올까요?")
            )
              void reload();
          }}
        >
          저장된 정보 불러오기
        </button>
        <p role="status">{notice}</p>
      </form>
    </>
  );
}
