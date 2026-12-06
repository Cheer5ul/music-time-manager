import { useTranslation } from "react-i18next";
import { optionClass, optionGrid } from "./date-picker";
import { leadTimeLabel, useReminderMinutes } from "./reminders";

/** Minutes before the task; 0 is "when it starts". */
const CHOICES = [0, 10, 30, 60, 1440];
const MAX_REMINDERS = 5;

export function reminderLabel(minutes: number, t: (key: string, o?: Record<string, unknown>) => string) {
  return minutes === 0 ? t("reminders.atStart") : t("reminders.before", { time: leadTimeLabel(minutes) });
}

/** Reminders for a new task: the user's default lead time (Profile, in the app), 30 min until it is read. */
export function useDefaultReminders() {
  const minutes = useReminderMinutes();
  if (minutes === null) return [30];
  return minutes > 0 ? [minutes] : [];
}

/** Several reminders at once, like "a day before" + "30 min before". Fires in the mobile app. */
export function ReminderPicker({ value, onChange }: { value: number[]; onChange: (minutes: number[]) => void }) {
  const { t } = useTranslation();
  const choices = [...CHOICES, ...value.filter((m) => !CHOICES.includes(m))].sort((a, b) => b - a); // "a day before" first, "when it starts" last
  const toggle = (m: number) =>
    onChange(value.includes(m) ? value.filter((x) => x !== m) : value.length < MAX_REMINDERS ? [...value, m] : value);
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium">{t("reminders.label")}</span>
        <span className="text-xs text-stone-400 dark:text-neutral-500">{t("reminders.several")}</span>
      </div>
      <div className={optionGrid} role="group" aria-label={t("reminders.label")}>
        {choices.map((m) => (
          <button key={m} type="button" onClick={() => toggle(m)} aria-pressed={value.includes(m)} className={optionClass(value.includes(m))}>
            {reminderLabel(m, t)}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-xs text-stone-400 dark:text-neutral-500">
        {value.length ? t("reminders.hint") : t("reminders.none")}
      </p>
    </div>
  );
}
