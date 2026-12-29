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
      String role,
      Set<Group> groups,
      int revision,
      boolean applyGroups) {}

  public List<Account> list(SessionIdentity session) {
    c.require(session, Action.ADMIN);
    return c.db.query(
        "select " + COLUMNS + " from staff_account where account_role <> 'deleted' order by username",
        StaffAccess::read);
  }

  @Transactional
  public Account create(Form f, SessionIdentity session) {
    String admin = c.require(session, Action.ADMIN);
    String user = Objects.toString(f.user(), "").strip().toLowerCase(Locale.ROOT);
    Intake.check(user.matches("[a-z][a-z0-9._-]{1,39}"), "아이디는 영문으로 시작하는 2~40자입니다");
    String role = Objects.requireNonNullElse(f.role(), "staff");
    Intake.check(Set.of("staff", "manager").contains(role), "등록할 계정 유형을 확인하세요");
    boolean manager = role.equals("manager");
    Set<Group> groups = manager ? EnumSet.allOf(Group.class) : f.groups();
    validate(f, groups);
    String email = MailAddress.optional(f.email());
    String hash = password(f.password());
    try {
      c.db.update(
          "insert into staff_account("
              + COLUMNS
              + ",password_hash) values(?,?,?,?,?,?,?,?,1,?,?)",
          user,
          f.name().strip(),
          role,
          f.enabled(),
          groups.contains(Group.INTAKE),
          groups.contains(Group.PURCHASE),
          groups.contains(Group.SETTLEMENT),
          groups.contains(Group.VERIFICATION),
          email,
          hash);
    } catch (DuplicateKeyException e) {
      throw new Problem(409, "사용 중이거나 삭제된 아이디입니다", "");
    }
    c.event(manager ? "관리자 계정 생성" : "담당자 계정 생성", admin, user);
    return account(user);
  }

  @Transactional
  public Account update(String user, Form f, SessionIdentity session) {
    String admin = c.require(session, Action.ADMIN);
    Account old = account(user);
    if (old.user().equals("manager") && !admin.equals("manager"))
      throw new Problem(403, "기본 관리자 계정은 본인만 수정할 수 있습니다", "");
    Intake.check(f.role() == null || f.role().equals(old.role()), "관리자 권한은 계정 목록에서 부여하세요");
    validate(f, f.groups());
    String email = f.email() == null ? old.email() : MailAddress.optional(f.email());
    if (old.role().equals("manager")) {
      Intake.check(f.enabled() || !old.user().equals(admin), "본인 계정은 사용 중지할 수 없습니다");
      Intake.check(old.groups().equals(f.groups()), "관리자 계정은 전체 권한을 유지해야 합니다");
    }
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

  @Transactional
  public Account promote(String user, int revision, SessionIdentity session) {
    String admin = c.require(session, Action.ADMIN);
    Account target = account(user);
    Intake.check(target.role().equals("staff") && target.enabled(), "사용 중인 일반 담당자만 승격할 수 있습니다");
    int changed = c.db.update("""
        update staff_account set account_role='manager', intake=true, purchase=true,
          settlement=true, verification=true, revision=revision+1
        where username=? and revision=? and enabled=true and account_role='staff'
        """, target.user(), revision);
    if (changed != 1) throw new Problem(409, "계정 정보가 변경되었습니다", "목록을 다시 불러오세요");
    c.event("관리자 권한 부여", admin, target.user());
    return account(target.user());
  }

  @Transactional
  public void delete(String user, int revision, SessionIdentity session) {
    String admin = c.require(session, Action.ADMIN);
    Account target = account(user);
    if (target.user().equals("manager") || target.user().equals(admin))
      throw new Problem(403, "기본 관리자와 본인 계정은 삭제할 수 없습니다", "");
    // Reserve the username so historical assignments and sessions never refer to a new user.
    int changed = c.db.update("""
        update staff_account set account_role='deleted', enabled=false, display_name='', email=null,
          password_hash='', intake=false, purchase=false, settlement=false, verification=false,
          revision=revision+1
        where username=? and revision=? and account_role <> 'deleted'
        """, target.user(), revision);
    if (changed != 1) throw new Problem(409, "계정 정보가 변경되었습니다", "목록을 다시 불러오세요");
    c.event(target.role().equals("manager") ? "관리자 계정 삭제" : "담당자 계정 삭제", admin, target.user());
  }

  private Account account(String user) {
    return c
        .db
        .query(
            "select " + COLUMNS + " from staff_account where username=? and account_role <> 'deleted'",
            StaffAccess::read, user)
        .stream()
        .findFirst()
        .orElseThrow(() -> new Problem(404, "담당자 계정이 없습니다", ""));
  }

  private static void validate(Form f, Set<Group> groups) {
    Intake.required(f.name(), 80, "담당자 이름");
    Intake.check(
        f.enabled() != null
            && groups != null
            && !groups.isEmpty()
            && !new ArrayList<>(groups).contains(null),
        "업무 권한을 하나 이상 선택하세요");
  }

  private static String password(String text) {
    Intake.check(
        text != null && !text.isBlank() && text.length() >= 8 && text.length() <= 128,
        "비밀번호는 8~128자로 입력하세요");
    return hashPassword(text);
  }
}
