-- 팀원의 부서 아래 팀 (부서 - 팀 구조, 기존 팀원은 비워 둠)
ALTER TABLE member ADD COLUMN team VARCHAR(50);
