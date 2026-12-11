package demo.service;

import demo.model.Problem;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
final class MailCredentialCipher {
  private final SecureRandom random = new SecureRandom();
  private final SecretKeySpec key;

  MailCredentialCipher(@Value("${NAMDO_MAIL_KEY:}") String encodedKey) {
    if (encodedKey.isBlank()) {
      key = null;
    } else {
      byte[] bytes = Base64.getDecoder().decode(encodedKey);
      if (bytes.length != 32) throw new IllegalArgumentException("NAMDO_MAIL_KEY must encode 32 bytes");
      key = new SecretKeySpec(bytes, "AES");
    }
  }

  boolean available() { return key != null; }

  String encrypt(String field, String value) {
    byte[] nonce = new byte[12];
    random.nextBytes(nonce);
    byte[] encrypted = transform(Cipher.ENCRYPT_MODE, field, nonce, value.getBytes(StandardCharsets.UTF_8));
    return "v1." + Base64.getEncoder().encodeToString(
        ByteBuffer.allocate(nonce.length + encrypted.length).put(nonce).put(encrypted).array());
  }

  String decrypt(String field, String envelope) {
    if (!envelope.startsWith("v1.")) throw new IllegalStateException("Unknown mail credential format");
    ByteBuffer data = ByteBuffer.wrap(Base64.getDecoder().decode(envelope.substring(3)));
    byte[] nonce = new byte[12];
    data.get(nonce);
    byte[] encrypted = new byte[data.remaining()];
    data.get(encrypted);
    return new String(transform(Cipher.DECRYPT_MODE, field, nonce, encrypted), StandardCharsets.UTF_8);
  }

  private byte[] transform(int mode, String field, byte[] nonce, byte[] data) {
    if (!available()) throw new Problem(503, "메일 인증정보 암호화 키가 설정되지 않았습니다", "");
    try {
      Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
      cipher.init(mode, key, new GCMParameterSpec(128, nonce));
      cipher.updateAAD(("mail-settings:v1:" + field).getBytes(StandardCharsets.UTF_8));
      return cipher.doFinal(data);
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException("메일 인증정보 암호화 키와 저장값을 확인하세요", e);
    }
  }
}
