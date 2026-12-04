-- 프로젝트·링크는 팀끼리만 공유 (팀 없는 공통 항목을 없앰)
-- 팀 범위 도입 전에 만든 항목은 만든 사람의 팀으로, 만든 사람의 팀도 없으면 개발팀으로 옮김
UPDATE space s
SET team = COALESCE((SELECT m.team FROM member m WHERE m.id = s.created_by AND m.team IS NOT NULL AND m.team <> ''), '개발팀')
WHERE s.team IS NULL OR s.team = '';

UPDATE sidebar_link l
SET team = COALESCE((SELECT m.team FROM member m WHERE m.id = l.created_by AND m.team IS NOT NULL AND m.team <> ''), '개발팀')
WHERE l.team IS NULL OR l.team = '';
