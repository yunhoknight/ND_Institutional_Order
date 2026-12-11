package demo.web;

import demo.service.Catalog;
import jakarta.servlet.http.HttpSession;
import java.util.Map;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
class CatalogController {
  private final Catalog service;

  CatalogController(Catalog service) {
    this.service = service;
  }

  @GetMapping("/api/admin/examples/{kind}")
  byte[] template(@PathVariable String kind, HttpSession s) throws Exception {
    return service.template(kind, WebSession.identity(s));
  }

  @PostMapping("/api/admin/preview")
  Object mappedPreview(
      @RequestParam MultipartFile file,
      @RequestParam(defaultValue = "{}") String mapping,
      HttpSession s)
      throws Exception {
    return service.mappedPreview(Uploads.from(file), mapping, WebSession.identity(s));
  }

  @PostMapping("/api/admin/publish/{id}")
  Object publish(@PathVariable String id, HttpSession s) {
    return service.publish(id, WebSession.identity(s));
  }

  @GetMapping("/api/admin/catalog")
  Object status(HttpSession s) {
    return service.status(WebSession.identity(s));
  }

  @PostMapping("/api/public/resolve")
  Object resolve(@RequestBody Map<String, String> in) {
    return service.resolve(in);
  }
}
