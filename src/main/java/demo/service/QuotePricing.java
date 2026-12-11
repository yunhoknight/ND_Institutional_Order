package demo.service;

import com.fasterxml.jackson.databind.JsonNode;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;

public class QuotePricing {
  public record Part(long qty, long unit) {}
  record Item(String key, JsonNode snapshot, long qty, long unit, long extraWonQty) {
    long gross() { return unit * qty + extraWonQty; }

    List<Part> parts(long offset, long count) {
      long higher = Math.min(count, Math.max(0, extraWonQty - offset));
      if (higher == 0) return List.of(new Part(count, unit));
      if (higher == count) return List.of(new Part(count, unit + 1));
      return List.of(new Part(higher, unit + 1), new Part(count - higher, unit));
    }
  }

  static List<Item> items(Common c, String id, long saleTotal, Integer rate, BigDecimal customRate, Long fixed) {
    var rows = c.db.queryForList("""
        select i.item_key,i.qty,i.snapshot,p.unit_price,p.extra_won_qty from order_item i
        left join confirmed_item_price p on p.order_id=i.order_id and p.item_key=i.item_key
        where i.order_id=? order by i.item_key""", id);
    var result = new ArrayList<Item>();
    long cumulativeSale = 0, previousDiscount = 0;
    for (var row : rows) {
      JsonNode snapshot = c.read((String)row.get("snapshot"));
      long sale = snapshot.path("판매단가").asLong(), qty = ((Number)row.get("qty")).longValue();
      long unit, extra = 0;
      if (row.get("unit_price") instanceof Number saved) {
        unit = saved.longValue();
        extra = ((Number)row.get("extra_won_qty")).longValue();
      } else if (fixed != null) {
        // Cumulative allocation gives the last item the exact remaining won.
        cumulativeSale += sale * qty;
        long discount = BigInteger.valueOf(fixed).multiply(BigInteger.valueOf(cumulativeSale))
            .divide(BigInteger.valueOf(saleTotal)).longValueExact();
        long gross = sale * qty - (discount - previousDiscount);
        previousDiscount = discount;
        unit = gross / qty;
        extra = gross % qty;
      } else if (customRate != null) {
        unit = BigDecimal.valueOf(sale).multiply(BigDecimal.valueOf(100).subtract(customRate))
            .movePointLeft(2).setScale(0, RoundingMode.HALF_UP).longValueExact();
      } else {
        unit = Quote.unit(snapshot, rate);
      }
      result.add(new Item((String)row.get("item_key"), snapshot, qty, unit, extra));
    }
    return result;
  }
}
