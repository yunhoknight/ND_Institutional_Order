package demo.web;

import demo.model.OrderStatistics;
import demo.service.Orders;
import demo.service.Orders.Create;
import demo.service.Orders.Edit;
import jakarta.servlet.http.HttpSession;
import java.util.Map;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/orders")
class OrdersController {
  private final Orders service;

  OrdersController(Orders service) {
    this.service = service;
  }

  @GetMapping("/statistics")
  OrderStatistics statistics(HttpSession session) {
    return service.statistics(WebSession.identity(session));
  }

  @GetMapping
  Object list(@RequestParam Map<String, String> q, HttpSession s) {
    return service.list(q, WebSession.identity(s));
  }

  @GetMapping("/{id}")
  Object detail(@PathVariable String id, HttpSession s) {
    return service.detail(id, WebSession.identity(s));
  }

  @GetMapping("/example")
  byte[] example(HttpSession s) throws Exception {
    return service.example(WebSession.identity(s));
  }

  @PostMapping("/preview")
  Object preview(@RequestParam MultipartFile file, HttpSession s) throws Exception {
    return service.preview(Uploads.from(file), WebSession.identity(s));
  }

  @PostMapping
  Object create(
      @RequestBody Create req, @RequestHeader("Idempotency-Key") String key, HttpSession s)
      throws Exception {
    return service.create(req, key, WebSession.identity(s));
  }

  record Rollback(int version) {}

  @PostMapping("/{id}/rollback")
  Object rollback(@PathVariable String id, @RequestBody Rollback req, HttpSession s) {
    return service.rollback(id, req.version(), WebSession.identity(s));
  }

  @PostMapping("/{id}/edit")
  Object edit(@PathVariable String id, @RequestBody Edit edit, HttpSession s) {
    return service.edit(id, edit, WebSession.identity(s));
  }
}
