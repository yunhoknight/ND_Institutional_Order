package demo.repository;

import demo.model.OrderStatistics;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class OrderRepository {
  private final JdbcTemplate db;

  public OrderRepository(JdbcTemplate db) {
    this.db = db;
  }

  public OrderStatistics statistics() {
    return db.queryForObject(
        """
        select count(*), coalesce(sum(sale_total), 0),
               count(case when state_label = '담당자 확인대기' then 1 end),
               count(case when state_label = '최종 확정' then 1 end),
               coalesce(sum(sale_total - discount_total), 0)
        from request_order
        """,
        (rs, n) ->
            new OrderStatistics(
                rs.getLong(1), rs.getLong(2), rs.getLong(3), rs.getLong(4), rs.getLong(5)));
  }

  public List<Map<String, Object>> list(Map<String, String> q, boolean readQuote, boolean readReceipt) {
    StringBuilder sql =
        new StringBuilder(
            "select"
                + " id,order_no,channel,org,contact,received,state_label,sale_total,discount_total,assignee");
    String work = q.getOrDefault("work", "");
    if (work.equals("payments")) {
      sql.append(", p.file_name as proof_filename from request_order"
          + " left join order_payment p on p.order_id=request_order.id"
          + " where quote_issued is not null and (state_label <> '최종 확정' or p.order_id is not null)");
    } else {
      if (work.isEmpty() && readQuote)
        sql.append(", case when quote_issued is not null or exists (select 1 from confirmed_order_export e"
            + " where e.order_id=request_order.id) then 1 else 0 end as quote_available");
      if (work.isEmpty() && readReceipt)
        sql.append(", case when exists (select 1 from order_payment p where p.order_id=request_order.id)"
            + " then 1 else 0 end as receipt_available");
      sql.append(" from request_order where 1=1");
      if (work.equals("purchases")) sql.append(" and state_label in ('결제완료','최종 확정')");
    }
    var args = new ArrayList<Object>();
    for (String f : List.of("org", "order_no", "channel", "state_label", "assignee"))
      if (!q.getOrDefault(f, "").isBlank()) {
        String value = q.get(f).strip();
        if (f.equals("order_no") && value.matches("N[0-9]{4}-[0-9]{5}")) {
          sql.append(" and order_no = ?");
          args.add(value);
        } else {
          sql.append(" and " + f + " like ?");
          args.add("%" + value + "%");
        }
      }
    for (String f : List.of("from", "to"))
      if (!q.getOrDefault(f, "").isBlank()) {
        var day = java.time.LocalDate.parse(q.get(f));
        boolean start = f.equals("from");
        sql.append(start ? " and received>=?" : " and received<?");
        args.add(
            (start ? day : day.plusDays(1))
                .atStartOfDay(java.time.ZoneId.of("Asia/Seoul"))
                .toInstant()
                .toString());
      }
    return db.queryForList(sql + " order by received desc", args.toArray());
  }

  public int nextSerial(int year) {
    db.update(
        """
        insert into institution_order_counter(order_year,last_serial) values (?,1)
        on duplicate key update last_serial=last_serial+1
        """,
        year);
    return db.queryForObject(
        "select last_serial from institution_order_counter where order_year=?",
        Integer.class,
        year);
  }

  private static final String INSTITUTION_CONTACT =
      "trim(org) = ? and regexp_replace(phone, '[^0-9]', '') = ?";

  public Optional<String> findForInquiry(String orderNo, String org, String phone) {
    return db.queryForList("select id from request_order where order_no=? and " + INSTITUTION_CONTACT,
        String.class, orderNo, org, phone).stream().findFirst();
  }

  public List<Map<String, Object>> status(String org, String phone) {
    return db.queryForList(
        "select order_no, received, state_label from request_order where " + INSTITUTION_CONTACT
            + " order by received desc, order_no desc",
        org,
        phone);
  }

  public Optional<Map<String, Object>> receipt(String id, String scope) {
    return db
        .queryForList(
            "select order_no,received,state_label,sale_total,discount_total from request_order"
                + " where scope_id=? and id=?",
            scope,
            id)
        .stream()
        .findFirst();
  }
}
