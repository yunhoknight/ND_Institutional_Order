package demo.service;

import demo.model.OrderRequest;

import java.util.List;
import java.util.Map;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
@Profile("h2-demo & !mysql")
class H2DemoData implements ApplicationRunner {
  private final Common common;
  private final Catalog catalog;
  private final Intake intake;

  H2DemoData(Common common, Catalog catalog, Intake intake) {
    this.common = common;
    this.catalog = catalog;
    this.intake = intake;
  }

  @Override
  @Transactional(rollbackFor = Exception.class)
  public void run(ApplicationArguments args) throws Exception {
    var active = common.active(true);
    if (((Number) active.get("revision")).longValue() != 0
        || common.db.queryForObject("select count(*) from request_order", Long.class) != 0) {
      return;
    }

    var preview = catalog.previewBytes(Sheets.example("normal"), Map.of(), "가상 게시 담당자");
    catalog.publishBatch((String) preview.get("id"), "가상 게시 담당자");
    active = common.active(false);
    long revision = ((Number) active.get("revision")).longValue();
    var buyer = new OrderRequest.Buyer("가상 남도연수원", "가상 주문자", "01000000000", "법인카드",
        "", "", "", "H2 시연용 주문");
    var office = new OrderRequest.Address("가상 교육팀", "01000000000", "01234", "가상로 1", "교육실", "");
    var hall = new OrderRequest.Address("가상 운영팀", "01000000000", "01235", "가상로 2", "행사장", "");
    var rows = List.of(
        new OrderRequest.Line("1", "https://market.example/product?id=A", "01", 3, revision, office),
        new OrderRequest.Line("2", "https://market.example/product?id=A", "01", 7, revision, hall),
        new OrderRequest.Line("3", "https://market.example/product?id=B", "BASE", 2, revision, office));
    var request = new OrderRequest(buyer, rows);
    var draft = intake.prepare(request, active);
    intake.save("h2-demo-seed", "소비자", buyer, draft, revision, "initial-order", intake.digest(request));
  }
}
