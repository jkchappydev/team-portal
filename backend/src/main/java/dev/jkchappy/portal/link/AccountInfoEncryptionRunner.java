package dev.jkchappy.portal.link;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

// 앱이 뜰 때 암호화 전에 평문으로 저장된 계정 정보를 찾아 암호화 (이미 암호화된 값은 건드리지 않아 여러 번 떠도 안전)
@Slf4j
@Component
@RequiredArgsConstructor
public class AccountInfoEncryptionRunner implements ApplicationRunner {

  private final SidebarLinkService linkService;

  @Override
  public void run(ApplicationArguments args) {
    int count = linkService.encryptPlainAccountInfo();
    if (count > 0) log.info("평문으로 저장된 링크 계정 정보 {}건을 암호화했습니다.", count);
  }
}
