package demo.model;

public class Problem extends RuntimeException {
  public final int status;
  public final String code;
  public final Object details;

  public Problem(int status, String code, Object details) {
    super(code);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
