package demo.service;

import demo.model.OrderRequest;

import demo.model.Problem;

import static demo.service.StaffAccess.Action.*;

import static demo.service.Intake.check;

import com.fasterxml.jackson.databind.JsonNode;
import demo.model.SessionIdentity;
import java.io.*;
import java.util.*;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import demo.model.Download;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.stereotype.Service;

@Service
public class BulkOrder {
  static final String CONFIRMED = "최종 확정";
  private final Common c;
  private final Orders orders;

  BulkOrder(Common c, Orders orders) {
    this.c = c;
    this.orders = orders;
  }

  public record Product(String item, String code, String option, String supplierName, Long supplyPrice) {}

  public record Freight(String item, String destination, long amount) {}

  public record Confirmation(
      int version,
      Integer discountRate,
      String payment,
      String email,
      String evidence,
      List<Product> products,
      List<Freight> freight,
      List<Map<String,String>> allocations,
      Map<String,OrderRequest.Address> destinations) {}

  record Pair(String item, String destination) {}

  @Transactional(rollbackFor = Exception.class)
  public Object confirm(String id, Confirmation form, SessionIdentity session)
      throws IOException {
    String actor = c.require(session, CONFIRM_ORDER);
    var order = orders.header(id, true);
    if (CONFIRMED.equals(order.get("state_label")))
      throw new Problem(409, "이미 확정한 주문입니다", "상세를 다시 여세요");
    if (((Number) order.get("edit_version")).intValue() != form.version())
      throw new Problem(409, "수정 버전 충돌", "상세를 다시 여세요");
    var payments=c.db.queryForList("select payment_method,evidence_type,paid_amount from order_payment where order_id=?",id);
    check(Payment.PAID.equals(order.get("state_label")) && !payments.isEmpty(),"결제수단과 증빙을 먼저 확정하세요");
    var payment=payments.get(0);
    String method=(String)payment.get("payment_method"), evidence=(String)payment.get("evidence_type");
    check((form.payment()==null || method.equals(form.payment())) && (form.evidence()==null || evidence.equals(form.evidence())),"결제관리에서 확정한 내용과 일치해야 합니다");
    check(
        form.email() != null
            && form.email().length() <= 254
            && (form.email().isEmpty() || form.email().matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+")),
        "주문자 이메일");
    Map<String, Product> products = new HashMap<>();
    check(form.products() != null && form.freight() != null, "상품코드와 배송비를 확인하세요");
    for (var p : form.products()) {
      check(
          p != null
              && p.code() != null
              && !p.code().isBlank()
              && p.code().length() <= 100
              && p.option() != null
              && p.option().length() <= 100
              && p.supplierName() != null
              && p.supplierName().length() <= 150
              && (p.supplyPrice() == null || p.supplyPrice() >= 0 && p.supplyPrice() <= 100000000)
              && products.put(p.item(), p) == null,
          "하위 상품코드·업체 확인값");
    }
    Map<Pair, Long> freight = new HashMap<>();
    for (var f : form.freight()) {
      check(
          f != null
              && f.amount() >= 0
              && f.amount() <= 100000000
              && freight.put(new Pair(f.item(), f.destination()), f.amount()) == null,
          "배송 배정별 배송비");
    }
    check(order.get("quote_issued") != null, "견적서에서 할인금액을 먼저 확정하세요");
    Integer rate = (Integer)order.get("quote_rate");
    check(form.discountRate() == null || form.discountRate().equals(rate), "견적서에서 확정한 할인율을 확인하세요");
    var items = QuotePricing.items(c, id, ((Number)order.get("sale_total")).longValue(), rate,
        (java.math.BigDecimal)order.get("quote_custom_rate"), (Long)order.get("quote_fixed_discount"));
    Map<String, QuotePricing.Item> prices = new HashMap<>();
    long merchandise = 0;
    Map<String, Long> remaining = new HashMap<>();
    for (var item : items) {
      prices.put(item.key(), item);
      remaining.put(item.key(), item.qty());
      merchandise += item.gross();
    }
    check(!items.isEmpty() && remaining.keySet().equals(products.keySet()), "확정할 상품 목록이 달라졌습니다");
    orders.applyDelivery(id, remaining.keySet(), form.allocations(), form.destinations());
    var allocations =
        c.db.queryForList(
            """
            select a.item_key,a.dest_key,a.qty,i.snapshot,d.details from allocation a
            join order_item i on i.order_id=a.order_id and i.item_key=a.item_key
            join destination d on d.order_id=a.order_id and d.dest_key=a.dest_key
            where a.order_id=? order by a.dest_key,a.item_key""",
            id);
    long shipping = 0, total = 0;
    try (var template = getClass().getResourceAsStream("/templates/namdo-bulk.xlsx");
        var book = new XSSFWorkbook(Objects.requireNonNull(template));
        var bytes = new ByteArrayOutputStream()) {
      var sheet = book.getSheet("대량주문");
      put(sheet.getRow(0), 2, order.get("contact"));
      put(sheet.getRow(1), 2, order.get("phone"));
      put(sheet.getRow(2), 2, form.email());
      put(sheet.getRow(3), 2, method);
      put(sheet.getRow(3), 3, "결제관리에서 확정한 결제수단");
      put(sheet.getRow(7), 20, "각 배송행에 확정 결제수단을 기재합니다.");
      Row pattern = sheet.getRow(8);
      int n = 0;
      for (var a : allocations) {
        String item = (String) a.get("item_key");
        Product p = products.get(item);
        JsonNode s = c.read((String) a.get("snapshot")), d = c.read((String) a.get("details"));
        check(
            s.path("옵션조합코드").asText().equals("BASE") || !p.option().isBlank(), "하위상품 옵션코드 " + item);
        Long fee = freight.remove(new Pair(item, (String) a.get("dest_key")));
        check(fee != null, "배정별 배송비 누락");
        long allocated = ((Number) a.get("qty")).longValue();
        var price = prices.get(item);
        long offset = price.qty() - remaining.get(item);
        remaining.put(item, remaining.get(item) - allocated);
        for (var part : price.parts(offset, allocated)) {
          long qty = part.qty(), unit = part.unit();
          long gross = unit * qty + fee;
          total += gross;
          shipping += fee;
          Row row = n == 0 ? pattern : sheet.createRow(8 + n);
          Object[] cells = {
            ++n,
            s.path("공급업체코드").asText(),
            p.supplierName(),
            p.code(),
            s.path("상품명").asText(),
            p.option(),
            s.path("옵션명/값").asText(),
            s.path("과세구분").asText(),
            p.supplyPrice(),
            s.path("판매단가").asLong(),
            unit,
            gross,
            qty,
            fee,
            d.path("name").asText(),
            d.path("phone").asText(),
            d.path("zip").asText(),
            d.path("address").asText(),
            d.path("detail").asText(),
            d.path("memo").asText(),
            method
          };
          for (int col = 0; col < cells.length; col++) {
            Cell cell = put(row, col, cells[col]);
            if (row != pattern) cell.setCellStyle(pattern.getCell(col).getCellStyle());
          }
          fee = 0L;
        }
      }
      check(
          freight.isEmpty() && remaining.values().stream().allMatch(q -> q == 0),
          "상품별 주문 수량과 배송 배정 합계가 일치해야 합니다");
      check(total - shipping == merchandise, "주문 금액 불일치");
      check(total == ((Number)payment.get("paid_amount")).longValue(),"결제완료 금액과 발주 금액이 일치해야 합니다");
      check(shipping == ((Number)order.get("quote_shipping")).longValue(), "배정별 배송비 합계를 견적서의 배송비 합계와 맞춰주세요");
      book.write(bytes);
      c.db.update(
          "insert into"
              + " confirmed_order_export(order_id,confirmed_by,confirmed_at,shipping_total,gross_total,payment_method,workbook,discount_rate)"
              + " values(?,?,?,?,?,?,?,?)",
          id,
          actor,
          Common.now(),
          shipping,
          total,
          method,
          bytes.toByteArray(), rate);
      prices.forEach((key,price) -> c.db.update(
          "insert into confirmed_item_price(order_id,item_key,unit_price,extra_won_qty) values(?,?,?,?)",
          id,key,price.unit(),price.extraWonQty()));
    }
    c.db.update(
        "update request_order set state_label=?,edit_version=edit_version+1 where id=?",
        CONFIRMED,
        id);
    c.event("대량주문 최종 확정", actor, id);
    return orders.detail(id, session);
  }

  private static Cell put(Row row, int col, Object value) {
    var cell = row.getCell(col, Row.MissingCellPolicy.CREATE_NULL_AS_BLANK);
    if (value instanceof Number n) cell.setCellValue(n.doubleValue());
    else if (value != null && !value.toString().isEmpty()) cell.setCellValue(value.toString());
    else cell.setBlank();
    return cell;
  }

  @Transactional
  public Download download(String id, SessionIdentity session) {
    String actor = c.require(session, DOWNLOAD_ORDER);
    var order = orders.header(id, false);
    if (!CONFIRMED.equals(order.get("state_label")))
      throw new Problem(409, "최종 확정 후 내려받을 수 있습니다", "");
    var bytes =
        c.db.queryForObject(
            "select workbook from confirmed_order_export where order_id=?", byte[].class, id);
    c.event("대량주문 엑셀 다운로드", actor, id);
    return new Download("모의처리_대량주문_" + order.get("order_no") + ".xlsx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", bytes);
  }
}
