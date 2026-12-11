package demo.web;

import demo.service.Quote;
import demo.service.Quote.Sheet;
import demo.service.Quote.Terms;
import jakarta.servlet.http.HttpSession;
import java.time.LocalDate;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/orders/{id}/quote")
class QuoteController {
  private final Quote service;

  QuoteController(Quote service) {
    this.service = service;
  }

  @PostMapping
  Sheet save(@PathVariable String id, @RequestBody Terms terms, HttpSession session) {
    return service.save(id, terms, WebSession.identity(session));
  }

  @GetMapping
  Sheet preview(
      @PathVariable String id,
      @RequestParam(required = false) Long shipping,
      @RequestParam(required = false) LocalDate issued,
      @RequestParam(required = false) LocalDate validUntil,
      HttpSession session) {
    return service.preview(id, shipping, issued, validUntil, WebSession.identity(session));
  }
}
