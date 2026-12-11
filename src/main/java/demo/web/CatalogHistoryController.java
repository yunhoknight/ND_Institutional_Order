package demo.web;

import demo.service.CatalogHistory;
import demo.service.CatalogHistory.Rollback;
import jakarta.servlet.http.HttpSession;
import org.springframework.web.bind.annotation.*;

@RestController
class CatalogHistoryController {
  private final CatalogHistory service;

  CatalogHistoryController(CatalogHistory service) {
    this.service = service;
  }

  @PostMapping("/api/admin/rollback")
  Object rollback(@RequestBody Rollback req, HttpSession s) {
    return service.rollback(req, WebSession.identity(s));
  }
}
