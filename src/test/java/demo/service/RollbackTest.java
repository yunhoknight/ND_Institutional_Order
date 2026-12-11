package demo.service;

import demo.model.OrderRequest;

import demo.model.SessionIdentity;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import demo.model.Upload;
import org.springframework.core.io.ByteArrayResource;

@SpringBootTest(
    properties = "spring.datasource.url=jdbc:h2:mem:rollback;MODE=MySQL;DATABASE_TO_LOWER=TRUE")
class RollbackTest {
  @Autowired Intake intake;
  @Autowired Catalog catalog;
  @Autowired Common c;

  @Test
  void destinationFailureRevertsEntireReceipt() throws Exception {
    var session = new SessionIdentity("rollback-test", "manager", 1);
    byte[] bytes = Sheets.example("normal");
    var file = new Upload("normal.xlsx", bytes.length, new ByteArrayResource(bytes));
    var preview = (Map<?, ?>) catalog.preview(file, session);
    catalog.publish((String) preview.get("id"), session);
    var address = new OrderRequest.Address("가상 수령", "01000000000", "01234", "가상로", "", "");
    var line = new OrderRequest.Line("fail", "https://market.example/product?id=A", "01", 3, 1, address);
    var req =
        new OrderRequest(
            new OrderRequest.Buyer("기관", "담당", "01000000000", "법인카드", "", "", "", ""), List.of(line));
    c.db.execute(
        "alter table destination add constraint fixture_failure check(dest_key <> 'fail')");
    assertThrows(
        org.springframework.dao.DataIntegrityViolationException.class,
        () -> intake.submit(req, "rollback-key", session.scope()));
    for (String table :
        List.of(
            "request_order",
            "order_item",
            "destination",
            "allocation",
            "intake_row",
            "institution_order_counter",
            "submission_key"))
      assertEquals(0, c.db.queryForObject("select count(*) from " + table, Integer.class));
    c.db.execute("alter table destination drop constraint fixture_failure");
    assertTrue(intake.submit(req, "rollback-key", session.scope()).created());
  }
}
