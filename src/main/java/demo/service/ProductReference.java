package demo.service;

import static demo.service.StaffAccess.Action.*;

import demo.model.SessionIdentity;
import java.util.Map;
import org.springframework.stereotype.Service;

@Service
public class ProductReference {
  private final Common c;

  ProductReference(Common c) { this.c = c; }

  public Object search(String q, int after, SessionIdentity session) {
    c.require(session, CATALOG_EDIT);
    String term = q.strip();
    String filter = term.isEmpty() ? "" : " and (master_no=? or master_code=? or sub_no=? or sub_code=? or locate(?,product_name)>0)";
    Object[] args = term.isEmpty() ? new Object[]{after} : new Object[]{after,term,term,term,term,term};
    var rows = c.db.query("select source_row,payload from product_reference where source_row>?" + filter
        + " order by source_row limit 21", (rs,i) -> Map.of("row",rs.getInt(1),"data",c.read(rs.getString(2))), args);
    return Map.of("source", c.db.queryForList("select file_name,row_count from product_reference_source"),
        "rows", rows.subList(0, Math.min(rows.size(),20)), "more", rows.size()>20);
  }
}
