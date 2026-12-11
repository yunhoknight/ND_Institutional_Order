package demo.web;

import demo.service.BulkOrder;
import demo.service.BulkOrder.Confirmation;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/orders/{id}")
class BulkOrderController {
  private final BulkOrder service;

  BulkOrderController(BulkOrder service) {
    this.service = service;
  }

  @PostMapping("/confirm")
  Object confirm(@PathVariable String id, @RequestBody Confirmation form, HttpSession session)
      throws IOException {
    return service.confirm(id, form, WebSession.identity(session));
  }

  @GetMapping("/bulk.xlsx")
  ResponseEntity<byte[]> download(@PathVariable String id, HttpSession session) {
    return Downloads.attachment(service.download(id, WebSession.identity(session)));
  }
}
