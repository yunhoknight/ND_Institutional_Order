import { useEffect, useState } from "react";
import { api, message } from "./api";

type Settings = {
  revision: number; host: string; port: number; tls: "STARTTLS" | "TLS"; sender: string;
  name: string; replyTo: string | null; hasUser: boolean; hasPassword: boolean; keyAvailable: boolean;
};

export function MailSettings() {
  const [saved,setSaved] = useState<Settings>();
  const [busy,setBusy] = useState(false), [notice,setNotice] = useState("");
  const [clear,setClear] = useState(false);
  async function reload() {
    setBusy(true);
    try { setSaved(await api("settings/mail")); setClear(false); setNotice(""); }
    catch (e) { setNotice(message(e)); }
    finally { setBusy(false); }
  }
  useEffect(() => { void reload(); }, []);
  return <>
    <h1>메일 발송 설정</h1>
    <p>현재는 모의 처리입니다. 설정을 저장해도 실제 메일은 발송되지 않습니다.</p>
    {saved && <form key={saved.revision} className="template-form" onSubmit={async e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.currentTarget));
      setBusy(true); setNotice("");
      try {
        setSaved(await api("settings/mail", {...f,port:Number(f.port),revision:saved.revision,clearCredentials:clear}));
        setClear(false); setNotice("메일 설정을 저장했습니다.");
      } catch (err) { setNotice(message(err)); }
      finally { setBusy(false); }
    }}>
      <fieldset disabled={busy}>
        <h2>발송 서버</h2>
        <div className="staff-fields">
          <label>SMTP 서버<input required name="host" maxLength={253} defaultValue={saved.host} placeholder="smtp.example.com" /></label>
          <label>포트<input required type="number" name="port" min={1} max={65535} defaultValue={saved.port} /></label>
          <label>보안 연결<select name="tls" defaultValue={saved.tls}><option>STARTTLS</option><option value="TLS">TLS (연결 시 암호화)</option></select></label>
        </div>
        <h2>발신 정보</h2>
        <div className="staff-fields">
          <label>발신자 이름<input name="name" maxLength={120} defaultValue={saved.name} /></label>
          <label>보내는 이메일<input type="email" name="sender" required maxLength={254} defaultValue={saved.sender} /></label>
          <label>회신 이메일 (선택)<input type="email" name="replyTo" maxLength={254} defaultValue={saved.replyTo || ""} /></label>
        </div>
        <h2>서버 인증정보</h2>
        <p>인증 아이디 {saved.hasUser ? "등록됨" : "미등록"} · 비밀번호 {saved.hasPassword ? "등록됨" : "미등록"}</p>
        {!saved.keyAvailable && <p>인증정보를 저장하려면 서버에 메일 암호화 키를 설정하세요.</p>}
        <div className="staff-fields">
          <label>SMTP 인증 아이디<input type="password" autoComplete="new-password" name="username" maxLength={1024} disabled={!saved.keyAvailable || clear} placeholder="등록·교체할 때 입력" /></label>
          <label>SMTP 비밀번호 또는 앱 비밀번호<input type="password" autoComplete="new-password" name="password" maxLength={1024} disabled={!saved.keyAvailable || clear} placeholder="등록·교체할 때 입력" /></label>
        </div>
        {(saved.hasUser || saved.hasPassword) && <label className="staff-check"><input type="checkbox" checked={clear} onChange={e => setClear(e.target.checked)} />저장 시 인증정보 모두 삭제</label>}
        <button className="primary" disabled={busy}>설정 저장</button>
      </fieldset>
    </form>}
    <p role="status">{notice}</p>
    {notice && <button type="button" disabled={busy} onClick={reload}>다시 조회</button>}
  </>;
}
