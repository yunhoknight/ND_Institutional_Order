package db.migration;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.sql.SQLException;
import java.time.Instant;
import java.time.ZoneId;
import java.util.*;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;

public class V15__short_order_numbers extends BaseJavaMigration {
  private record ExistingOrder(String id, Instant received) {}

  @Override
  public void migrate(Context context) throws Exception {
    var db = context.getConnection();
    var orders = new ArrayList<ExistingOrder>();
    try (var query = db.createStatement();
         var rows = query.executeQuery("select id, received from request_order")) {
      while (rows.next()) orders.add(new ExistingOrder(rows.getString(1), Instant.parse(rows.getString(2))));
    }
    orders.sort(Comparator.comparing(ExistingOrder::received).thenComparing(ExistingOrder::id));
    var counters = new TreeMap<Integer, Integer>();
    var numbers = new HashMap<String, String>();
    try (var update = db.prepareStatement("update request_order set order_no=? where id=?")) {
      for (var order : orders) {
        int year = order.received().atZone(ZoneId.of("Asia/Seoul")).getYear();
        int serial = counters.merge(year, 1, Integer::sum);
        if (serial > 99999) throw new SQLException("Annual order number capacity exceeded for " + year);
        String number = String.format(Locale.ROOT, "N%04d-%05d", year, serial);
        numbers.put(order.id(), number);
        update.setString(1, number);
        update.setString(2, order.id());
        update.addBatch();
      }
      update.executeBatch();
    }
    // Replaying a completed submission must return the same number as its receipt.
    var json = new ObjectMapper();
    try (var query = db.createStatement();
         var rows = query.executeQuery("select scope_id, token, result_json from submission_key");
         var update = db.prepareStatement("update submission_key set result_json=? where scope_id=? and token=?")) {
      while (rows.next()) {
        var result = (ObjectNode) json.readTree(rows.getString(3));
        String number = numbers.get(result.path("id").asText());
        if (number == null) throw new SQLException("Submission receipt has no matching order");
        result.put("number", number);
        update.setString(1, json.writeValueAsString(result));
        update.setString(2, rows.getString(1));
        update.setString(3, rows.getString(2));
        update.addBatch();
      }
      update.executeBatch();
    }
    try (var insert = db.prepareStatement("insert into institution_order_counter(order_year,last_serial) values (?,?)")) {
      for (var entry : counters.entrySet()) {
        insert.setInt(1, entry.getKey());
        insert.setInt(2, entry.getValue());
        insert.addBatch();
      }
      insert.executeBatch();
    }
  }
}
