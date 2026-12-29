import { useEffect, useRef, useState } from "react";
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

export function StaffAccounts({ currentUser }: { currentUser?: string }) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [draft, setDraft] = useState<Account>();
  const dialog = useRef<HTMLDialogElement>(null);
  const [change, setChange] = useState<{ account: Account; action: "delete" | "promote" }>();
  useEffect(() => {
    if (change) dialog.current?.showModal();
  }, [change]);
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
  async function confirmChange() {
    if (!change || busy) return;
    const { account, action } = change;
    setBusy(true);
    try {
      await api("settings/staff/" + account.user + "/" + action, { revision: account.revision });
      setNotice(action === "delete"
        ? account.user + " 계정을 삭제했습니다."
        : account.user + " 계정에 관리자 권한을 부여했습니다. 다시 로그인하면 적용됩니다.");
    } catch (err) {
      setNotice(message(err));
    } finally {
      dialog.current?.close();
      await reload();
      setBusy(false);
    }
  }
  const creating = draft?.revision === 0;
  const admin = draft?.role === "manager";
  const legacy = draft?.role === "operator" || draft?.role === "uploader";
  return (
    <>
      <div className="page-top">
        <h1>담당자 계정 관리</h1>
        <div>
          <button
            disabled={busy}
            onClick={() =>
              edit({ ...blank(), role: "manager", groups: Object.keys(groups) as Group[] })
            }
          >
            관리자 추가
          </button>{" "}
          <button className="primary" disabled={busy} onClick={() => edit(blank())}>
            담당자 추가
          </button>
        </div>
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
                  ...(creating ? { role: draft.role } : {}),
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
          <h2>{admin ? "관리자" : "담당자"} {creating ? "등록" : "수정"}</h2>
          {admin && <p>관리자는 모든 업무와 계정 관리 권한을 가지며 다른 관리자도 등록할 수 있습니다.</p>}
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
                  disabled={admin && (draft.user === "manager" || draft.user === currentUser)}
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
              {creating && admin ? "관리자 등록" : "저장"}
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
      <dialog className="account-confirm" ref={dialog} aria-labelledby="account-action"
        onCancel={(e) => { if (busy) e.preventDefault(); }}
        onClose={() => setChange(undefined)}>
        {change && <>
          <h2 id="account-action">{change.action === "delete" ? "계정을 삭제할까요?" : "관리자 권한을 부여할까요?"}</h2>
          <strong>{change.account.name} ({change.account.user})</strong>
          <p>{change.action === "delete"
            ? "로그인 정보와 이름, 이메일이 삭제됩니다. 주문과 작업 이력은 유지되며, 삭제한 아이디는 다시 사용할 수 없습니다."
            : "모든 업무와 관리자 등록, 계정 삭제 권한을 부여합니다. 현재 세션은 만료되며 다시 로그인해야 합니다."}</p>
          <div className="account-actions">
            <button disabled={busy} autoFocus onClick={() => dialog.current?.close()}>취소</button>
            <button disabled={busy} className={change.action === "delete" ? "account-remove primary" : "primary"}
              onClick={confirmChange}>{change.action === "delete" ? "계정 삭제" : "관리자 권한 부여"}</button>
          </div>
        </>}
      </dialog>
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
                  <div className="account-actions">
                  <button
                    aria-label={a.user + " 수정"}
                    disabled={busy || (a.user === "manager" && currentUser !== "manager")}
                    onClick={() => edit(a)}
                  >
                    수정
                  </button>
                  {a.role === "staff" && a.enabled && (
                    <button aria-label={a.user + " 관리자 권한 부여"} disabled={busy || !!draft}
                      onClick={() => setChange({account: a, action: "promote"})}>관리자 권한 부여</button>
                  )}
                  {a.user !== "manager" && a.user !== currentUser && (
                    <button className="account-remove" aria-label={a.user + " 삭제"} disabled={busy || !!draft}
                      onClick={() => setChange({account: a, action: "delete"})}>삭제</button>
                  )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
