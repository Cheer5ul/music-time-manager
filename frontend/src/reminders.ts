import { useEffect, useState } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { Preferences } from "@capacitor/preferences";
import i18n from "./i18n";
import { useMyTasksQuery, usePersonalQuery } from "./api/hooks";
import type { Task } from "./types";
import { plannedReminders, reminderOffsets } from "./reminder-plan";

/**
 * Task reminders in the mobile app. The phone schedules them itself, so they fire even while the free-tier
 * backend sleeps. The lead time lives on the phone: only the app shows reminders, the site has nothing to sync.
 */

export const isNativeApp = Capacitor.isNativePlatform();
export const REMINDER_CHOICES = [0, 10, 30, 60, 1440] as const;
const MINUTES_KEY = "reminder_minutes";
const DEFAULT_MINUTES = 30;
const SNOOZE_MINUTES = 5;
const CHANNEL = "reminders";

interface NativeReminder {
  id: number;
  title: string;
  body: string;
  at: number;
}
/** Native side: frontend/android/app/src/main/java/app/trackflow/studio/Reminders.java. Its buttons work without opening the app. */
const TaskReminders = registerPlugin<{
  schedule(options: { items: NativeReminder[]; openIds: number[]; snoozeLabel: string; dismissLabel: string }): Promise<void>;
  clear(): Promise<void>;
}>("TaskReminders");
const CHANGED = "reminder-minutes-changed";

export async function getReminderMinutes() {
  const { value } = await Preferences.get({ key: MINUTES_KEY });
  return value === null ? DEFAULT_MINUTES : Number(value);
}

export async function setReminderMinutes(minutes: number) {
  await Preferences.set({ key: MINUTES_KEY, value: String(minutes) });
  window.dispatchEvent(new Event(CHANGED));
}

export function useReminderMinutes() {
  const [minutes, setMinutes] = useState<number | null>(null);
  useEffect(() => {
    const load = () => void getReminderMinutes().then(setMinutes);
    load();
    window.addEventListener(CHANGED, load);
    return () => window.removeEventListener(CHANGED, load);
  }, []);
  return minutes;
}

/** "10 мин", "1 ч", "1 дн." */
export function leadTimeLabel(minutes: number) {
  if (minutes >= 1440) return i18n.t("reminders.days", { count: minutes / 1440 });
  if (minutes >= 60) return i18n.t("reminders.hours", { count: minutes / 60 });
  return i18n.t("reminders.minutes", { count: minutes });
}

/** Stable 28-bit id per task reminder (native code multiplies it by 4 for its alarm request codes). */
function notificationId(taskId: string, minutes: number) {
  let hash = 0;
  for (const char of `${taskId}:${minutes}`) hash = (Math.imul(31, hash) + char.charCodeAt(0)) | 0;
  return hash & 0x0fffffff;
}

/** Title: the task (Android cuts a long one with "…"). Body: project first, then when; personal tasks skip the project. */
function toNativeReminder(task: Task, at: number, minutes: number, personalId?: string): NativeReminder {
  const time = new Date(task.dueDate).toLocaleTimeString(i18n.language, { hour: "2-digit", minute: "2-digit" });
  const when =
    minutes === 0
      ? i18n.t("reminders.bodyNow", { time })
      : i18n.t("reminders.body", { lead: leadTimeLabel(minutes), time });
  const project = task.groupName && task.groupId !== personalId ? task.groupName : null;
  return {
    id: notificationId(task.id, minutes),
    title: task.title || i18n.t("task.noTitle"),
    body: project ? `${project} · ${when}` : when,
    at,
  };
}

async function ensureSetUp() {
  let permission = await LocalNotifications.checkPermissions();
  if (permission.display === "prompt" || permission.display === "prompt-with-rationale")
    permission = await LocalNotifications.requestPermissions();
  if (permission.display !== "granted") return false;
  // Importance 5: pops up over other apps with sound, lights up the lock screen.
  await LocalNotifications.createChannel({ id: CHANNEL, name: i18n.t("reminders.channel"), importance: 5, vibration: true });
  return true;
}

/** On sign-out: task titles must not keep popping up under the next account. */
export async function clearReminders() {
  if (isNativeApp) await TaskReminders.clear();
}

async function reschedule(tasks: Task[], minutes: number, personalId?: string) {
  if (!(await ensureSetUp())) return;
  await TaskReminders.schedule({
    items: plannedReminders(tasks, minutes, Date.now()).map((r) => toNativeReminder(r.task, r.at, r.minutes, personalId)),
    // A snoozed reminder stays until its task is done, deleted or unassigned.
    openIds: tasks
      .filter((task) => task.status !== "Done")
      .flatMap((task) => reminderOffsets(task, minutes).map((m) => notificationId(task.id, m))),
    snoozeLabel: i18n.t("reminders.snooze", { count: SNOOZE_MINUTES }),
    dismissLabel: i18n.t("reminders.dismiss"),
  });
}

/**
 * Keeps the phone's reminders in step with my assigned tasks: every refetch (live events included) reschedules.
 * signedOut clears them; a server that is asleep or offline does not, since reminders must work without it.
 */
export function useTaskReminders(enabled: boolean, signedOut: boolean) {
  const active = enabled && isNativeApp;
  const tasks = useMyTasksQuery(true, active);
  const minutes = useReminderMinutes();
  const personalId = usePersonalQuery().data?.groupId;

  useEffect(() => {
    if (signedOut) void clearReminders().catch(() => undefined);
  }, [signedOut]);

  useEffect(() => {
    if (!active || !tasks.data || minutes === null) return;
    void reschedule(tasks.data, minutes, personalId).catch(() => undefined);
  }, [active, tasks.data, minutes, personalId]);
}

/** Android 14+ blocks exact alarms by default; without them a reminder may come a few minutes late. */
export async function exactAlarmsAllowed() {
  if (Capacitor.getPlatform() !== "android") return true;
  return (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === "granted";
}

export const openExactAlarmSettings = () => LocalNotifications.changeExactNotificationSetting();
