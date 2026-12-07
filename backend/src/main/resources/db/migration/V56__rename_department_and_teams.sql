-- 조직 이름 변경: 부서 개발팀 → 콘텐츠사업부, 팀 개발팀·기획팀·운영팀 → 문화컨텐츠개발팀·문화컨텐츠기획팀·문화컨텐츠운영팀
-- 팀 이름은 팀원 소속, 프로젝트·링크의 팀 범위, 외부 연락처 등록팀에 저장돼 있어 모두 함께 바꿈
UPDATE member SET department = '콘텐츠사업부' WHERE department = '개발팀';

UPDATE member SET team = CASE team
  WHEN '개발팀' THEN '문화컨텐츠개발팀' WHEN '기획팀' THEN '문화컨텐츠기획팀' WHEN '운영팀' THEN '문화컨텐츠운영팀' END
WHERE team IN ('개발팀', '기획팀', '운영팀');

UPDATE space SET team = CASE team
  WHEN '개발팀' THEN '문화컨텐츠개발팀' WHEN '기획팀' THEN '문화컨텐츠기획팀' WHEN '운영팀' THEN '문화컨텐츠운영팀' END
WHERE team IN ('개발팀', '기획팀', '운영팀');

UPDATE sidebar_link SET team = CASE team
  WHEN '개발팀' THEN '문화컨텐츠개발팀' WHEN '기획팀' THEN '문화컨텐츠기획팀' WHEN '운영팀' THEN '문화컨텐츠운영팀' END
WHERE team IN ('개발팀', '기획팀', '운영팀');

UPDATE external_contact SET registration_team = CASE registration_team
  WHEN '개발팀' THEN '문화컨텐츠개발팀' WHEN '기획팀' THEN '문화컨텐츠기획팀' WHEN '운영팀' THEN '문화컨텐츠운영팀' END
WHERE registration_team IN ('개발팀', '기획팀', '운영팀');
