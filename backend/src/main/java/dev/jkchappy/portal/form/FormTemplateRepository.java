package dev.jkchappy.portal.form;

import java.time.Instant;
import java.util.List;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface FormTemplateRepository extends JpaRepository<FormTemplate, Long> {

  // 보관함 목록: 휴지통에 없는 파일을 화면 표시 순서로 조회 (같은 순서면 먼저 올린 것부터)
  List<FormTemplate> findByDeletedAtIsNullOrderBySortOrderAscIdAsc();

  // 휴지통: 삭제한 파일을 최근 삭제순으로 조회
  List<FormTemplate> findByDeletedAtIsNotNullOrderByDeletedAtDesc();

  // 보관 기간이 지난 휴지통 파일, 오래된 것부터
  @Query("select f.id from FormTemplate f where f.deletedAt <= :cutoff order by f.deletedAt, f.id")
  List<Long> findExpiredTrashIds(@Param("cutoff") Instant cutoff, Limit limit);
}
