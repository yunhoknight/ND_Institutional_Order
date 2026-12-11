package demo.service;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

class QuoteTest {
  @Test
  void printsSubProductOptionNumberFromTheOrderSnapshot() {
    var snapshot = new com.fasterxml.jackson.databind.ObjectMapper().createObjectNode();
    snapshot.put("상품코드", "CUSTOM").put("대표링크", "https://www.jnmall.kr/product/25146-34959")
        .put("옵션조합코드", "70577");
    assertEquals("25146-34959-70577", Quote.itemNumber(snapshot));
    snapshot.put("옵션조합코드", "BASE");
    assertEquals("25146-34959", Quote.itemNumber(snapshot));
    snapshot.remove("대표링크");
    snapshot.put("상품코드", "25146-34959").put("옵션조합코드", "70577");
    assertEquals("25146-34959-70577", Quote.itemNumber(snapshot));
    snapshot.put("상품코드", "LEGACY");
    assertEquals("LEGACY", Quote.itemNumber(snapshot));
  }

  @Test
  void reproducesReferenceTotalsAndExemptLines() {
    var product = Quote.line("189", "가상 체험상품", 5, 15000, "과세");
    var shipping = Quote.line("", "추가배송비", 1, 5000, "과세");
    assertEquals(68182, product.supply());
    assertEquals(6818, product.tax());
    assertEquals(4545, shipping.supply());
    assertEquals(455, shipping.tax());
    assertEquals(80000, product.gross() + shipping.gross());
    var exempt = Quote.line("001", "가상 나주배", 10, 9000, "면세");
    assertEquals(90000, exempt.supply());
    assertEquals(0, exempt.tax());
  }
}
