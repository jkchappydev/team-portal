-- 팀 아래 하위 팀 (예: 문화컨텐츠개발팀 › 문화플랫폼사업팀·Ebook개발사업팀), 소속 표시에만 쓰고 팀 스페이스는 팀 단위
ALTER TABLE member ADD COLUMN sub_team VARCHAR(50);
