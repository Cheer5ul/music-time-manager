import type { Task } from "./types";

// iOS keeps at most 64 pending local notifications; stay under it on every platform.
export const MAX_SCHEDULED = 60;

/** The task's own reminders, or the user's default lead time for tasks without any (0 there means none). */
export const reminderOffsets = (task: Task, defaultMinutes: number) =>
  task.reminderMinutes ?? (defaultMinutes > 0 ? [defaultMinutes] : []);

/** Which reminders to schedule: open tasks, every offset whose time is still ahead, nearest first. */
export function plannedReminders(tasks: Task[], defaultMinutes: number, now: number) {
  return tasks
    .filter((task) => task.status !== "Done" && task.groupId)
    .flatMap((task) =>
      reminderOffsets(task, defaultMinutes).map((minutes) => ({
        task,
        minutes,
        at: new Date(task.dueDate).getTime() - minutes * 60_000,
      })),
    )
    .filter(({ at }) => at > now)
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX_SCHEDULED);
}
