package demo.service;

import demo.model.Problem;

import static demo.service.StaffAccess.Action.*;

import static demo.service.Common.*;
import static demo.service.Sheets.*;

import com.fasterxml.jackson.databind.JsonNode;
import demo.model.SessionIdentity;
import java.util.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.transaction.annotation.*;
import org.springframework.stereotype.Service;
import demo.model.Upload;

@Service
public class Catalog {
  final Common c;

  Catalog(Common c) {
    this.c = c;
  }

  public byte[] template(String kind, SessionIdentity s) throws Exception {
    c.require(s, PRODUCT_EXAMPLE);
    return example(kind);
  }

  List<JsonNode> offers(Object batch) {
    if (batch == null) return List.of();
    List<JsonNode> rows = new ArrayList<>();
    c.read(c.db.queryForObject("select payload from batch where id=?", String.class, batch))
        .forEach(rows::add);
    return rows;
  }

  static String key(JsonNode r) {
    return r.path("상품코드").asText() + "/" + r.path("옵션조합코드").asText();
  }

  private Object indexedBatch;
  private Map<String,List<JsonNode>> indexedLinks = Map.of();

  synchronized List<JsonNode> options(Object batch, String linkKey) {
    if (!Objects.equals(batch, indexedBatch)) {
      Map<String,List<JsonNode>> links = new HashMap<>();
      for (var row : offers(batch))
        links.computeIfAbsent(link(row.path("대표링크").asText()), k -> new ArrayList<>()).add(row);
      indexedLinks = links;
      indexedBatch = batch;
    }
    return indexedLinks.getOrDefault(linkKey, List.of());
  }

  static Map<String, Object> publicOffer(JsonNode r) {
    return Map.of(
        "product",
        r.get("상품코드"),
        "name",
        r.get("상품명"),
        "option",
        r.get("옵션조합코드"),
        "label",
        r.get("옵션명/값"),
        "sale",
        r.get("판매단가").asLong(),
        "discount",
        r.get("할인단가").asLong(),
        "shipping",
        ShippingPolicy.publicInfo(r),
        "status",
        r.get("판매상태"));
  }

  @Transactional
  public Object mappedPreview(
      Upload file,
      String mapping,
      SessionIdentity s)
      throws Exception {
    return previewMapped(
        file,
        c.mapper.readValue(
            mapping, new com.fasterxml.jackson.core.type.TypeReference<Map<String, String>>() {}),
        s);
  }

  Object preview(Upload file, SessionIdentity s) throws Exception {
    return previewMapped(file, Map.of(), s);
  }

  Object previewMapped(Upload file, Map<String, String> mapping, SessionIdentity s)
      throws Exception {
    String actor = c.require(s, CATALOG_EDIT);
    Intake.check(file.size() <= 3L * 1024 * 1024, "상품 엑셀은 3MB 이하로 선택하세요");
    return previewBytes(file.bytes(), mapping, actor);
  }

