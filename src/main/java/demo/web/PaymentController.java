package demo.web;

import demo.service.Payment;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/orders/{id}/payment")
class PaymentController {
  private final Payment service;

  PaymentController(Payment service) {
    this.service = service;
  }

  @PostMapping
  Object complete(
      @PathVariable String id,
      @RequestParam int version,
      @RequestParam String method,
      @RequestParam(defaultValue = "") String evidence,
      @RequestParam MultipartFile proof,
      HttpSession session)
      throws IOException {
    return service.complete(
        id, version, method, evidence, Uploads.from(proof), WebSession.identity(session));
  }

  @GetMapping("/proof")
  ResponseEntity<byte[]> proof(@PathVariable String id,
      @RequestParam(defaultValue = "false") boolean preview, HttpSession session) {
    var file = service.download(id, WebSession.identity(session));
    return preview ? Downloads.inline(file) : Downloads.attachment(file);
  }
}
