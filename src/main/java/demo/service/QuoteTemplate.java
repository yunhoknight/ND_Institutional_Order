package demo.service;

import demo.model.Problem;

import static demo.service.StaffAccess.Action.*;

import demo.model.SessionIdentity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.stereotype.Service;

@Service
public class QuoteTemplate {
  public record Supplier(
      int revision,
      String company,
      String registration,
      String representative,
      String address,
      String telephone,
      String email,
      String bankAccount) {}

  private final Common common;

  QuoteTemplate(Common common) {
    this.common = common;
  }

  Supplier current() {
    return common.db.queryForObject(
        "select revision,company,registration,representative,address,telephone,email,bank_account from"
            + " quote_supplier where id=1",
        (r, n) ->
            new Supplier(
                r.getInt("revision"),
                r.getString("company"),
                r.getString("registration"),
                r.getString("representative"),
                r.getString("address"),
                r.getString("telephone"),
                r.getString("email"), r.getString("bank_account")));
  }

  public Supplier read(SessionIdentity session) {
    common.require(session, ADMIN);
    return current();
  }

  private static String field(String raw, int limit, String label) {
    String value = raw == null ? "" : raw.strip();
    if (value.length() > limit || value.chars().anyMatch(Character::isISOControl))
      throw new Problem(422, label + " 입력값을 확인하세요", "");
    return value;
  }

  @Transactional
  public Supplier save(Supplier input, SessionIdentity session) {
    String actor = common.require(session, ADMIN);
    String company = field(input.company(), 120, "상호");
    if (company.isEmpty()) throw new Problem(422, "상호를 입력하세요", "");
    String registration = field(input.registration(), 12, "사업자등록번호");
    if (registration.matches("[0-9]{10}"))
      registration = registration.replaceFirst("([0-9]{3})([0-9]{2})([0-9]{5})", "$1-$2-$3");
    if (!registration.isEmpty() && !registration.matches("[0-9]{3}-[0-9]{2}-[0-9]{5}"))
      throw new Problem(422, "사업자등록번호는 숫자 10자리로 입력하세요", "");
    String email = field(input.email(), 200, "이메일");
    if (!email.isEmpty() && !email.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+"))
      throw new Problem(422, "이메일 형식을 확인하세요", "");
    int updated =
        common.db.update(
            "update quote_supplier set"
                + " company=?,registration=?,representative=?,address=?,telephone=?,email=?,bank_account=coalesce(?,bank_account),revision=revision+1"
                + " where id=1 and revision=?",
            company,
            registration,
            field(input.representative(), 80, "대표자"),
            field(input.address(), 250, "사업장소재지"),
            field(input.telephone(), 40, "전화번호"),
            email,
            input.bankAccount() == null ? null : field(input.bankAccount(), 120, "송금계좌번호"),
            input.revision());
    if (updated == 0) throw new Problem(409, "다른 관리자가 양식을 변경했습니다", "최신 값을 불러온 후 다시 저장하세요.");
    common.event("견적서 공급자 정보 변경", actor, "quote-template");
    return current();
  }
}
