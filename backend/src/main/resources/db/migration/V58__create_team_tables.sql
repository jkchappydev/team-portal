-- 팀·소속(하위 팀)을 설정값 대신 화면에서 관리 (관리자가 추가·이름 변경·삭제·순서 변경)
-- 팀원·프로젝트·링크·외부 연락처는 지금처럼 팀 이름을 저장하고, 이름을 바꾸면 함께 바꿈
CREATE TABLE team (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE,
  sort_order INT NOT NULL
);

CREATE TABLE sub_team (
  id BIGSERIAL PRIMARY KEY,
  team_id BIGINT NOT NULL REFERENCES team (id) ON DELETE CASCADE,
  name VARCHAR(50) NOT NULL,
  sort_order INT NOT NULL,
  UNIQUE (team_id, name)
);

INSERT INTO team (name, sort_order) VALUES ('문화컨텐츠개발팀', 0), ('문화컨텐츠기획팀', 1), ('문화컨텐츠운영팀', 2);
INSERT INTO sub_team (team_id, name, sort_order)
SELECT id, '문화플랫폼사업팀', 0 FROM team WHERE name = '문화컨텐츠개발팀'
UNION ALL
SELECT id, 'Ebook개발사업팀', 1 FROM team WHERE name = '문화컨텐츠개발팀';
