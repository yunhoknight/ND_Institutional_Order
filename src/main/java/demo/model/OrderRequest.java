package demo.model;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.List;

public record OrderRequest(Buyer buyer, List<Line> rows) {
  public record Buyer(
      String org,
      String contact,
      String phone,
      String payment,
      String other,
      String email,
      String shipDate,
      String note) {}

  public record Address(
      String name, String phone, String zip, String address, String detail, String memo) {}

  @JsonIgnoreProperties(value = {"sale", "discount", "total"})
  public record Line(
      String id, String link, String option, int qty, long revision, Address delivery) {}
}
