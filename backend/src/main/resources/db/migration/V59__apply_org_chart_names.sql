-- 조직도에 맞춰 이름 변경: 부서 콘텐츠사업부 → 문화콘텐츠사업부
-- 팀 문화컨텐츠개발팀·기획팀·운영팀 → 개발팀·기획부·운영부 (팀 이름을 저장한 곳 모두), 운영부·기획부 아래 소속 추가
UPDATE member SET department = '문화콘텐츠사업부' WHERE department = '콘텐츠사업부';

CREATE TEMP TABLE team_rename (old_name VARCHAR(50), new_name VARCHAR(50)) ON COMMIT DROP;
INSERT INTO team_rename VALUES
  ('문화컨텐츠개발팀', '개발팀'),
  ('문화컨텐츠기획팀', '문화콘텐츠기획부'),
  ('문화컨텐츠운영팀', '문화콘텐츠운영부');

UPDATE team t SET name = r.new_name FROM team_rename r WHERE t.name = r.old_name;
UPDATE member m SET team = r.new_name FROM team_rename r WHERE m.team = r.old_name;
UPDATE space s SET team = r.new_name FROM team_rename r WHERE s.team = r.old_name;
UPDATE sidebar_link l SET team = r.new_name FROM team_rename r WHERE l.team = r.old_name;
UPDATE external_contact c SET registration_team = r.new_name FROM team_rename r WHERE c.registration_team = r.old_name;

-- 운영부·기획부 소속 (이미 있으면 그대로)
INSERT INTO sub_team (team_id, name, sort_order)
SELECT t.id, s.name, s.sort_order
FROM team t
JOIN (VALUES
  ('문화콘텐츠운영부', '문화콘텐츠운영1팀', 0),
  ('문화콘텐츠운영부', '문화콘텐츠운영2팀', 1),
  ('문화콘텐츠운영부', '문화콘텐츠운영3팀', 2),
  ('문화콘텐츠운영부', '문화콘텐츠운영지원팀', 3),
  ('문화콘텐츠기획부', '문화콘텐츠기획1팀', 0),
  ('문화콘텐츠기획부', '문화콘텐츠기획2팀', 1),
  ('문화콘텐츠기획부', '문화시스템기획팀', 2)
) AS s(team_name, name, sort_order) ON s.team_name = t.name
ON CONFLICT (team_id, name) DO NOTHING;

-- 조직도 순서: 개발부, 운영부, 기획부 (그 밖에 직접 추가한 팀은 뒤)
UPDATE team SET sort_order = CASE name
  WHEN '개발팀' THEN 0 WHEN '문화콘텐츠운영부' THEN 1 WHEN '문화콘텐츠기획부' THEN 2 ELSE sort_order + 3 END;
