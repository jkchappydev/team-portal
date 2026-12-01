// 서버 지표 이름별 작은 선 아이콘 (lucide server·cpu·memory-stick·hard-drive 모양)
const METRIC_ICONS: [string, string][] = [
  ["서버", "M4 2h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM4 14h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2zM6 6h.01M6 18h.01"],
  ["CPU", "M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 9h6v6H9zM15 2v2M15 20v2M2 15h2M2 9h2M20 15h2M20 9h2M9 2v2M9 20v2"],
  ["MEMORY", "M6 19v-3M10 19v-3M14 19v-3M18 19v-3M8 11V9M16 11V9M12 11V9M2 15h20M2 7a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v1.1a2 2 0 0 0 0 3.837V17a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-5.1a2 2 0 0 0 0-3.837Z"],
  ["DISK", "M22 12H2M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11zM6 16h.01M10 16h.01"],
];

// 이름 앞부분(CPU·MEMORY·DISK·서버)으로 아이콘을 고름, "DISK (C:)"도 디스크 아이콘
export function MetricIcon({ label }: { label: string }) {
  const d = METRIC_ICONS.find(([name]) => label.startsWith(name))?.[1];
  if (!d) return null;
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth={2}
      strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

// 사용률 칸: 테두리 상자 안에 왼쪽 이름·오른쪽 퍼센트, 아래 얇은 막대 (값이 바뀌면 막대가 부드럽게 늘고 줄어듦)
// 막대는 평소 파랑, 높아지면 주황·빨강으로 바꿔 여유가 없는 자원을 바로 알아보게 함

// 이 값 이상이면 주의(주황), 위험(빨강)
const WARN_PERCENT = 80;
const DANGER_PERCENT = 90;

export interface ServerGaugeProps {
  label: string;
  // 측정 전이면 null (막대는 비우고 숫자는 -)
  percent: number | null;
  // 막대 아래 작은 설명 (예: 7.4GB / 15.4GB)
  detail?: string;
}

export function gaugeLevel(percent: number | null): "normal" | "warn" | "danger" {
  if (percent === null || percent < WARN_PERCENT) return "normal";
  return percent < DANGER_PERCENT ? "warn" : "danger";
}

export function ServerGauge({ label, percent, detail }: ServerGaugeProps) {
  const value = percent === null ? 0 : Math.max(0, Math.min(100, percent));

  return (
    <div className="server-gauge">
      <div className="server-gauge-head">
        <span className="server-gauge-label"><MetricIcon label={label} />{label}</span>
        <span className="server-gauge-value">{percent === null ? "-" : `${Math.round(value)}%`}</span>
      </div>
      <div
        className="server-gauge-track"
        role="meter"
        aria-label={`${label} 사용률`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent === null ? undefined : Math.round(value)}
      >
        <div className="server-gauge-bar" data-level={gaugeLevel(percent)} style={{ width: `${value}%` }} />
      </div>
      {detail && <div className="server-gauge-detail">{detail}</div>}
    </div>
  );
}
