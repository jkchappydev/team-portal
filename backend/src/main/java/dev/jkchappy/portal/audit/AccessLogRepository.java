package dev.jkchappy.portal.audit;

import java.time.Instant;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AccessLogRepository extends JpaRepository<AccessLog, Long>, JpaSpecificationExecutor<AccessLog> {

  // 보관 기간이 지난 기록 삭제 (삭제한 행 수)
  @Modifying(clearAutomatically = true)
  @Query("delete from AccessLog a where a.createdAt < :before")
  int deleteOlderThan(@Param("before") Instant before);
}
