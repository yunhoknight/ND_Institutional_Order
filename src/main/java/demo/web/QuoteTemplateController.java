package demo.web;

import demo.service.QuoteTemplate;
import demo.service.QuoteTemplate.Supplier;
import jakarta.servlet.http.HttpSession;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/settings/quote-template")
class QuoteTemplateController {
  private final QuoteTemplate service;

  QuoteTemplateController(QuoteTemplate service) {
    this.service = service;
  }

  @GetMapping
  Supplier read(HttpSession session) {
    return service.read(WebSession.identity(session));
  }

  @PostMapping
  Supplier save(@RequestBody Supplier input, HttpSession session) {
    return service.save(input, WebSession.identity(session));
  }
}
