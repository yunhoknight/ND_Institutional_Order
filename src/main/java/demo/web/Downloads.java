package demo.web;

import demo.model.Download;
import java.nio.charset.StandardCharsets;
import org.springframework.http.*;

final class Downloads {
  static ResponseEntity<byte[]> attachment(Download file) {
    return response(file, ContentDisposition.attachment());
  }

  static ResponseEntity<byte[]> inline(Download file) {
    return response(file, ContentDisposition.inline());
  }

  private static ResponseEntity<byte[]> response(Download file, ContentDisposition.Builder disposition) {
    return ResponseEntity.ok()
        .header("X-Processing-Mode", "simulation")
        .header(
            HttpHeaders.CONTENT_DISPOSITION,
            disposition.filename(file.filename(), StandardCharsets.UTF_8)
                .build()
                .toString())
        .contentType(MediaType.parseMediaType(file.mediaType()))
        .body(file.bytes());
  }
}
