import { useEffect, useState } from "react";
import { api, message } from "./api";

const groups = {
  INTAKE: ["주문접수", "수기·엑셀 주문 등록, 견적 확정"],
  PURCHASE: ["발주업무", "상품 게시, 배송 배정, 발주 확정·엑셀 다운로드"],
  SETTLEMENT: ["정산업무", "결제수단·증빙 확인 및 결제완료 처리"],
  VERIFICATION: ["검증업무", "주문 수량 검산 및 업체 확인 기록"],
} as const;
type Group = keyof typeof groups;
type Account = {
  user: string;
  name: string;
  email: string | null;
  role: string;
  enabled: boolean;
  groups: Group[];
  revision: number;
};
const blank = (): Account => ({
  user: "",
  name: "",
  email: "",
  role: "staff",
  enabled: true,
  groups: [],
  revision: 0,
});

export function StaffAccounts() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [draft, setDraft] = useState<Account>();
  const [password, setPassword] = useState(""),
    [standard, setStandard] = useState(false);
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  async function reload() {
    try {
      setAccounts(await api("settings/staff"));
    } catch (e) {
      setNotice(message(e));
    }
  }
  useEffect(() => {
    void reload();
  }, []);
  function edit(a: Account) {
    setDraft({ ...a });
    setPassword("");
    setStandard(false);
    setNotice("");
  }
  const creating = draft?.revision === 0;
  const admin = draft?.role === "manager";
  const legacy = draft?.role === "operator" || draft?.role === "uploader";
  return (
    <>
      <div className="page-top">
        <h1>담당자 계정 관리</h1>
        <button
          className="primary"
          disabled={busy}
          onClick={() => edit(blank())}
        >
          담당자 추가
        </button>
      </div>
      {draft && (
        <form
          className="staff-editor"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              const saved: Account = await api(
                creating ? "settings/staff" : "settings/staff/" + draft.user,
                {
                  user: draft.user,
                  name: draft.name,
                  email: draft.email ?? "",
                  enabled: draft.enabled,
                  groups: draft.groups,
                  revision: draft.revision,
                  password,
                  applyGroups: standard,
                },
              );
              setDraft(undefined);
              setPassword("");
              setNotice(saved.name + " 계정을 저장했습니다.");
              await reload();
            } catch (err) {
              setNotice(message(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <h2>{creating ? "담당자 등록" : "담당자 수정"}</h2>
          <fieldset disabled={busy}>
            <div className="staff-fields">
              <label>
                아이디
                <input
                  required
                  disabled={!creating}
                  autoComplete="off"
                  maxLength={40}
                  value={draft.user}
                  onChange={(e) => setDraft({ ...draft, user: e.target.value })}
                />
              </label>
              <label>
                담당자 이름
                <input
                  required
                  maxLength={80}
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </label>
              <label>
                담당자 이메일 (선택)
                <input
                  type="email"
                  maxLength={254}
                  placeholder="name@example.com"
                  value={draft.email ?? ""}
                  onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                />
              </label>
              <label>
                {creating ? "초기 비밀번호" : "새 비밀번호"}
                <input
                  type="password"
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  required={creating}
                  value={password}
                  placeholder={creating ? "8자 이상" : "변경할 때만 입력"}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <label>
                계정 상태
                <select
                  value={draft.enabled ? "active" : "disabled"}
                  disabled={admin}
                  onChange={(e) =>
                    setDraft({ ...draft, enabled: e.target.value === "active" })
                  }
                >
                  <option value="active">사용</option>
                  <option value="disabled">사용 중지</option>
                </select>
              </label>
            </div>
            <h3>업무 권한</h3>
            {legacy && (
              <label className="staff-check">
                <input
                  type="checkbox"
                  checked={standard}
                  onChange={(e) => {
                    setStandard(e.target.checked);
                    setDraft({
                      ...draft,
                      groups: accounts.find((a) => a.user === draft.user)!
                        .groups,
                    });
                  }}
                />
                기존 시연 권한을 아래 표준 업무 권한으로 전환
              </label>
            )}
            <div className="staff-groups">
              {(Object.keys(groups) as Group[]).map((g) => (
                <label key={g} className="staff-check">
                  <input
                    type="checkbox"
                    disabled={admin || (legacy && !standard)}
                    checked={draft.groups.includes(g)}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        groups: e.target.checked
                          ? [...draft.groups, g]
                          : draft.groups.filter((x) => x !== g),
                      })
                    }
                  />
                  <span>
                    <strong>{groups[g][0]}</strong>
                    <small>{groups[g][1]}</small>
                  </span>
                </label>
              ))}
            </div>
            <button className="primary" disabled={!draft.groups.length}>
              저장
            </button>{" "}
            <button
              type="button"
              onClick={() => {
                setDraft(undefined);
                setPassword("");
                setNotice("");
              }}
            >
              취소
            </button>
          </fieldset>
        </form>
      )}
      <p role="status">{notice}</p>
      <div className="scroll order-list">
        <table>
          <thead>
            <tr>
              {["아이디", "이름", "담당자 이메일", "업무 권한", "상태", "관리"].map((k) => (
                <th key={k}>{k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {accounts.map((a) => (
              <tr key={a.user}>
                <td>{a.user}</td>
                <td>{a.name}</td>
                <td>{a.email || "미등록"}</td>
                <td>
                  {a.role === "manager"
                    ? "관리자 · 전체 권한"
                    : a.role === "uploader"
                      ? "기존 시연 · 상품 업로드"
                      : a.role === "operator"
                        ? "기존 시연 · 주문 운영"
                        : a.groups.map((g) => groups[g][0]).join(" · ")}
                </td>
                <td>{a.enabled ? "사용" : "사용 중지"}</td>
                <td>
                  <button
                    aria-label={a.user + " 수정"}
                    disabled={busy}
                    onClick={() => edit(a)}
                  >
                    수정
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
