package demo.service;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.*;

final class ShippingPolicy {
  static final List<String> COLUMNS = List.of("배송비정책조회상태","배송업체번호","배송비유형","기본배송비",
      "무료배송기준금액","배송비부과기준","배송비부과기준수량","제주배송여부","제주지역배송비","도서산간배송여부","도서산간지역배송비","배송안내문구");

  record Estimate(Long base, Long extra, String area, boolean blocked) {}

  private static Long amount(JsonNode policy, String key) {
    String value = policy.path(key).asText("");
    return value.matches("[0-9]{1,9}") ? Long.valueOf(value) : null;
  }

  static Estimate estimate(JsonNode policy, int qty, String area) {
    Long threshold = amount(policy, "무료배송기준금액");
    Long base = amount(policy, "기본배송비");
    if ("Y".equals(policy.path("무료배송여부").asText()) ||
        "FREE".equals(policy.path("배송비유형").asText()) ||
        threshold != null && threshold > 0 && policy.path("판매단가").asLong() * qty >= threshold) {
      base = 0L;
    } else if (base != null && "SINGLE".equals(policy.path("배송비부과기준").asText())) {
      Long unit = amount(policy, "배송비부과기준수량");
      if (unit != null && unit > 0) base *= (qty + unit - 1) / unit;
      else if (unit == null && !policy.path("배송비부과기준수량").asText("").isBlank()) base = null;
    }
    String region = switch (area) {
      case "JEJU" -> "제주";
      case "REMOTE" -> "도서산간";
      default -> "";
    };
    Long extra = "REGULAR".equals(area) ? 0L : null;
    boolean blocked = false;
    if (!region.isEmpty()) {
      String allowed = policy.path(region + "배송여부").asText();
      blocked = "N".equals(allowed);
      if (!blocked) extra = amount(policy, region + "지역배송비");
    }
    return new Estimate(base, extra, area, blocked);
  }

  static void retainOmittedColumns(Map<String,String> row, JsonNode old) {
    boolean samePolicy = Objects.equals(old.path("배송비정책번호").asText(""), DailyProductCsv.value(row,"배송비정책번호"));
    for (String field : COLUMNS) {
      if (!row.containsKey(field) && old.has(field))
        row.put(field, samePolicy ? old.path(field).asText(null) : null);
    }
  }

  static void copyToOffer(Map<String,String> row, Map<String,String> offer) {
    for (String field : COLUMNS) {
      String value = DailyProductCsv.value(row,field);
      if (!value.isEmpty()) offer.put(field,value);
    }
    String free = DailyProductCsv.value(row,"무료배송여부");
    if (!free.isEmpty()) offer.put("무료배송여부",free);
  }

  static Map<String,String> publicInfo(JsonNode offer) {
    var result = new LinkedHashMap<String,String>();
    for (String field : COLUMNS) {
      if (!field.equals("배송업체번호") && offer.hasNonNull(field)) result.put(field,offer.get(field).asText());
    }
    if (offer.hasNonNull("무료배송여부")) result.put("무료배송여부",offer.get("무료배송여부").asText());
    return result;
  }
}
