package demo.service;

import static demo.service.StaffAccess.Action.*;

import demo.model.Problem;
import demo.model.SessionIdentity;
import demo.model.Support;
import demo.repository.OrderRepository;
import demo.repository.SupportRepository;
import java.security.SecureRandom;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SupportService {
  private static final SecureRandom RANDOM = new SecureRandom();
  private final SupportRepository repository;
  private final OrderRepository orders;
  private final Common common;

  public SupportService(SupportRepository repository, OrderRepository orders, Common common) {
    this.repository = repository;
    this.orders = orders;
    this.common = common;
  }

  public List<Map<String, Object>> notices(long before) {
    return repository.notices(before, 10);
  }

  private static void validateMessage(String title, String body) {
    Intake.required(title, 150, "제목");
    Intake.required(body, 4000, "내용");
  }

  @Transactional
  public void publish(Support.Message notice, SessionIdentity session) {
    String actor = common.require(session, ADMIN);
    validateMessage(notice.title(), notice.body());
    repository.publish(notice, actor, Common.now());
    common.event("공지사항 게시", actor, "");
  }

  @Transactional
  public Map<String, String> create(Support.Inquiry inquiry) {
    validateMessage(inquiry.title(), inquiry.body());
    Intake.required(inquiry.org(), 150, "기관명");
    Intake.phone(inquiry.phone(), "담당자 연락처");
    String phone = inquiry.phone().replaceAll("[^0-9]", "");
    String orderId = null;
    if (inquiry.orderNo() != null) {
      Intake.required(inquiry.orderNo(), 45, "주문번호");
      orderId =
          orders
              .findForInquiry(inquiry.orderNo(), inquiry.org().strip(), phone)
              .orElseThrow(() -> new Problem(404, "입력한 정보와 일치하는 주문이 없습니다", ""));
    }
    byte[] random = new byte[8];
    RANDOM.nextBytes(random);
    String code = HexFormat.of().withUpperCase().formatHex(random);
    repository.create(code, orderId, inquiry, phone, Common.now());
    return Map.of("code", code);
  }

  public Map<String, Object> lookup(Support.Lookup lookup) {
    Intake.required(lookup.code(), 30, "문의번호");
    Intake.phone(lookup.phone(), "담당자 연락처");
    return repository
        .lookup(
            lookup.code().strip().replace("-", "").toUpperCase(Locale.ROOT),
            lookup.phone().replaceAll("[^0-9]", ""))
        .stream()
        .findFirst()
        .orElseThrow(() -> new Problem(404, "문의번호와 연락처가 일치하는 문의가 없습니다", ""));
  }

  public List<Map<String, Object>> search(Support.ContactLookup lookup) {
    Intake.required(lookup.org(), 150, "기관명");
    Intake.phone(lookup.phone(), "담당자 연락처");
    return repository.search(lookup.org().strip(), lookup.phone().replaceAll("[^0-9]", ""),
        lookup.before() == null ? Long.MAX_VALUE : lookup.before(), 10);
  }

  public List<Map<String, Object>> inbox(long before, SessionIdentity session) {
    common.require(session, CREATE_ORDER);
    return repository.inbox(before, 10);
  }

  @Transactional
  public void answer(long id, Support.Answer answer, SessionIdentity session) {
    String actor = common.require(session, CREATE_ORDER);
    Intake.required(answer.body(), 4000, "답변 내용");
    if (!repository.answer(id, answer.body().strip(), actor, Common.now()))
      throw new Problem(409, "답변을 등록할 수 없습니다", "목록을 새로 조회하세요");
    common.event("1:1 문의 답변", actor, Long.toString(id));
  }
}
