package demo.service;

import demo.model.Problem;

import static demo.service.StaffAccess.Action.*;

import demo.model.SessionIdentity;
import java.time.LocalDate;
import java.math.BigDecimal;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.HashMap;
import java.util.Map;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.stereotype.Service;

@Service
public class Quote {
  private final Common common;

  private final QuoteTemplate template;
  private final Orders orders;

  Quote(Common common, QuoteTemplate template, Orders orders) {
    this.common = common;
    this.template = template;
    this.orders = orders;
  }

  public record Line(
      String code, String name, long quantity, long unit, long supply, long tax, long gross, boolean subItem) {}

  public record Sheet(
      String recipient,
      QuoteTemplate.Supplier supplier,
      LocalDate issued,
      LocalDate validUntil,
      List<Line> lines,
      long total,
      long shipping,
      long baseShipping,
      boolean confirmed,
      boolean paid,
      boolean saved,
      int version,
      Integer rate,
      BigDecimal customRate,
      Long fixedDiscount,
      boolean requiresRate,
      long saleTotal,
      Map<String,Long> merchandiseByRate,
      List<QuotePricing.Part> saleItems,
      String mode) {}

  public record Terms(int version, Integer rate, BigDecimal customRate, Long fixedDiscount,
               LocalDate issued, LocalDate validUntil, long shipping) {}

  static String itemNumber(JsonNode snapshot) {
    String product = snapshot.path("상품코드").asText();
    String url = snapshot.path("대표링크").asText();
    String pair = product;
    if (!url.isBlank()) {
      try {
        String linked = Sheets.link(url);
        if (linked.matches("[0-9]+-[0-9]+")) pair = linked;
      } catch (Problem ignored) {
        // Older manual snapshots can carry a free-text link.
      }
    }
    if (!pair.matches("[0-9]+-[0-9]+")) return product;
    String option = snapshot.path("옵션조합코드").asText();
    return option.matches("[0-9]+") ? pair + "-" + option : pair;
  }

  static long unit(JsonNode snapshot, Integer rate) {
    return rate == null ? snapshot.path("할인단가").asLong()
        : (snapshot.path("판매단가").asLong() * (100 - rate) + 50) / 100;
  }

  private static void validateTerms(LocalDate issued, LocalDate validUntil, long shipping) {
    Intake.check(issued != null && validUntil != null && !validUntil.isBefore(issued), "견적일·유효기간을 확인하세요");
    Intake.check(shipping >= 0 && shipping <= 100000000, "배송비 합계 범위를 확인하세요");
  }

  @Transactional
  public Sheet save(String id, Terms terms, SessionIdentity session) {
    String actor = common.require(session, PRICE_QUOTE);
    var order = orders.header(id, true);
    if (BulkOrder.CONFIRMED.equals(order.get("state_label")) || Payment.PAID.equals(order.get("state_label")))
      throw new Problem(409, "결제 또는 발주 완료 후에는 견적을 변경할 수 없습니다", "");
    if (((Number)order.get("edit_version")).intValue() != terms.version())
      throw new Problem(409, "주문이 변경되었습니다", "다시 열어 확인하세요");
    validateTerms(terms.issued(), terms.validUntil(), terms.shipping());
    long base;
    if (order.get("quote_issued") != null) {
      base = order.get("quote_base_fee") instanceof Number n ? n.longValue() : 0L;
      Intake.check(terms.shipping() == ((Number)order.get("quote_shipping")).longValue(), "확정 견적의 배송비를 확인하세요");
    } else {
      var byItem = orders.itemFees(id);
      var fees = Orders.Fees.sum(byItem);
      base = fees.base();
      Intake.check(terms.shipping() == fees.total(), "주문 상세에서 배송비를 확인한 후 견적서를 다시 열어주세요");
      common.db.batchUpdate("update order_item set quote_base_fee=?,quote_extra_fee=? where order_id=? and item_key=?",
          byItem.entrySet().stream().map(e -> new Object[]{e.getValue().base(), e.getValue().extra(), id, e.getKey()}).toList());
    }
    Integer rate = terms.rate();
    Intake.check(rate == null || rate == 10 || rate == 15, "확정 할인율은 10% 또는 15%입니다");
    BigDecimal custom = terms.customRate();
    Long fixed = terms.fixedDiscount();
    long sale = ((Number)order.get("sale_total")).longValue();
    Intake.check((rate == null ? 0 : 1) + (custom == null ? 0 : 1) + (fixed == null ? 0 : 1) <= 1, "할인 기준은 하나만 선택하세요");
    Intake.check(custom == null || custom.signum() > 0 && custom.compareTo(BigDecimal.valueOf(100)) <= 0
        && custom.stripTrailingZeros().scale() <= 2, "할인율은 0 초과 100% 이하, 소수 둘째 자리까지 입력하세요");
    Intake.check(fixed == null || fixed > 0 && fixed <= sale, "할인금액은 1원 이상 상품 판매합계 이하로 입력하세요");
    var prices = QuotePricing.items(common, id, sale, rate, custom, fixed);
    if (rate == null && custom == null && fixed == null)
      Intake.check(prices.stream().noneMatch(p -> "10/15".equals(p.snapshot().path("기관할인기준").asText())), "기관 할인율을 선택하세요");
    long total = prices.stream().mapToLong(QuotePricing.Item::gross).sum() + terms.shipping();
    common.db.update("update request_order set state_label='견적 확정',quote_rate=?,quote_custom_rate=?,quote_fixed_discount=?,quote_total=?,quote_issued=?,quote_valid_until=?,quote_shipping=?,quote_base_fee=?,edit_version=edit_version+1 where id=?",
        rate, custom, fixed, total, terms.issued(), terms.validUntil(), terms.shipping(), base, id);
    common.event("견적 금액 확정", actor, id);
    return preview(id, null, null, null, session);
  }

