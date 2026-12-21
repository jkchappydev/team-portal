import { CheckCircleIcon } from "../monitoring/MonitorIcons";

// 완료 표시: 초록 체크 (색만으로 구분하지 않게 읽기 프로그램에는 "완료"로 알림)
export function FeedbackDoneMark() {
  return (
    <span className="feedback-done-mark" role="img" aria-label="완료" title="완료">
      <CheckCircleIcon size={18} />
    </span>
  );
}
