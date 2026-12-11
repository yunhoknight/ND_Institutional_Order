package demo.service;

import demo.model.OrderRequest;

import demo.model.Problem;

import demo.model.SessionIdentity;

import static org.junit.jupiter.api.Assertions.*;

import java.io.*;
import java.util.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import demo.model.Upload;
import org.springframework.core.io.ByteArrayResource;

@SpringBootTest(
    properties = {"spring.datasource.url=jdbc:h2:mem:policy;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "demo.postal-index=${java.io.tmpdir}/namdo-policy-test-missing-postal.sqlite"})
class PolicyTest {
  @Autowired Catalog cat;
  @Autowired Intake intake;
  @Autowired Common c;
  final SessionIdentity staff = new SessionIdentity("policy-test", "manager", 1);

  Map<?, ?> preview(java.util.function.Consumer<org.apache.poi.ss.usermodel.Sheet> change)
      throws Exception {
    try (var w = new XSSFWorkbook(new ByteArrayInputStream(Sheets.example("normal")));
        var out = new ByteArrayOutputStream()) {
      change.accept(w.getSheetAt(0));
      w.write(out);
      var file = new Upload("normal.xlsx", out.size(), new ByteArrayResource(out.toByteArray()));
      return (Map<?, ?>) cat.preview(file, staff);
    }
  }

  @Test
  void identifiesBothNumbersInNamdoLinksAndSupportsDemoAliases() {
    String url = "https://www.jnmall.kr/product/";
    assertEquals("1-55", Sheets.link(url + "1-55"));
    assertEquals("1-35778", Sheets.link(url + "1-35778/?utm_source=mail"));
    assertEquals(Sheets.link(url + "1-55"), Sheets.link("https://market.example/product?id=1-55"));
    assertThrows(Problem.class, () -> Sheets.link(url + "1"));
    assertThrows(Problem.class, () -> Sheets.link(url + "1-55?id=35778"));
    assertThrows(Problem.class, () -> Sheets.link("https://other.example/product/1-55"));
  }

  @Test
  void badCellsAndHeadersAreNeverPublished() throws Exception {
    for (int i = 0; i < 5; i++) {
      final int n = i;
      var p =
          preview(
              sheet -> {
                var r = sheet.getRow(2);
                switch (n) {
                  case 0 -> r.getCell(4).setCellValue("01");
                  case 1 -> sheet.getRow(0).getCell(7).setCellValue("다른열");
                  case 2 -> r.getCell(7).setCellValue("15001");
                  case 3 -> r.getCell(7).setCellFormula("1+2");
                  case 4 -> r.getCell(7).setCellValue("0");
                }
              });
      assertFalse(((List<?>) p.get("errors")).isEmpty());
      assertEquals(
          422, assertThrows(Problem.class, () -> cat.publish((String) p.get("id"), staff)).status);
    }
  }

  @Test
  void scopePaymentAndSaleStatus() throws Exception {
    var p =
        preview(
            sheet -> {
              sheet.getRow(1).getCell(12).setCellValue("10");
              sheet.getRow(2).getCell(9).setCellValue("품절");
              sheet.getRow(3).getCell(9).setCellValue("중지");
            });
    assertTrue(((List<?>) p.get("errors")).isEmpty());
    cat.publish((String) p.get("id"), staff);
    long rev = ((Number) c.active(false).get("revision")).longValue();
    var d = new OrderRequest.Address("가상", "01000000000", "00123", "가상 주소", "", "");
    var a = new OrderRequest.Line("a", "https://market.example/product?id=A", "01", 7, rev, d);
    for (String pay : List.of("법인카드", "신용카드", "계좌이체", "기타")) {
      var b = new OrderRequest.Buyer("기관", "주문자", "01000000000", pay, "기타 설명", "", "", "");
      assertTrue(
          intake
              .submit(new OrderRequest(b, List.of(a)), Common.id(), staff.scope())
              .created());
      for (var bad :
          List.of(
              new OrderRequest.Line("b", a.link(), "01", 4, rev, d),
              new OrderRequest.Line("b", a.link(), "02", 1, rev, d),
              new OrderRequest.Line("b", "https://market.example/product?id=B", "BASE", 1, rev, d))) {
        assertEquals(
            422,
            assertThrows(
                    Problem.class, () -> intake.validate(new OrderRequest(b, List.of(a, bad))))
                .status);
      }
    }
  }
}
