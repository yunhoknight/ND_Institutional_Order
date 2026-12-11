package demo.web;

import demo.model.OrderRequest;
import demo.service.Intake;
import demo.service.Intake.Lookup;
import jakarta.servlet.http.HttpSession;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
class IntakeController {
  private final Intake service;

  IntakeController(Intake service) {
    this.service = service;
  }

  @PostMapping("/api/public/validate")
  Object validate(@RequestBody OrderRequest req) {
    return service.validate(req);
  }

  @PostMapping("/api/public/submit")
  ResponseEntity<?> submit(
      @RequestBody OrderRequest req, @RequestHeader("Idempotency-Key") String key, HttpSession s) {
    var result = service.submit(req, key, s.getId());
    return ResponseEntity.status(result.created() ? 201 : 200).body(result.receipt());
  }

  @PostMapping("/api/public/order-status")
  Object status(@RequestBody Lookup lookup) {
    return service.status(lookup);
  }

  @PostMapping("/api/public/order-edit-data")
  Object editData(@RequestBody Intake.ConsumerOrder req) { return service.consumerEditData(req); }

  @PostMapping("/api/public/order-edit")
  Object edit(@RequestBody Intake.ConsumerOrder req) { return service.consumerEdit(req); }

  @GetMapping("/api/public/receipt/{id}")
  Object receipt(@PathVariable String id, HttpSession s) {
    return service.receipt(id, s.getId());
  }
}
