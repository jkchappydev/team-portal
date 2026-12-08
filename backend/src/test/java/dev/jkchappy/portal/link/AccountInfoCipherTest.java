package dev.jkchappy.portal.link;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.jkchappy.portal.common.BusinessException;
import java.util.Base64;
import org.junit.jupiter.api.Test;

class AccountInfoCipherTest {

  private static String key(int fill, int length) {
    byte[] raw = new byte[length];
    java.util.Arrays.fill(raw, (byte) fill);
    return Base64.getEncoder().encodeToString(raw);
  }

  private final AccountInfoCipher cipher = new AccountInfoCipher(key(1, 32));

  // 암호화한 값은 평문이 드러나지 않고 복호화하면 줄바꿈까지 그대로
  @Test
  void encrypt_thenDecrypt_returnsOriginal() {
    String stored = cipher.encrypt("아이디 admin\n비밀번호 p@ss");

    assertThat(stored).startsWith("v1:").doesNotContain("admin").doesNotContain("p@ss");
    assertThat(cipher.decrypt(stored)).isEqualTo("아이디 admin\n비밀번호 p@ss");
  }

  // 같은 내용도 매번 다른 값으로 저장 (값만 보고 같은 비밀번호인지 알 수 없게)
  @Test
  void encrypt_sameText_givesDifferentValues() {
    assertThat(cipher.encrypt("비밀번호 1234")).isNotEqualTo(cipher.encrypt("비밀번호 1234"));
  }

  // 없는 값은 없음, 전환 전 평문은 그대로 돌려줌
  @Test
  void nullAndLegacyPlainText_passThrough() {
    assertThat(cipher.encrypt(null)).isNull();
    assertThat(cipher.decrypt(null)).isNull();
    assertThat(cipher.decrypt("아이디 legacy")).isEqualTo("아이디 legacy");
  }

  // 다른 키로 만든 값이나 손상된 값은 읽지 못함
  @Test
  void decrypt_withOtherKeyOrBrokenValue_throws() {
    String stored = new AccountInfoCipher(key(2, 32)).encrypt("비밀번호 1234");

    assertThatThrownBy(() -> cipher.decrypt(stored)).isInstanceOf(BusinessException.class);
    assertThatThrownBy(() -> cipher.decrypt("v1:not-base64!")).isInstanceOf(BusinessException.class);
  }

  // 키가 32바이트 Base64가 아니면 앱이 뜨지 않음
  @Test
  void constructor_invalidKey_throws() {
    assertThatThrownBy(() -> new AccountInfoCipher(key(1, 16))).isInstanceOf(IllegalStateException.class);
    assertThatThrownBy(() -> new AccountInfoCipher("not base64!")).isInstanceOf(IllegalStateException.class);
  }
}
