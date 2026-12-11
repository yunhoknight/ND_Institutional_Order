package demo.repository;

import demo.model.Support;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class SupportRepository {
  private final JdbcTemplate db;

  public SupportRepository(JdbcTemplate db) {
    this.db = db;
  }

  public List<Map<String, Object>> notices(long before, int limit) {
    return db.queryForList(
        "select id,title,body,created_at from portal_notice where id < ? order by id desc limit ?",
        before,
        limit);
  }

  public void publish(Support.Message notice, String actor, String time) {
    db.update(
        "insert into portal_notice(title,body,created_by,created_at) values(?,?,?,?)",
        notice.title().strip(),
        notice.body().strip(),
        actor,
        time);
  }

  public void create(
      String code, String orderId, Support.Inquiry inquiry, String phone, String time) {
    db.update(
        "insert into support_inquiry(receipt_code,order_id,org,phone,title,body,created_at)"
            + " values(?,?,?,?,?,?,?)",
        code,
        orderId,
        inquiry.org().strip(),
        phone,
        inquiry.title().strip(),
        inquiry.body().strip(),
        time);
  }

  private static final String THREAD =
      "i.title,i.body,i.created_at,i.reply,i.replied_at,o.order_no";
  private static final String SOURCE =
      " from support_inquiry i left join request_order o on o.id=i.order_id ";

  public List<Map<String, Object>> lookup(String code, String phone) {
    return db.queryForList(
        "select " + THREAD + SOURCE + "where i.receipt_code=? and i.phone=?", code, phone);
  }

  public List<Map<String, Object>> search(String org, String phone, long before, int limit) {
    return db.queryForList(
        "select i.id," + THREAD + SOURCE
            + "where i.org=? and i.phone=? and i.id < ? order by i.id desc limit ?",
        org, phone, before, limit);
  }

  public List<Map<String, Object>> inbox(long before, int limit) {
    return db.queryForList(
        "select i.id,i.org,i.phone,i.order_id,"
            + THREAD
            + SOURCE
            + "where i.id < ? order by i.id desc limit ?",
        before,
        limit);
  }

  public boolean answer(long id, String reply, String actor, String time) {
    return db.update(
            "update support_inquiry set reply=?,replied_by=?,replied_at=? where id=? and reply is"
                + " null",
            reply,
            actor,
            time,
            id)
        == 1;
  }
}
