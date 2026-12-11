package demo.service;

import demo.App;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;

class H2DemoRestartTest {
  @Test
  void keepsPublishedPricesAndOrderAfterRestart(@TempDir Path dir) {
    String number;
    try (var app = start(dir)) {
      var common = app.getBean(Common.class);
      number = common.db.queryForObject("select order_no from request_order", String.class);
      assertEquals(106000L, common.db.queryForObject("select discount_total from request_order", Long.class));
      assertEquals(3, common.db.queryForObject("select count(*) from allocation", Integer.class));
      var catalog = app.getBean(Catalog.class);
      var preview = catalog.previewBytes(changedWorkbook(), java.util.Map.of(), "가상 담당자");
      new org.springframework.transaction.support.TransactionTemplate(
          app.getBean(org.springframework.transaction.PlatformTransactionManager.class))
          .executeWithoutResult(tx -> catalog.publishBatch((String) preview.get("id"), "가상 담당자"));
    }
    try (var app = start(dir)) {
      var common = app.getBean(Common.class);
      assertEquals(number, common.db.queryForObject("select order_no from request_order", String.class));
      var active = common.active(false);
      assertEquals(2L, active.get("revision"));
      assertEquals(9500, app.getBean(Catalog.class).offers(active.get("batch_id")).get(0).path("할인단가").asInt());
    }
  }

  private byte[] changedWorkbook() {
    try { return Sheets.example("changed"); }
    catch (java.io.IOException e) { throw new java.io.UncheckedIOException(e); }
  }

  private ConfigurableApplicationContext start(Path dir) {
    return new SpringApplicationBuilder(App.class).web(WebApplicationType.NONE).profiles("h2-demo")
        .run("--spring.datasource.url=jdbc:h2:file:" + dir.resolve("intake")
            + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE");
  }
}
