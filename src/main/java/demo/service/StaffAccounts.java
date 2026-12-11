package demo.service;

import demo.model.Problem;

import static demo.service.StaffAccess.*;

import demo.model.SessionIdentity;
import java.util.*;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.stereotype.Service;

@Service
public class StaffAccounts {
  private final Common c;

  StaffAccounts(Common c) {
    this.c = c;
  }

  public record Form(
      String user,
      String name,
      String email,
      String password,
      Boolean enabled,
      Set<Group> groups,
      int revision,
      boolean applyGroups) {}

  public List<Account> list(SessionIdentity session) {
    c.require(session, Action.ADMIN);
    return c.db.query(
        "select " + COLUMNS + " from staff_account order by username", StaffAccess::read);
  }

  @Transactional
  public Account create(Form f, SessionIdentity session) {
    String admin = c.require(session, Action.ADMIN);
    String user = Objects.toString(f.user(), "").strip().toLowerCase(Locale.ROOT);
    Intake.check(user.matches("[a-z][a-z0-9._-]{1,39}"), "아이디는 영문으로 시작하는 2~40자입니다");
    validate(f);
    String email = MailAddress.optional(f.email());
    String hash = password(f.password());
    try {
      c.db.update(
          "insert into staff_account("
              + COLUMNS
              + ",password_hash) values(?,?,'staff',?,?,?,?,?,1,?,?)",
          user,
          f.name().strip(),
          f.enabled(),
          f.groups().contains(Group.INTAKE),
          f.groups().contains(Group.PURCHASE),
          f.groups().contains(Group.SETTLEMENT),
          f.groups().contains(Group.VERIFICATION),
          email,
          hash);
    } catch (DuplicateKeyException e) {
      throw new Problem(409, "이미 사용 중인 아이디입니다", "");
    }
    c.event("담당자 계정 생성", admin, user);
    return account(user);
  }

  @Transactional
  public Account update(String user, Form f, SessionIdentity session) {
    String admin = c.require(session, Action.ADMIN);
    Account old = account(user);
    validate(f);
    String email = f.email() == null ? old.email() : MailAddress.optional(f.email());
    if (old.role().equals("manager") && (!f.enabled() || !old.groups().equals(f.groups())))
      throw new Problem(422, "관리자 계정은 사용 상태와 전체 권한을 유지해야 합니다", "");
    boolean legacy = Set.of("operator", "uploader").contains(old.role());
    if (legacy && !f.applyGroups() && !old.groups().equals(f.groups()))
      throw new Problem(422, "표준 업무 권한으로 전환을 선택하세요", "");
    String role = legacy && f.applyGroups() ? "staff" : old.role();
    String hash = f.password() == null || f.password().isEmpty() ? null : password(f.password());
    int updated =
        c.db.update(
            "update staff_account set"
                + " display_name=?,email=?,account_role=?,enabled=?,intake=?,purchase=?,settlement=?,verification=?,password_hash=coalesce(?,password_hash),revision=revision+1"
                + " where username=? and revision=?",
            f.name().strip(),
            email,
            role,
            f.enabled(),
            f.groups().contains(Group.INTAKE),
            f.groups().contains(Group.PURCHASE),
            f.groups().contains(Group.SETTLEMENT),
            f.groups().contains(Group.VERIFICATION),
            hash,
            user,
            f.revision());
    if (updated == 0) throw new Problem(409, "계정 정보가 변경되었습니다", "목록을 다시 불러오세요");
    c.event("담당자 계정 변경", admin, user);
    return account(user);
  }

  private Account account(String user) {
    return c
        .db
        .query(
            "select " + COLUMNS + " from staff_account where username=?", StaffAccess::read, user)
        .stream()
        .findFirst()
        .orElseThrow(() -> new Problem(404, "담당자 계정이 없습니다", ""));
  }

  private static void validate(Form f) {
    Intake.required(f.name(), 80, "담당자 이름");
    Intake.check(
        f.enabled() != null
            && f.groups() != null
            && !f.groups().isEmpty()
            && !new ArrayList<>(f.groups()).contains(null),
        "업무 권한을 하나 이상 선택하세요");
  }

  private static String password(String text) {
    Intake.check(
        text != null && !text.isBlank() && text.length() >= 8 && text.length() <= 128,
        "비밀번호는 8~128자로 입력하세요");
    return hashPassword(text);
  }
}
