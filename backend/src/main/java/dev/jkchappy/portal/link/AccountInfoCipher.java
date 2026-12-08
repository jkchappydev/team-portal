package dev.jkchappy.portal.link;

import dev.jkchappy.portal.common.BusinessException;
import dev.jkchappy.portal.common.ErrorCode;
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

// 링크 계정 정보 암호화·복호화 (AES-256-GCM, 키는 DB가 아닌 서버 환경변수에만 둠)
// 저장 형식: "v1:" + Base64(IV 12바이트 + 암호문·인증 태그)
@Component
public class AccountInfoCipher {

  static final String PREFIX = "v1:";
  private static final String ALGORITHM = "AES/GCM/NoPadding";
  private static final int IV_BYTES = 12;
  private static final int TAG_BITS = 128;

  private final SecretKeySpec key;
  private final SecureRandom random = new SecureRandom();

  // 키는 Base64로 적은 32바이트 (형식이 틀리면 앱이 뜨지 않게 해 평문 저장을 막음)
  public AccountInfoCipher(@Value("${app.link.secret-key}") String base64Key) {
    byte[] raw;
    try {
      raw = Base64.getDecoder().decode(base64Key.trim());
    } catch (IllegalArgumentException e) {
      throw new IllegalStateException("app.link.secret-key는 Base64 형식이어야 합니다.", e);
    }
    if (raw.length != 32) {
      throw new IllegalStateException("app.link.secret-key는 32바이트(AES-256) 키여야 합니다.");
    }
    this.key = new SecretKeySpec(raw, "AES");
  }

  public static boolean isEncrypted(String stored) {
    return stored != null && stored.startsWith(PREFIX);
  }

  // 평문 → 저장 값 (없으면 없음)
  public String encrypt(String plain) {
    if (plain == null) return null;
    try {
      byte[] iv = new byte[IV_BYTES];
      random.nextBytes(iv);
      Cipher cipher = Cipher.getInstance(ALGORITHM);
      cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, iv));
      byte[] encrypted = cipher.doFinal(plain.getBytes(StandardCharsets.UTF_8));
      byte[] joined = ByteBuffer.allocate(iv.length + encrypted.length).put(iv).put(encrypted).array();
      return PREFIX + Base64.getEncoder().encodeToString(joined);
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException("계정 정보를 암호화하지 못했습니다.", e);
    }
  }

  // 저장 값 → 평문 (전환 전에 남은 평문은 그대로 돌려줌)
  public String decrypt(String stored) {
    if (stored == null) return null;
    if (!isEncrypted(stored)) return stored;
    try {
      byte[] joined = Base64.getDecoder().decode(stored.substring(PREFIX.length()));
      Cipher cipher = Cipher.getInstance(ALGORITHM);
      cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, joined, 0, IV_BYTES));
      byte[] plain = cipher.doFinal(joined, IV_BYTES, joined.length - IV_BYTES);
      return new String(plain, StandardCharsets.UTF_8);
    } catch (GeneralSecurityException | IllegalArgumentException e) {
      // 키가 바뀌었거나 값이 손상된 경우
      throw new BusinessException(ErrorCode.INTERNAL_ERROR, "계정 정보를 읽지 못했습니다. 관리자에게 문의해 주세요.");
    }
  }
}
