package dev.jkchappy.portal;

import dev.jkchappy.portal.audit.JpaAuditingConfig;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

// 테스트용 PostgreSQL 컨테이너와 JPA Auditing 설정 (Repository 테스트에서 @Import)
@TestConfiguration(proxyBeanMethods = false)
@Import(JpaAuditingConfig.class)
public class TestcontainersConfig {

  @Bean
  @ServiceConnection
  PostgreSQLContainer postgresContainer() {
    return new PostgreSQLContainer(DockerImageName.parse("postgres:17"));
  }
}
