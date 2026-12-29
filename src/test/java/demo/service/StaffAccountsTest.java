package demo.service;

import static demo.service.StaffAccess.*;
import static org.junit.jupiter.api.Assertions.*;

import demo.model.Problem;
import demo.model.SessionIdentity;
import demo.service.StaffAccounts.Form;
import java.util.EnumSet;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

@SpringBootTest(properties="spring.datasource.url=jdbc:h2:mem:staffroles;MODE=MySQL;DATABASE_TO_LOWER=TRUE")
class StaffAccountsTest {
  @Autowired StaffAccounts accounts;
  @Autowired StaffAccess access;
  private final SessionIdentity primary = new SessionIdentity("test", "manager", 1);
  private final String password = UUID.randomUUID().toString();

  private Form create(String username, String role) {
    return new Form(username, username, null, password, true, role, Set.of(Group.INTAKE), 0, false);
  }

  private Form edit(Account a, String role, boolean enabled) {
    return new Form(a.user(), a.name(), null, "", enabled, role, a.groups(), a.revision(), false);
  }

  @Test void managerRegistrationAndRevocation() {
    var second = accounts.create(create("second", "manager"), primary);
    assertEquals(EnumSet.allOf(Group.class), second.groups());
    assertTrue(access.authenticate(second.user(), password).actions().contains(Action.ADMIN));
    var session = new SessionIdentity("test", second.user(), second.revision());
    var third = accounts.create(create("third", "manager"), session);
    assertTrue(third.actions().contains(Action.ADMIN));
    var root = accounts.list(session).stream().filter(a -> a.user().equals("manager")).findFirst().orElseThrow();
    assertEquals(403, assertThrows(Problem.class,
        () -> accounts.update("manager", edit(root, null, true), session)).status);
    assertEquals(422, assertThrows(Problem.class,
        () -> accounts.update("second", edit(second, null, false), session)).status);
    accounts.update("second", edit(second, null, false), primary);
    assertNull(access.current(session));
    assertThrows(Problem.class, () -> access.authenticate("second", password));
    assertEquals(403, assertThrows(Problem.class,
        () -> accounts.create(create("fourth", "manager"), session)).status);
  }

  @Test void staffCannotCreateManagersOrChangeRoles() {
    var staff = accounts.create(create("ordinary", null), primary);
    assertEquals("staff", staff.role());
    var session = new SessionIdentity("test", staff.user(), staff.revision());
    assertEquals(403, assertThrows(Problem.class,
        () -> accounts.create(create("blocked", "manager"), session)).status);
    assertEquals(422, assertThrows(Problem.class,
        () -> accounts.update("ordinary", edit(staff, "manager", true), primary)).status);
    assertEquals(422, assertThrows(Problem.class,
        () -> accounts.create(create("invalid", "operator"), primary)).status);
  }

  @Test void promotionAndDeletionInvalidateSessionsAndProtectAccounts() {
    var staff = accounts.create(create("candidate", "staff"), primary);
    var original = new SessionIdentity("staff", staff.user(), staff.revision());
    var other = accounts.create(create("another", "staff"), primary);
    assertEquals(403, assertThrows(Problem.class,
        () -> accounts.promote(staff.user(), 1, original)).status);
    assertEquals(403, assertThrows(Problem.class,
        () -> accounts.delete(other.user(), 1, original)).status);
    assertEquals(409, assertThrows(Problem.class,
        () -> accounts.promote(staff.user(), 2, primary)).status);
    var promoted = accounts.promote(staff.user(), 1, primary);
    assertNull(access.current(original));
    assertEquals(EnumSet.allOf(Group.class), promoted.groups());
    assertTrue(access.authenticate(staff.user(), password).actions().contains(Action.ADMIN));
    var elevated = new SessionIdentity("new", staff.user(), promoted.revision());
    assertEquals(403, assertThrows(Problem.class,
        () -> accounts.delete("manager", 1, elevated)).status);
    assertEquals(403, assertThrows(Problem.class,
        () -> accounts.delete(staff.user(), promoted.revision(), elevated)).status);
    assertEquals(409, assertThrows(Problem.class,
        () -> accounts.delete(staff.user(), 1, primary)).status);
    accounts.delete(other.user(), 1, elevated);
    accounts.delete(promoted.user(), promoted.revision(), primary);
    assertNull(access.current(elevated));
    assertFalse(accounts.list(primary).stream().anyMatch(a ->
        Set.of("candidate", "another").contains(a.user())));
    assertEquals(403, assertThrows(Problem.class,
        () -> access.authenticate(promoted.user(), password)).status);
    assertEquals(404, assertThrows(Problem.class,
        () -> accounts.update(other.user(), edit(other, null, true), primary)).status);
    assertEquals(409, assertThrows(Problem.class,
        () -> accounts.create(create("candidate", "staff"), primary)).status);
  }
}
