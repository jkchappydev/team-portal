package dev.jkchappy.portal.document.property;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface DocumentPropertyRepository extends JpaRepository<DocumentProperty, Long> {

  // 페이지의 속성을 표시 순서로 (같은 순서면 먼저 만든 것부터)
  List<DocumentProperty> findByDocumentIdOrderBySortOrderAscIdAsc(Long documentId);

  // 페이지에 지정된 팀원 목록 비우기 (clearPeople 뒤 fillPeople로 다시 채움)
  @Modifying(flushAutomatically = true)
  @Query(value = "delete from document_person where document_id = :documentId", nativeQuery = true)
  void clearPeople(@Param("documentId") Long documentId);

  // 페이지의 사람 속성 값(팀원 id 쉼표 목록)으로 지정된 팀원 목록 채우기 (없는 팀원 id는 건너뜀)
  @Modifying(flushAutomatically = true)
  @Query(value = "insert into document_person (document_id, member_id) "
    + "select distinct p.document_id, m.id from document_property p "
    + "cross join lateral regexp_split_to_table(p.value, ',') as person(id) "
    + "join member m on cast(m.id as text) = trim(person.id) "
    + "where p.document_id = :documentId and p.type = 'PERSON' and p.value is not null "
    + "on conflict do nothing", nativeQuery = true)
  void fillPeople(@Param("documentId") Long documentId);
}
