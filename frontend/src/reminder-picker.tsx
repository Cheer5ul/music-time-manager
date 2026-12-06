import { useTranslation } from "react-i18next";
import { Bell } from "lucide-react";
import { cn } from "./lib";
import { leadTimeLabel, useReminderMinutes } from "./reminders";

/** Minutes before the task; 0 is "when it starts". */
const CHOICES = [0, 10, 30, 60, 1440];
const MAX_REMINDERS = 5;

export function reminderLabel(minutes: number, t: (key: string) => string) {
  return minutes === 0 ? t("reminders.atStart") : leadTimeLabel(minutes);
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
  const choices = [...CHOICES, ...value.filter((m) => !CHOICES.includes(m))].sort((a, b) => a - b);
  const toggle = (m: number) =>
    onChange(value.includes(m) ? value.filter((x) => x !== m) : value.length < MAX_REMINDERS ? [...value, m] : value);
  return (
    <div>
      <p className="mb-1.5 flex items-center gap-1.5 text-sm font-medium">
        <Bell size={14} className="text-stone-400" /> {t("reminders.label")}
      </p>
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("reminders.label")}>
        {choices.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => toggle(m)}
            aria-pressed={value.includes(m)}
            className={cn(
              "rounded-full border px-2.5 py-0.5 text-xs transition",
              value.includes(m)
                ? "border-stone-900 bg-stone-900 text-white dark:border-white dark:bg-white dark:text-stone-900"
                : "border-stone-200 text-stone-500 hover:border-stone-300 dark:border-neutral-700 dark:text-neutral-400",
            )}
          >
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
