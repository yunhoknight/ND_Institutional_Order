package demo.web;

import demo.service.PostalCodes;
import demo.service.PostalCodes.Input;
import demo.service.PostalCodes.Result;
import java.util.List;
import org.springframework.web.bind.annotation.*;

@RestController
class PostalCodesController {
  private final PostalCodes service;

  PostalCodesController(PostalCodes service) {
    this.service = service;
  }

  @PostMapping("/api/public/postcodes/check")
  List<Result> inspect(@RequestBody List<Input> rows) {
    return service.inspect(rows);
  }
}
