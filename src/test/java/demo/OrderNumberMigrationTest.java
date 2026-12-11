package demo;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

class OrderNumberMigrationTest {
  @Test
  void convertsReceiptsInSeoulCalendarOrderAndSeedsEachCounter() throws Exception {
    var ds = new DriverManagerDataSource("jdbc:h2:mem:number_migration;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1","sa","");
    Flyway.configure().dataSource(ds).target("13").load().migrate();
    var db = new JdbcTemplate(ds);
    var dates = List.of("2026-12-31T15:00:00.001Z", "2026-12-31T14:59:59Z", "2026-12-31T15:00:00Z");
    for (int i = 0; i < dates.size(); i++) {
      String id = "order-" + i;
      db.update("""
          insert into request_order(id,order_no,scope_id,channel,org,contact,phone,overview,received,state_label,sale_total,discount_total,revision)
          values(?,?,'scope','test','test','test','000','{}',?,'test',1000,900,1)
          """,id,"ND-"+id,dates.get(i));
      db.update("insert into submission_key values('scope',?,'digest',?)",id,
          "{\"id\":\"" + id + "\",\"number\":\"ND-" + id + "\",\"discount\":900}");
    }
    Flyway.configure().dataSource(ds).load().migrate();
    var numbers = db.queryForList("select order_no from request_order order by id",String.class);
    assertEquals(List.of("N2027-00002","N2026-00001","N2027-00001"), numbers);
    assertEquals(List.of(1,2),db.queryForList("select last_serial from institution_order_counter order by order_year",Integer.class));
    var mapper = new ObjectMapper();
    for (int i = 0; i < dates.size(); i++) {
      var json = mapper.readTree(db.queryForObject("select result_json from submission_key where token=?",String.class,"order-"+i));
      assertEquals(numbers.get(i),json.get("number").asText());
      assertEquals(900,json.get("discount").asInt());
    }
  }
}
