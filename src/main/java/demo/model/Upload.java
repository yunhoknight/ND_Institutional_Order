package demo.model;

import java.io.IOException;
import org.springframework.core.io.InputStreamSource;

public record Upload(String filename, long size, InputStreamSource content) {
  public byte[] bytes() throws IOException {
    try (var stream = content.getInputStream()) {
      return stream.readAllBytes();
    }
  }
}
