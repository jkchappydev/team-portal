-- 맨 위 부서 이름 (한 행만, 관리자가 부서원 관리에서 수정)
CREATE TABLE department (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  name VARCHAR(100) NOT NULL
);
INSERT INTO department (id, name) VALUES (1, '문화콘텐츠사업부');
