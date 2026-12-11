package demo.web;

import demo.model.Upload;
import org.springframework.web.multipart.MultipartFile;

final class Uploads {
  static Upload from(MultipartFile file) {
    return new Upload(file.getOriginalFilename(), file.getSize(), file);
  }
}
