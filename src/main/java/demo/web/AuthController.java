package demo.web;

import demo.service.StaffAccess;
import jakarta.servlet.http.HttpSession;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.*;

@RestController
class AuthController {
  private final StaffAccess access;

  AuthController(StaffAccess access) {
    this.access = access;
  }

  @PostMapping("/api/login")
  Object login(@RequestBody Map<String, String> in, jakarta.servlet.http.HttpServletRequest req) {
    var account = access.authenticate(in.get("user"), in.get("password"));
    var session = req.getSession();
    req.changeSessionId();
    session.setAttribute("staffUser", account.user());
    session.setAttribute("staffRevision", account.revision());
    access.recordLogin(account.user());
    return sessionInfo(account);
  }

  @GetMapping("/api/session")
  Object session(HttpSession s) {
    return sessionInfo(access.current(WebSession.identity(s)));
  }

  private Object sessionInfo(StaffAccess.Account a) {
    if (a == null) return Map.of("role", "null", "actions", List.of(), "mode", "모의 처리");
    return Map.of(
        "role",
        a.role(),
        "user",
        a.user(),
        "name",
        a.name(),
        "actions",
        a.actions(),
        "mode",
        "모의 처리");
  }

  @PostMapping("/api/logout")
  void logout(HttpSession s) {
    s.invalidate();
  }
}
