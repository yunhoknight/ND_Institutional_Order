package demo.service;

import demo.repository.HistoryRepository;

import demo.model.Problem;

import demo.model.SessionIdentity;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.*;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class StaffAccess {
  public enum Group {
    INTAKE,
    PURCHASE,
    SETTLEMENT,
    VERIFICATION
  }

  public enum Action {
    ADMIN,
    ORDER_READ,
    CREATE_ORDER,
    ALLOCATE,
    CONFIRM_ORDER,
    DOWNLOAD_ORDER,
    READ_QUOTE,
    PRICE_QUOTE,
    COMPLETE_PAYMENT,
    VERIFY_SUPPLIER,
    CATALOG_EDIT,
    PUBLISH,
    PRODUCT_EXAMPLE
  }

  public record Account(
      String user, String name, String role, boolean enabled, Set<Group> groups, int revision, String email) {
    public Set<Action> actions() {
      if (!enabled) return Set.of();
      if (role.equals("manager")) return EnumSet.allOf(Action.class);
      // Preserve the original demo profiles until the administrator assigns standard permissions.
      if (role.equals("uploader")) return Set.of(Action.CATALOG_EDIT, Action.PRODUCT_EXAMPLE);
      if (role.equals("operator"))
        return Set.of(
            Action.ORDER_READ,
            Action.CREATE_ORDER,
            Action.ALLOCATE,
            Action.DOWNLOAD_ORDER,
            Action.READ_QUOTE,
            Action.VERIFY_SUPPLIER,
            Action.PRODUCT_EXAMPLE);
      var actions = EnumSet.noneOf(Action.class);
      if (!groups.isEmpty()) actions.add(Action.ORDER_READ);
      if (groups.contains(Group.INTAKE)) actions.addAll(Set.of(Action.CREATE_ORDER, Action.READ_QUOTE, Action.PRICE_QUOTE));
      if (groups.contains(Group.PURCHASE))
        actions.addAll(
            Set.of(
                Action.ALLOCATE,
                Action.CONFIRM_ORDER,
                Action.DOWNLOAD_ORDER,
                Action.READ_QUOTE,
                Action.CATALOG_EDIT,
                Action.PUBLISH,
                Action.PRODUCT_EXAMPLE));
      if (groups.contains(Group.SETTLEMENT))
        actions.addAll(Set.of(Action.READ_QUOTE, Action.COMPLETE_PAYMENT));
      if (groups.contains(Group.VERIFICATION)) actions.add(Action.VERIFY_SUPPLIER);
      return actions;
    }
  }

  static final String COLUMNS =
      "username,display_name,account_role,enabled,intake,purchase,settlement,verification,revision,email";
  private final JdbcTemplate db;

  private final HistoryRepository history;

  StaffAccess(JdbcTemplate db, HistoryRepository history) {
    this.history = history;
    this.db = db;
  }

  static Account read(ResultSet rs, int row) throws SQLException {
    var groups = EnumSet.noneOf(Group.class);
    for (Group g : Group.values())
      if (rs.getBoolean(g.name().toLowerCase(Locale.ROOT))) groups.add(g);
    return new Account(
        rs.getString("username"),
        rs.getString("display_name"),
        rs.getString("account_role"),
        rs.getBoolean("enabled"),
        groups,
        rs.getInt("revision"),
        rs.getString("email"));
  }

  public Account current(SessionIdentity session) {
    String user = session.user();
    Integer revision = session.revision();
    if (user == null || revision == null) return null;
    return db
        .query(
            "select "
                + COLUMNS
                + " from staff_account where username=? and revision=? and enabled=true",
            StaffAccess::read,
            user,
            revision)
        .stream()
        .findFirst()
        .orElse(null);
  }

  String require(SessionIdentity session, Action action) {
    return requireAccount(session, action).user();
  }

  Account requireAccount(SessionIdentity session, Action action) {
    Account a = current(session);
    if (a == null || !a.actions().contains(action)) throw new Problem(403, "업무 권한이 없습니다", "");
    return a;
  }

  public Account authenticate(String user, String password) {
    if (password != null && password.length() <= 128 && user != null && user.length() <= 40) {
      var matches =
          db.query(
              "select " + COLUMNS + ",password_hash from staff_account where username=? and enabled=true",
              (rs, n) -> Map.entry(read(rs, n), rs.getString("password_hash")),
              user.strip().toLowerCase(Locale.ROOT));
      if (!matches.isEmpty()) {
        var entry = matches.get(0);
        String[] encoded = entry.getValue().split(":");
        byte[] actual = digest(password, Base64.getDecoder().decode(encoded[0]));
        if (MessageDigest.isEqual(actual, Base64.getDecoder().decode(encoded[1]))
            && entry.getKey().enabled()) return entry.getKey();
      }
    }
    throw new Problem(403, "아이디와 비밀번호 또는 계정 상태를 확인하세요", "");
  }

  public void recordLogin(String user) {
    history.record("로그인", user, "");
  }

  static String hashPassword(String password) {
    byte[] salt = new byte[16];
    new SecureRandom().nextBytes(salt);
    var encoder = Base64.getEncoder();
    return encoder.encodeToString(salt) + ":" + encoder.encodeToString(digest(password, salt));
  }

  private static byte[] digest(String password, byte[] salt) {
    var spec = new PBEKeySpec(password.toCharArray(), salt, 600000, 256);
    try {
      return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException(e);
    } finally {
      spec.clearPassword();
    }
  }
}
