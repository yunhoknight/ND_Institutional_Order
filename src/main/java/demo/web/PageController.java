package demo.web;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

@Controller
class PageController {
  @GetMapping({
    "/request-order",
    "/order-status",
    "/inquiries",
    "/settings/notices",
    "/settings/mail",
    "/admin/inquiries",
    "/admin",
    "/settings",
    "/settings/catalog-imports",
    "/settings/templates",
    "/settings/staff",
    "/orders",
    "/orders/{id}",
    "/payments",
    "/payments/{id}",
    "/purchases",
    "/purchases/{id}"
  })
  String page() {
    return "forward:/index.html";
  }

  @GetMapping("/admin/notices")
  String previousNoticePage() {
    return "redirect:/settings/notices";
  }
}
