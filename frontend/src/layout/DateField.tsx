import "dayjs/locale/ko";
import { DatePickerInput, DatesProvider } from "@mantine/dates";
import type { DatePickerInputProps } from "@mantine/dates";
import { dayLabel } from "./dateLabel";

// 날짜 고르기 공통 칸: 브라우저 기본 달력(색·재질을 바꿀 수 없음) 대신 Mantine 달력
// 값은 지금까지와 같은 "YYYY-MM-DD" 문자열, 비우면 null. 한국어·일요일 시작·토일 주말
// 다크 글래스 화면에서는 칸은 입력 공통 유리, 펼친 달력은 드롭다운 유리 재질 (index.css)
const DATES_SETTINGS = { locale: "ko", firstDayOfWeek: 0 as const, weekendDays: [0, 6] as (0 | 6)[] };

type DateFieldProps = Omit<DatePickerInputProps<"default">, "value" | "onChange" | "type" | "defaultValue"> & {
  value: string | null;
  onChange: (value: string | null) => void;
};

export function DateField({ value, onChange, ...rest }: DateFieldProps) {
  return (
    <DatesProvider settings={DATES_SETTINGS}>
      <DatePickerInput
        valueFormat="YYYY-MM-DD"
        monthLabelFormat="YYYY년 M월"
        yearLabelFormat="YYYY년"
        monthsListFormat="M월"
        highlightToday
        popoverProps={{ shadow: "md" }}
        getDayProps={(date) => ({ "aria-label": dayLabel(date) })}
        {...rest}
        value={value || null}
        onChange={(next) => onChange(next || null)}
      />
    </DatesProvider>
  );
}
