package demo.web;

import demo.service.DailyCatalog;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/admin/daily-catalog")
class DailyCatalogController {
  private final DailyCatalog service;

  DailyCatalogController(DailyCatalog service) {
    this.service = service;
  }

  @PostMapping("/preview")
  Object preview(@RequestParam MultipartFile file, HttpSession session) throws IOException {
    return service.preview(Uploads.from(file), WebSession.identity(session));
  }

  @PostMapping("/{id}/apply")
  Object apply(@PathVariable String id, HttpSession session) throws IOException {
    return service.apply(id, WebSession.identity(session));
  }
}
