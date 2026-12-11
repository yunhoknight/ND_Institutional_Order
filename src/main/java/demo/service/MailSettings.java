package demo.service;

import demo.model.Problem;
import demo.model.SessionIdentity;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class MailSettings {
  public record View(int revision, String host, int port, String tls, String sender, String name,
      String replyTo, boolean hasUser, boolean hasPassword, boolean keyAvailable) {}
  public record Form(int revision, String host, int port, String tls, String sender, String name,
      String replyTo, String username, String password, boolean clearCredentials) {}

  private final Common common;
  private final MailCredentialCipher cipher;

  MailSettings(Common common, MailCredentialCipher cipher) {
    this.common = common;
    this.cipher = cipher;
  }

  private View current() {
    return common.db.queryForObject("""
        select revision,smtp_host,smtp_port,tls_mode,sender_address,sender_name,reply_to,
               auth_user is not null, auth_password is not null from mail_settings where id=1
        """, (r,n) -> new View(r.getInt(1),r.getString(2),r.getInt(3),r.getString(4),
            r.getString(5),r.getString(6),r.getString(7),r.getBoolean(8),r.getBoolean(9),cipher.available()));
  }

  public View read(SessionIdentity session) {
    common.require(session, StaffAccess.Action.ADMIN);
    return current();
  }

  private String credential(String field, String value, boolean clear) {
    if (value == null || value.isEmpty()) return null;
    Intake.check(!clear && value.length() <= 1024 && value.chars().noneMatch(Character::isISOControl),
        "인증정보 입력값을 확인하세요");
    return cipher.encrypt(field, value);
  }

  @Transactional
  public View save(Form form, SessionIdentity session) {
    String actor = common.require(session, StaffAccess.Action.ADMIN);
    Intake.required(form.host(), 253, "SMTP 서버");
    String host = form.host().strip();
    String label = "[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?";
    Intake.check(host.matches(label+"(?:\\."+label+")*"), "SMTP 서버 호스트명을 입력하세요");
    Intake.check(form.port() >= 1 && form.port() <= 65535, "SMTP 포트");
    Intake.check(form.tls() != null && Set.of("STARTTLS","TLS").contains(form.tls()), "보안 연결 방식");
    String sender = MailAddress.optional(form.sender());
    Intake.check(sender != null, "보내는 이메일");
    String name = form.name() == null ? "" : form.name();
    Intake.check(name.length() <= 120 && name.chars().noneMatch(Character::isISOControl), "발신자 이름");
    String replyTo = MailAddress.optional(form.replyTo());
    String username = credential("username",form.username(),form.clearCredentials());
    String password = credential("password",form.password(),form.clearCredentials());
    int updated = common.db.update("""
        update mail_settings set smtp_host=?,smtp_port=?,tls_mode=?,sender_address=?,sender_name=?,reply_to=?,
        auth_user=case when ? then null else coalesce(?,auth_user) end,
        auth_password=case when ? then null else coalesce(?,auth_password) end,
        revision=revision+1 where id=1 and revision=?
        """,host,form.port(),form.tls(),sender,name.strip(),replyTo,form.clearCredentials(),username,
        form.clearCredentials(),password,form.revision());
    if (updated != 1) throw new Problem(409,"다른 관리자가 메일 설정을 변경했습니다","다시 조회하세요");
    common.event("메일 발송 설정 변경",actor,"mail-settings");
    return current();
  }
}
