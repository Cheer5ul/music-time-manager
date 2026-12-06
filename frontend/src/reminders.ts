import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Capacitor } from "@capacitor/core";
import { LocalNotifications, type LocalNotificationSchema } from "@capacitor/local-notifications";
import { Preferences } from "@capacitor/preferences";
import i18n from "./i18n";
import { useMyTasksQuery } from "./api/hooks";
import { updateTaskStatus } from "./api/tasks";
import type { Task } from "./types";
import { plannedReminders } from "./reminder-plan";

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
const ACTIONS = "task";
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

/** Stable 31-bit id per task, so rescheduling replaces the old notification. */
function notificationId(taskId: string) {
  let hash = 0;
  for (const char of taskId) hash = (Math.imul(31, hash) + char.charCodeAt(0)) | 0;
  return hash & 0x7fffffff;
}

function toNotification(task: Task, at: number, minutes: number): LocalNotificationSchema {
  const time = new Date(task.dueDate).toLocaleTimeString(i18n.language, { hour: "2-digit", minute: "2-digit" });
  const body = i18n.t("reminders.body", { lead: leadTimeLabel(minutes), time });
  return {
    id: notificationId(task.id),
    title: task.title ?? "",
    body,
    channelId: CHANNEL,
    actionTypeId: ACTIONS,
    schedule: { at: new Date(at), allowWhileIdle: true },
    extra: { taskId: task.id, groupId: task.groupId, title: task.title ?? "", body },
  };
}

async function ensureSetUp() {
  let permission = await LocalNotifications.checkPermissions();
  if (permission.display === "prompt" || permission.display === "prompt-with-rationale")
    permission = await LocalNotifications.requestPermissions();
  if (permission.display !== "granted") return false;
  // Importance 5: pops up over other apps with sound, lights up the lock screen.
  await LocalNotifications.createChannel({ id: CHANNEL, name: i18n.t("reminders.channel"), importance: 5, vibration: true });
  await LocalNotifications.registerActionTypes({
    types: [
      {
        id: ACTIONS,
        actions: [
          { id: "snooze", title: i18n.t("reminders.snooze", { count: SNOOZE_MINUTES }) },
          { id: "done", title: i18n.t("reminders.done") },
        ],
      },
    ],
  });
  return true;
}

async function cancelPending() {
  const pending = await LocalNotifications.getPending();
  if (pending.notifications.length)
    await LocalNotifications.cancel({ notifications: pending.notifications.map(({ id }) => ({ id })) });
}

/** On sign-out: task titles must not keep popping up, and "Done" must not act under the next account. */
export async function clearReminders() {
  if (!isNativeApp) return;
  await cancelPending();
  await LocalNotifications.removeAllDeliveredNotifications();
}

async function reschedule(tasks: Task[], minutes: number) {
  if (!(await ensureSetUp())) return;
  await cancelPending();
  const planned = plannedReminders(tasks, minutes, Date.now());
  if (planned.length)
    await LocalNotifications.schedule({
      notifications: planned.map(({ task, at }) => toNotification(task, at, minutes)),
    });
}

/**
 * Keeps the phone's reminders in step with my assigned tasks: every refetch (live events included) reschedules.
 * signedOut clears them; a server that is asleep or offline does not, since reminders must work without it.
 */
export function useTaskReminders(enabled: boolean, signedOut: boolean) {
  const active = enabled && isNativeApp;
  const queryClient = useQueryClient();
  const tasks = useMyTasksQuery(true, active);
  const minutes = useReminderMinutes();

  useEffect(() => {
    if (signedOut) void clearReminders().catch(() => undefined);
  }, [signedOut]);

  useEffect(() => {
    if (!active || !tasks.data || minutes === null) return;
    void reschedule(tasks.data, minutes).catch(() => undefined);
  }, [active, tasks.data, minutes]);

  useEffect(() => {
    if (!active) return;
    const listener = LocalNotifications.addListener("localNotificationActionPerformed", async ({ actionId, notification }) => {
      const { taskId, groupId } = notification.extra ?? {};
      if (actionId === "snooze")
        await LocalNotifications.schedule({
          notifications: [{ ...notification, schedule: { at: new Date(Date.now() + SNOOZE_MINUTES * 60_000), allowWhileIdle: true } }],
        });
      if (actionId === "done" && taskId && groupId) {
        await updateTaskStatus(groupId, taskId, "Done");
        void queryClient.invalidateQueries({ queryKey: ["me", "tasks"] });
        void queryClient.invalidateQueries({ queryKey: ["groups", groupId] });
      }
    });
    return () => void listener.then((handle) => handle.remove());
  }, [active, queryClient]);
}

/** Android 14+ blocks exact alarms by default; without them a reminder may come a few minutes late. */
export async function exactAlarmsAllowed() {
  if (Capacitor.getPlatform() !== "android") return true;
  return (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === "granted";
}

export const openExactAlarmSettings = () => LocalNotifications.changeExactNotificationSetting();
