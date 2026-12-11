package demo.service;

import java.io.ByteArrayInputStream;
import java.io.InputStreamReader;
import java.nio.charset.Charset;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import org.h2.tools.Csv;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
@Profile("h2-demo & !mysql")
class H2ReferenceImport implements ApplicationRunner {
  private final Common c;
  private final String file;

  H2ReferenceImport(Common c, @Value("${demo.product-reference-file:}") String file) {
    this.c = c;
    this.file = file;
  }

  @Override
  @Transactional(rollbackFor = Exception.class)
  public void run(ApplicationArguments args) throws Exception {
    if (file.isBlank()) return;
    Path path = Path.of(file);
    byte[] bytes = Files.readAllBytes(path);
    String digest = Common.hash(bytes);
    if (!c.db.queryForList("select id from product_reference_source where digest=?", digest).isEmpty()) return;
    Csv csv = new Csv();
    csv.setNullString("\\N");
    csv.setPreserveWhitespace(true);
    int count = 0;
    try (var reader = new InputStreamReader(new ByteArrayInputStream(bytes), Charset.forName("MS949").newDecoder());
         var rows = csv.read(reader, null)) {
      var meta = rows.getMetaData();
      List<String> headers = new ArrayList<>();
      for (int i = 1; i <= meta.getColumnCount(); i++) headers.add(meta.getColumnLabel(i));
      for (String required : List.of("원상품번호","원상품코드","하위상품번호","하위상품코드","상품명","행구분","하위상품판매가","옵션판매가"))
        if (!headers.contains(required)) throw new IllegalArgumentException("상품 원본 필수 열 누락 " + required);
      c.db.update("delete from product_reference");
      List<Object[]> batch = new ArrayList<>();
      while (rows.next()) {
        Map<String,String> values = new LinkedHashMap<>();
        for (int i = 0; i < headers.size(); i++) values.put(headers.get(i), rows.getString(i + 1));
        batch.add(new Object[] {++count, values.get("원상품번호"), values.get("원상품코드"),
            values.get("하위상품번호"), values.get("하위상품코드"), values.get("상품명"), c.json(values)});
        if (batch.size() == 500) insert(batch);
      }
      if (!batch.isEmpty()) insert(batch);
    }
    if (count == 0) throw new IllegalArgumentException("상품 원본에 행이 없습니다.");
    c.db.update("delete from product_reference_source");
    c.db.update("insert into product_reference_source(id,file_name,digest,row_count) values(1,?,?,?)",
        path.getFileName().toString(), digest, count);
    c.event("상품 원본 등록", "H2 데모", digest);
  }

  private void insert(List<Object[]> batch) {
    c.db.batchUpdate("insert into product_reference(source_row, master_no, master_code, sub_no, sub_code, product_name, payload) values(?,?,?,?,?,?,?)", batch);
    batch.clear();
  }
}
