package demo.web;

import demo.service.StaffAccess.Account;
import demo.service.StaffAccounts;
import demo.service.StaffAccounts.Form;
import jakarta.servlet.http.HttpSession;
import java.util.List;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/settings/staff")
class StaffAccountsController {
  private final StaffAccounts service;

  StaffAccountsController(StaffAccounts service) {
    this.service = service;
  }

  @GetMapping
  List<Account> list(HttpSession session) {
    return service.list(WebSession.identity(session));
  }

  @PostMapping
  Account create(@RequestBody Form f, HttpSession session) {
    return service.create(f, WebSession.identity(session));
  }

  @PostMapping("/{user}")
  Account update(@PathVariable String user, @RequestBody Form f, HttpSession session) {
    var account = service.update(user, f, WebSession.identity(session));
    if (account.user().equals(session.getAttribute("staffUser"))) {
      session.setAttribute("staffRevision", account.revision());
    }
    return account;
  }

  public record Change(int revision) {}

  @PostMapping("/{user}/promote")
  Account promote(@PathVariable String user, @RequestBody Change change, HttpSession session) {
    return service.promote(user, change.revision(), WebSession.identity(session));
  }

  @PostMapping("/{user}/delete")
  void delete(@PathVariable String user, @RequestBody Change change, HttpSession session) {
    service.delete(user, change.revision(), WebSession.identity(session));
  }
}
