-- 페이지 사람 속성(담당자 등)에 지정된 팀원 (다른 팀원이 지정되면 그 팀 사이드바의 공유된 프로젝트에 보임, 속성 값이 바뀔 때마다 다시 만듦)
CREATE TABLE document_person (
  document_id BIGINT NOT NULL REFERENCES document(id) ON DELETE CASCADE,
  member_id   BIGINT NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  PRIMARY KEY (document_id, member_id)
);

-- 팀원 기준으로 지정된 페이지를 찾음
CREATE INDEX idx_document_person_member ON document_person (member_id);

-- 기존 사람 속성 값(팀원 id 쉼표 목록) 옮기기
INSERT INTO document_person (document_id, member_id)
SELECT DISTINCT p.document_id, m.id
FROM document_property p
CROSS JOIN LATERAL regexp_split_to_table(p.value, ',') AS person(id)
JOIN member m ON m.id::text = trim(person.id)
WHERE p.type = 'PERSON' AND p.value IS NOT NULL
ON CONFLICT DO NOTHING;
