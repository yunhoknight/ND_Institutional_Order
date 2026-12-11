package demo.model;

public final class Support {
  private Support() {}

  public record Message(String title, String body) {}

  public record Inquiry(String org, String phone, String orderNo, String title, String body) {}

  public record Lookup(String code, String phone) {}

  public record ContactLookup(String org, String phone, Long before) {}

  public record Answer(String body) {}
}
