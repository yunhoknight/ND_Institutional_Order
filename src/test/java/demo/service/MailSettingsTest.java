package demo.service;

import demo.model.Problem;
import demo.model.SessionIdentity;
import java.security.SecureRandom;
import java.util.Base64;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties="spring.datasource.url=jdbc:h2:mem:mailsettings;MODE=MySQL;DATABASE_TO_LOWER=TRUE")
class MailSettingsTest {
  @DynamicPropertySource
  static void testKey(DynamicPropertyRegistry properties) {
    byte[] bytes = new byte[32]; new SecureRandom().nextBytes(bytes);
    String key = Base64.getEncoder().encodeToString(bytes);
    properties.add("NAMDO_MAIL_KEY", () -> key);
  }
  @Autowired MailSettings settings;
  @Autowired MailCredentialCipher cipher;
  @Autowired JdbcTemplate db;
  final SessionIdentity manager = new SessionIdentity("demo", "manager", 1);

  private MailSettings.Form form(int revision, String user, String password, boolean clear) {
    return new MailSettings.Form(revision,"smtp.example.invalid",587,"STARTTLS","demo@example.invalid",
        "가상 담당자","",user,password,clear);
  }

  @Test void credentialsRemainEncryptedAcrossUpdates() {
    assertEquals(403, assertThrows(Problem.class, () -> settings.read(new SessionIdentity("demo","operator",1))).status);
    var first = settings.save(form(0,"demo-user","test-secret",false),manager);
    assertTrue(first.hasUser() && first.hasPassword() && first.keyAvailable());
    var stored = db.queryForMap("select auth_user,auth_password from mail_settings");
    String user = (String)stored.get("auth_user"), password = (String)stored.get("auth_password");
    assertNotEquals("demo-user",user);
    assertNotEquals("test-secret",password);
    assertEquals("demo-user",cipher.decrypt("username",user));
    assertEquals("test-secret",cipher.decrypt("password",password));
    assertThrows(IllegalStateException.class, () -> cipher.decrypt("username",password));
    settings.save(form(1,"","",false),manager);
    assertEquals(stored,db.queryForMap("select auth_user,auth_password from mail_settings"));
    assertEquals(409,assertThrows(Problem.class,() -> settings.save(form(1,"","",true),manager)).status);
    settings.save(form(2,"","test-secret",false),manager);
    assertNotEquals(password,db.queryForObject("select auth_password from mail_settings",String.class));
    var cleared = settings.save(form(3,null,null,true),manager);
    assertFalse(cleared.hasUser() || cleared.hasPassword());
    assertThrows(Problem.class,() -> new MailCredentialCipher("").encrypt("password","test-secret"));
  }
}