  Map<String,Object> previewBytes(byte[] bytes, Map<String,String> mapping, String actor) {
    var base = c.active(false);
    List<String> headers = new ArrayList<>();
    List<String> errors = new ArrayList<>();
    List<Map<String, String>> rows = List.of();
    try (var w = new XSSFWorkbook(new java.io.ByteArrayInputStream(bytes))) {
      var sheet = w.getSheetAt(0);
      var header = sheet.getRow(0);
      if (header != null) {
        for (var cell : header) {
          String name = cell.toString().strip();
          headers.add(name);
          if (mapping.containsKey(name)) cell.setCellValue(mapping.get(name));
        }
      }
      rows = read(sheet, COLUMNS, errors);
    } catch (Exception e) {
      errors.add("읽을 수 없는 XLSX");
    }
    if (rows.isEmpty()) errors.add("상품행 없음");
    Set<String> seen = new HashSet<>();
    Map<String, List<String>> products = new HashMap<>();
    Map<String, String> links = new HashMap<>();
    for (var r : rows) {
      try {
        for (String k : COLUMNS)
          if (!k.equals("옵션명/값") && r.getOrDefault(k, "").isBlank())
            throw new IllegalArgumentException(k + " 누락");
        String product = r.get("상품코드"), opt = r.get("옵션조합코드"), link = link(r.get("대표링크"));
        if (product.length() > 79
            || opt.length() > 79
            || product.contains("/")
            || opt.contains("/")
            || !seen.add(product + "/" + opt)) throw new IllegalArgumentException("상품·옵션 키 오류");
        var identity = List.of(r.get("상품명"), r.get("공급업체코드"), link);
        if (!products.computeIfAbsent(product, k -> identity).equals(identity)
            || !links.computeIfAbsent(link, k -> product).equals(product))
          throw new IllegalArgumentException("상품 식별 불일치");
        if (!opt.equals("BASE") && r.get("옵션명/값").isEmpty())
          throw new IllegalArgumentException("옵션명 누락");
        long sale = numeric(r, "판매단가", 1, 100000000);
        long discount = numeric(r, "할인단가", 1, sale);
        if (r.containsKey("기관할인기준") && (!"10/15".equals(r.get("기관할인기준"))
            || discount != (sale * 90 + 50) / 100)) throw new IllegalArgumentException("기관 10% 할인단가 확인");
        long min = number(r.get("최소"), 1, 100000);
        number(r.get("최대"), min, 100000);
        number(r.get("단위"), 1, 100000);
        if (!List.of("판매", "품절", "중지").contains(r.get("판매상태"))
            || !List.of("과세", "면세").contains(r.get("과세구분"))
            || !List.of("배송행", "옵션합계", "주문전체").contains(r.get("적용범위")))
          throw new IllegalArgumentException("상태·과세·수량 범위 확인");
      } catch (Exception e) {
        errors.add(r.get("_row") + "행 " + e.getMessage());
      }
    }
    var old = new LinkedHashMap<String, JsonNode>();
    for (var r : offers(base.get("batch_id"))) old.put(key(r), r);
    var changes = new ArrayList<Object>();
    for (var row : rows) {
      com.fasterxml.jackson.databind.node.ObjectNode r = c.mapper.valueToTree(row);
      r.remove("_row");
      var before = old.remove(key(r));
      if (before != null) ((com.fasterxml.jackson.databind.node.ObjectNode) before).remove("_row");
      if (before == null || !before.equals(r))
        changes.add(
            Map.of(
                "type",
                before == null ? "신규" : r.path("판매상태").asText().equals("판매") ? "변경" : "중지",
                "before",
                before == null ? "" : before,
                "after",
                r));
    }
    old.forEach((k, r) -> changes.add(Map.of("type", "누락", "before", r)));
    String id = id();
    c.db.update(
        "insert into batch values(?,?,?,?,?,?,?)",
        id,
        base.get("revision"),
        hash(bytes),
        c.json(rows),
        c.json(errors),
        actor,
        now());
    c.event(errors.isEmpty() ? "미리보기" : "검증 실패", actor, id);
    return Map.of(
        "id",
        id,
        "errors",
        errors,
        "changes",
        changes,
        "base",
        base,
        "templateVersion",
        1,
        "headers",
        headers,
        "fields",
        COLUMNS);
  }

  private long numeric(Map<String, String> row, String col, long min, long max) {
    try {
      return number(row.get(col), min, max);
    } catch (IllegalArgumentException e) {
      throw new IllegalArgumentException(col + " " + e.getMessage());
    }
  }

  @Transactional
  public Object publish(String id, SessionIdentity s) {
    return publishBatch(id, c.require(s, PUBLISH));
  }

  Object publishBatch(String id, String actor) {
    var base = c.active(true);
    if (id.equals(base.get("batch_id"))) return base;
    var batch = c.db.queryForList("select * from batch where id=?", id);
    if (batch.isEmpty()) throw new Problem(404, "파일 없음", "");
    var b = batch.get(0);
    if (!c.read((String) b.get("errors")).isEmpty())
      throw new Problem(422, "게시 오류", c.read((String) b.get("errors")));
    if (!base.get("revision").equals(b.get("base_rev")))
      throw new Problem(409, "비교 기준 변경", "파일을 다시 비교하세요");
    c.db.update(
        "update active_catalog set revision=revision+1,batch_id=?,publisher=?,published=? where"
            + " id=1",
        id,
        actor,
        now());
    c.recordRevision();
    c.event("게시", actor, id);
    return c.active(false);
  }

  public Object status(SessionIdentity s) {
    c.require(s, CATALOG_EDIT);
    return Map.of(
        "active",
        c.active(false),
        "history",
        c.db.queryForList(
            "select * from history where event in ('게시','미리보기','검증 실패','롤백','CSV 비교','CSV 변경 반영') order by event_time"
                + " desc limit 30"),
        "mode",
        "모의 처리");
  }

  public Object resolve(Map<String, String> in) {
    String k = link(in.get("link"));
    var active = c.active(false);
    var options =
        options(active.get("batch_id"), k).stream()
            .map(Catalog::publicOffer)
            .toList();
    if (options.isEmpty()) throw new Problem(404, "미등록 상품", "");
    return Map.of(
        "revision",
        active.get("revision"),
        "published",
        active.get("published"),
        "options",
        options);
  }
}
