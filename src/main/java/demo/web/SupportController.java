package demo.web;

import demo.model.Support;
import demo.service.SupportService;
import jakarta.servlet.http.HttpSession;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
class SupportController {
  private final SupportService service;

  SupportController(SupportService service) {
    this.service = service;
  }

  @GetMapping("/api/public/notices")
  List<Map<String, Object>> notices(@RequestParam(required = false) Long before) {
    return service.notices(before == null ? Long.MAX_VALUE : before);
  }

  @PostMapping("/api/admin/notices")
  @ResponseStatus(HttpStatus.CREATED)
  void publish(@RequestBody Support.Message notice, HttpSession session) {
    service.publish(notice, WebSession.identity(session));
  }

  @PostMapping("/api/public/inquiries")
  @ResponseStatus(HttpStatus.CREATED)
  Map<String, String> create(@RequestBody Support.Inquiry inquiry) {
    return service.create(inquiry);
  }

  @PostMapping("/api/public/inquiries/lookup")
  Map<String, Object> lookup(@RequestBody Support.Lookup lookup) {
    return service.lookup(lookup);
  }

  @PostMapping("/api/public/inquiries/search")
  List<Map<String, Object>> search(@RequestBody Support.ContactLookup lookup) {
    return service.search(lookup);
  }

  @GetMapping("/api/admin/inquiries")
  List<Map<String, Object>> inbox(
      @RequestParam(required = false) Long before, HttpSession session) {
    return service.inbox(before == null ? Long.MAX_VALUE : before, WebSession.identity(session));
  }

  @PostMapping("/api/admin/inquiries/{id}/answer")
  void answer(@PathVariable long id, @RequestBody Support.Answer answer, HttpSession session) {
    service.answer(id, answer, WebSession.identity(session));
  }
}
