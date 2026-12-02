"use client";

import { useUi } from "../ui-provider";

export type ScheduleInput = { opensAt: string; closesAt: string };

export function AuthoringSchedule({ value, onChange, closeLabel, disabled = false }: {
  value: ScheduleInput; onChange: (value: ScheduleInput) => void; closeLabel?: string; disabled?: boolean;
}) {
  const { t } = useUi();
  return <fieldset className="authoring-group" disabled={disabled}>
    <legend>{t("Lịch mở bài", "Availability")}</legend>
    <div className="authoring-grid">
      <label>{t("Mở từ", "Opens at")}<input className="input" type="datetime-local" value={value.opensAt}
        onChange={event => onChange({ ...value, opensAt: event.target.value })} /></label>
      <label>{closeLabel ?? t("Đóng lúc", "Closes at")}<input className="input" type="datetime-local" value={value.closesAt}
        onChange={event => onChange({ ...value, closesAt: event.target.value })} /></label>
    </div>
    <p className="text-sm text-ink-muted">{t("Giờ trên thiết bị. Có thể để trống từng mốc.", "Times use your device’s time zone. Each date is optional.")}</p>
  </fieldset>;
}
