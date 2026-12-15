// 모든 테스트 공통 설정: jsdom에 없는 브라우저 API를 빈 함수로 채움
// Mantine Combobox는 목록을 연 뒤 타이머로 고른 항목을 scrollIntoView로 보이게 하므로, 없으면 테스트가 끝난 뒤 처리되지 않은 오류가 남음
if (typeof Element !== "undefined") {
  Element.prototype.scrollIntoView ??= () => {};
}
