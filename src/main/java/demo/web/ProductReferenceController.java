package demo.web;

import demo.service.ProductReference;
import jakarta.servlet.http.HttpSession;
import org.springframework.web.bind.annotation.*;

@RestController
class ProductReferenceController {
  private final ProductReference service;

  ProductReferenceController(ProductReference service) {
    this.service = service;
  }

  @GetMapping("/api/admin/product-reference")
  Object search(
      @RequestParam(defaultValue = "") String q,
      @RequestParam(defaultValue = "0") int after,
      HttpSession session) {
    return service.search(q, after, WebSession.identity(session));
  }
}
