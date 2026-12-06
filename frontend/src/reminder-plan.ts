import type { Task } from "./types";

// iOS keeps at most 64 pending local notifications; stay under it on every platform.
export const MAX_SCHEDULED = 60;

/** Which reminders to schedule: open tasks whose reminder time is still ahead, nearest first. */
export function plannedReminders(tasks: Task[], minutes: number, now: number) {
  if (minutes <= 0) return [];
  return tasks
    .filter((task) => task.status !== "Done" && task.groupId)
    .map((task) => ({ task, at: new Date(task.dueDate).getTime() - minutes * 60_000 }))
    .filter(({ at }) => at > now)
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX_SCHEDULED);
}
