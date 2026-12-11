package demo.web;

import java.util.Set;
import org.springframework.stereotype.Component;

@Component
class OriginGuard extends org.springframework.web.filter.OncePerRequestFilter {
  protected void doFilterInternal(
      jakarta.servlet.http.HttpServletRequest q,
      jakarta.servlet.http.HttpServletResponse r,
      jakarta.servlet.FilterChain chain)
      throws java.io.IOException, jakarta.servlet.ServletException {
    if (!Set.of("localhost", "127.0.0.1", "[::1]").contains(q.getServerName())) {
      r.sendError(403);
      return;
    }
    r.setHeader("Cache-Control", "no-store");
    r.setHeader("X-Content-Type-Options", "nosniff");
    r.setHeader("X-Frame-Options", "DENY");
    if (q.getRequestURI().startsWith("/api/")
        && !"GET".equals(q.getMethod())
        && !"1".equals(q.getHeader("X-Demo-Request"))) {
      r.sendError(403);
      return;
    }
    chain.doFilter(q, r);
  }
}
