package dev.jkchappy.portal.auth;

import java.time.Duration;
import org.springframework.beans.factory.support.BeanDefinitionBuilder;
import org.springframework.beans.factory.support.BeanDefinitionRegistryPostProcessor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.session.jdbc.JdbcIndexedSessionRepository;

@Configuration
public class SessionStoreConfig {

  private static final Duration ACCESS_WRITE_INTERVAL = Duration.ofMinutes(5);

  // 세션 필터가 쓰는 저장소를 쓰기를 줄인 저장소로 바꿈
  // SessionRepository를 일반 @Bean으로 만들면 Spring Boot가 JDBC 세션 자동 설정을 끄므로, 자동 설정이 끝난 뒤 등록
  @Bean
  static BeanDefinitionRegistryPostProcessor throttledSessionRepositoryRegistrar() {
    return registry -> registry.registerBeanDefinition("throttledSessionRepository",
      BeanDefinitionBuilder.genericBeanDefinition(ThrottledSessionRepository.class)
        .addConstructorArgReference("sessionRepository")
        .addConstructorArgValue(ACCESS_WRITE_INTERVAL)
        .setPrimary(true)
        .getBeanDefinition());
  }
}
