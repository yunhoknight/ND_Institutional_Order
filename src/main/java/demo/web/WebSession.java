package demo.web;

import demo.model.SessionIdentity;
import jakarta.servlet.http.HttpSession;

final class WebSession {
  static SessionIdentity identity(HttpSession session) {
    return new SessionIdentity(
        session.getId(),
        (String) session.getAttribute("staffUser"),
        (Integer) session.getAttribute("staffRevision"));
  }
}
