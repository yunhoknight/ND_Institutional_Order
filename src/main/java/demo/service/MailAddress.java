package demo.service;

final class MailAddress {
  static String optional(String raw) {
    if (raw == null) return null;
    Intake.check(raw.chars().noneMatch(Character::isISOControl), "이메일 형식을 확인하세요");
    String email = raw.strip();
    if (email.isEmpty()) return null;
    String domainLabel = "[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?";
    String atom = "[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+";
    Intake.check(email.length() <= 254 && email.indexOf('@') <= 64
        && email.matches(atom + "(?:\\." + atom + ")*@" + domainLabel + "(?:\\." + domainLabel + ")+"),
        "이메일은 유효한 주소 한 개를 입력하세요");
    return email;
  }
}
