package demo.web;

import demo.model.Problem;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestControllerAdvice
class Errors {
  @ExceptionHandler(Problem.class)
  ResponseEntity<?> problem(Problem e) {
    return ResponseEntity.status(e.status)
        .body(Map.of("error", e.code, "details", e.details, "mode", "모의 처리"));
  }
}
