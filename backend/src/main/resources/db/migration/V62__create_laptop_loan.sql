-- 부서 공용 노트북과 대여 기록 (예전 엑셀 노트북 관리 대장)
CREATE TABLE laptop (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  memo VARCHAR(200),
  sort_order INT NOT NULL
);

INSERT INTO laptop (name, memo, sort_order) VALUES
  ('갤럭시북 (15.6", 블랙 가방)', '23-7-11-2-2', 0),
  ('그램 1 (17", 네이비 가방)', '23-7-11-2-1', 1),
  ('그램 2 (17", 아이보리 가방)', '리모컨 포인터 보관', 2);

CREATE TABLE laptop_loan (
  id BIGSERIAL PRIMARY KEY,
  laptop_id BIGINT NOT NULL REFERENCES laptop (id),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  purpose VARCHAR(200) NOT NULL,
  organization VARCHAR(100),
  member_id BIGINT REFERENCES member (id),
  returned_on DATE,
  note VARCHAR(500),
  created_by BIGINT REFERENCES member (id),
  created_at TIMESTAMPTZ NOT NULL,
  CONSTRAINT laptop_loan_period CHECK (ends_at > starts_at)
);

-- 기간별 목록과 같은 노트북 시간 겹침 확인용
CREATE INDEX laptop_loan_starts_at ON laptop_loan (starts_at DESC);
CREATE INDEX laptop_loan_laptop_period ON laptop_loan (laptop_id, starts_at, ends_at);