  static Line line(String code, String name, long quantity, long unit, String taxClass) {
    return line(code, name, quantity, unit, taxClass, false);
  }

  private static Line line(String code, String name, long quantity, long unit, String taxClass, boolean subItem) {
    long gross = Math.multiplyExact(quantity, unit);
    // The sample rounds the VAT-inclusive line amount / 1.1 to the nearest won.
    long supply =
        switch (taxClass) {
          case "면세" -> gross;
          case "과세" -> (Math.multiplyExact(gross, 10) + 5) / 11;
          default -> throw new Problem(422, "상품의 과세구분을 확인하세요", code);
        };
    return new Line(code, name, quantity, unit, supply, gross - supply, gross, subItem);
  }

  private static void addShipping(List<Line> lines, String code, String taxClass, Orders.Fees fees) {
    if (fees == null) return;
    if (fees.base() > 0) lines.add(line(code, "배송비", 1, fees.base(), taxClass, !code.isEmpty()));
    if (fees.extra() > 0) lines.add(line(code, "추가배송비", 1, fees.extra(), taxClass, !code.isEmpty()));
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Sheet preview(
      String id,
      Long shipping,
      LocalDate issued,
      LocalDate validUntil,
      SessionIdentity session) {
    common.require(session, READ_QUOTE);
    var order = orders.header(id, false);
    boolean saved = order.get("quote_issued") != null;
    if (saved || issued == null) issued = saved ? LocalDate.parse(order.get("quote_issued").toString()) : LocalDate.now(ZoneId.of("Asia/Seoul"));
    if (saved || validUntil == null) validUntil = saved ? LocalDate.parse(order.get("quote_valid_until").toString()) : issued.plusDays(30);
    Map<String,Orders.Fees> byItem = new HashMap<>();
    long base;
    if (saved) {
      shipping = ((Number)order.get("quote_shipping")).longValue();
      base = order.get("quote_base_fee") instanceof Number n ? n.longValue() : 0L;
    } else {
      byItem = orders.itemFees(id);
      var fees = Orders.Fees.sum(byItem);
      if (shipping == null) shipping = fees.total();
      base = Math.min(fees.base(), shipping);
    }
    validateTerms(issued, validUntil, shipping);
    var finalFees =
        common.db.queryForList(
            "select shipping_total,discount_rate from confirmed_order_export where order_id=?", id);
    boolean confirmed = !finalFees.isEmpty();
    if (confirmed) shipping = ((Number)finalFees.get(0).get("shipping_total")).longValue();
    Integer rate = (Integer)(confirmed ? finalFees.get(0).get("discount_rate") : order.get("quote_rate"));
    Map<String,Long> amounts = new HashMap<>();
    var customRate = (BigDecimal)order.get("quote_custom_rate");
    var fixed = (Long)order.get("quote_fixed_discount");
    long sale = ((Number)order.get("sale_total")).longValue();
    var saleItems = new ArrayList<QuotePricing.Part>();
    boolean requiresRate = false;
    var lines = new ArrayList<Line>();
    var items = QuotePricing.items(common, id, sale, rate, customRate, fixed);
    base = Math.min(base, shipping);
    if (saved && shipping > 0) {
      // Freeze the quoted breakdown even if dispatch later changes destinations.
      for (var row : common.db.queryForList(
          "select item_key,quote_base_fee,quote_extra_fee from order_item where order_id=? and quote_base_fee is not null", id))
        byItem.put((String)row.get("item_key"), new Orders.Fees(
            ((Number)row.get("quote_base_fee")).longValue(), ((Number)row.get("quote_extra_fee")).longValue()));
      if (byItem.isEmpty()) byItem = orders.itemFees(id);
    }
    var quoted = new Orders.Fees(base, shipping - base);
    boolean matched = quoted.equals(Orders.Fees.sum(byItem));
    if (!matched && items.size() == 1) {
      byItem = Map.of(items.get(0).key(), quoted);
      matched = true;
    }
    for (var item : items) {
      var s = item.snapshot();
      long qty = item.qty();
      saleItems.add(new QuotePricing.Part(qty, s.path("판매단가").asLong()));
      requiresRate |= "10/15".equals(s.path("기관할인기준").asText());
      amounts.merge("10", unit(s,10)*qty, Long::sum);
      amounts.merge("15", unit(s,15)*qty, Long::sum);
      amounts.merge("receipt", unit(s,null)*qty, Long::sum);
      String option = s.path("옵션명/값").asText("");
      String name = s.path("상품명").asText() + (option.isBlank() ? "" : " · " + option);
      String code = itemNumber(s);
      String taxClass = s.path("과세구분").asText();
      for (var part : item.parts(0, qty))
        lines.add(line(code, name, part.qty(), part.unit(), taxClass));
      if (matched) addShipping(lines, code, taxClass, byItem.get(item.key()));
    }
    // Older multi-item quotes may only have an order total, with no attributable item.
    if (!matched) {
      // Preserve the original taxable treatment for unallocated mixed legacy totals.
      boolean allExempt = items.stream().allMatch(i -> "면세".equals(i.snapshot().path("과세구분").asText()));
      addShipping(lines, "", allExempt ? "면세" : "과세", quoted);
    }
    return new Sheet(
        (String)order.get("org"),
        template.current(),
        issued,
        validUntil,
        lines,
        lines.stream().mapToLong(Line::gross).sum(),
        shipping, base,
        confirmed, Payment.PAID.equals(order.get("state_label")), saved, ((Number)order.get("edit_version")).intValue(), rate, customRate, fixed, requiresRate,
        sale, amounts, saleItems,
        "모의 처리");
  }
}
