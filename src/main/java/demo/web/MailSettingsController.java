package demo.web;

import demo.service.MailSettings;
import jakarta.servlet.http.HttpSession;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/settings/mail")
class MailSettingsController {
  private final MailSettings service;
  MailSettingsController(MailSettings service) { this.service = service; }
  @GetMapping
  MailSettings.View read(HttpSession session) { return service.read(WebSession.identity(session)); }
  @PostMapping
  MailSettings.View save(@RequestBody MailSettings.Form form, HttpSession session) {
    return service.save(form, WebSession.identity(session));
  }
}
