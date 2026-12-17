import { type ReactNode, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRightLeft, CalendarClock, Check, ChevronRight, Clock3, Disc3, ListTree, Lock, RotateCcw, UserX } from "lucide-react";
import { toast } from "sonner";
import { AvatarGroup, Card } from "./components";
import { useQueryClient } from "@tanstack/react-query";
import { GroupProvider, useGroupId, useMembersQuery, usePersonalQuery, useTaskStatusMutation } from "./api/hooks";
import { updateTaskStatus } from "./api/tasks";
import { useConfirm } from "./confirm";
import { cn, colorFor, dueLabel } from "./lib";
import { timeRange } from "./date-picker";
import type { Task, TaskStatus } from "./types";
import { RecreateTaskModal } from "./task-modals";
import { TaskDetailsModal } from "./task-details";
import { MoveStepModal } from "./release-pages";

export const statusKey: Record<TaskStatus, string> = {
  ToDo: "status.todo",
  InProgress: "status.inProgress",
  Done: "status.done",
};

export function StatusPill({ task }: { task: Task }) {
  const { t } = useTranslation();
  const tone = task.isOverdue
    ? "bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300"
    : task.status === "Done"
      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
      : task.status === "InProgress"
        ? "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
        : "bg-stone-100 text-stone-600 dark:bg-neutral-800 dark:text-neutral-300";
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium", tone)}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {task.isOverdue ? t("common.overdue") : t(statusKey[task.status])}
    </span>
  );
}

/** Beside the status: who the task is being handed to, or that nobody works on it. Project tasks only. */
export function HandoffBadge({ task, handoffTo }: { task: Task; handoffTo?: string | null }) {
  const { t } = useTranslation();
  if (task.status === "Done") return null;
  const name = handoffTo ?? task.handoffTo?.username;
  const base = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium";
  if (name)
    return (
      <span className={cn(base, "bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200")}>
        <ArrowRightLeft size={11} /> {t("handoff.badgeTo", { name })}
      </span>
    );
  if (!task.assignees?.length)
    return (
      <span className={cn(base, "bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300")}>
        <UserX size={11} /> {t("handoff.badgeFree")}
      </span>
    );
  return null;
}

type RowProps = {
  task: Task;
  showProject?: boolean;
  /** Row inside a joined release card: no own border, no release chip. */
  inRelease?: boolean;
  onOpen: (task: Task) => void;
  onRecreate: (task: Task) => void;
};

function TaskRowInner({ task, showProject, inRelease, onOpen, onRecreate }: RowProps) {
  const { t, i18n } = useTranslation();
  const mutation = useTaskStatusMutation();
  const members = useMembersQuery();
  const done = task.status === "Done";
  const subtasks = task.subtasks ?? [];
  const completed = subtasks.filter((s) => s.status === "Done").length;
  // Task lists carry names only; photos come from the project's member list.
  const assignees = (task.assignees ?? []).map((a) => ({
    ...a,
    avatarVersion: members.data?.find((m) => m.userId === a.id)?.avatarVersion,
  }));
  const personal = usePersonalQuery();
  const isPersonal = task.groupId != null && task.groupId === personal.data?.groupId;
  const groupId = useGroupId();
  const inPersonalList = task.groupId == null && groupId != null && groupId === personal.data?.groupId;
  const next: TaskStatus | null = task.status === "ToDo" ? "InProgress" : task.status === "InProgress" ? "Done" : null;
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const setStatus = async (status: TaskStatus) => {
    // Explicit question first (like logout), undo toast as a second safety net.
    if (status === "Done" && !(await confirm({ title: t("task.confirmDoneTitle"), text: task.title ?? undefined, confirmLabel: t("task.confirmDoneButton") })))
      return;
    const previous = task.status;
    // The row may already be gone (done tasks leave the list), so undo talks to the API directly.
    const undo = async () => {
      await updateTaskStatus(groupId, task.id, previous);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["groups", groupId, "tasks"] }),
        queryClient.invalidateQueries({ queryKey: ["me", "tasks"] }),
      ]);
    };
    mutation.mutate(
      { id: task.id, status },
      {
        // A stray click on "done" is one tap away from being undone.
        onSuccess: () =>
          status === "Done" &&
          toast.success(t("task.completedToast", { title: task.title }), {
            action: { label: t("task.undo"), onClick: () => void undo() },
            duration: 8000,
          }),
      },
    );
  };

  return (
    <motion.div layout initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.18 }}>
      <Card
        role="button"
        tabIndex={0}
        onClick={() => onOpen(task)}
        onKeyDown={(e) => e.key === "Enter" && onOpen(task)}
        className={cn(
          "group flex cursor-pointer items-start gap-3 px-4 py-3.5 transition hover:border-stone-300 hover:bg-stone-50/50 dark:hover:border-neutral-700 dark:hover:bg-neutral-800/30",
          inRelease && "rounded-none border-0 bg-transparent",
        )}
      >
        <button
          aria-label={done ? t("task.reopen") : t("status.complete")}
          title={done ? t("task.reopen") : t("status.complete")}
          disabled={mutation.isPending}
          onClick={(e) => {
            e.stopPropagation();
            void setStatus(done ? "ToDo" : "Done");
          }}
          className={cn(
            "mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 transition",
            done
              ? "border-emerald-500 bg-emerald-500 text-white hover:border-stone-400 hover:bg-stone-400"
              : "border-stone-300 text-transparent hover:border-emerald-500 hover:text-emerald-500 dark:border-neutral-600",
          )}
        >
          <Check size={12} strokeWidth={3} />
        </button>

        <div className="min-w-0 flex-1">
          <p className={cn("break-words font-medium leading-snug", done && "text-stone-400 line-through dark:text-neutral-500")}>
            {task.title ?? t("task.noTitle")}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-stone-500 dark:text-neutral-400">
            <StatusPill task={task} />
            {!isPersonal && !inPersonalList && <HandoffBadge task={task} />}
            <span className={cn("inline-flex items-center gap-1", task.isOverdue && "text-red-600 dark:text-red-400")}>
              <Clock3 size={13} /> {dueLabel(task.dueDate)}
              {task.durationMinutes ? ` – ${timeRange(new Date(new Date(task.dueDate).getTime() + task.durationMinutes * 60_000), null, i18n.language)}` : ""}
            </span>
            {task.recreatedFromTitle && (
              <span className="inline-flex items-center gap-1" title={t("task.recreatedFrom", { title: task.recreatedFromTitle })}>
                <RotateCcw size={12} /> {t("task.recreated")}
              </span>
            )}
            {subtasks.length > 0 && (
              <span className="inline-flex items-center gap-1">
                <ListTree size={13} /> {completed}/{subtasks.length}
              </span>
            )}
            {showProject && isPersonal && (
              <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 font-medium text-stone-600 dark:bg-neutral-800 dark:text-neutral-300">
                <Lock size={11} /> {t("task.personal")}
              </span>
            )}
            {showProject && !isPersonal && task.groupId && task.groupName && (
              <Link
                to={`/p/${task.groupId}`}
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1.5 rounded-full bg-stone-100 px-2 py-0.5 font-medium text-stone-600 hover:bg-stone-200 dark:bg-neutral-800 dark:text-neutral-300"
              >
                <span className="h-2 w-2 rounded-full" style={{ background: colorFor(task.groupId) }} />
                {task.groupName}
              </Link>
            )}
            {task.releaseId && !inRelease && (
              <Link
                // Personal releases live on the global releases page; the personal space is not a project page.
                to={isPersonal ? `/releases/${groupId}/${task.releaseId}` : `/p/${groupId}/releases/${task.releaseId}`}
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 font-medium text-stone-600 hover:bg-stone-200 dark:bg-neutral-800 dark:text-neutral-300"
              >
                <Disc3 size={12} /> {task.releaseTitle}
              </Link>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {!isPersonal && <AvatarGroup users={assignees} max={3} />}
          {task.isOverdue ? (
            // Shown on every screen: on a phone it is the only way to recreate an overdue task.
            <button
              onClick={(e) => {
                e.stopPropagation();
                onRecreate(task);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-700 transition hover:bg-stone-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              {/* A release step is moved, not copied: the copy would fall out of the release. */}
              {task.releaseId ? (
                <>
                  <CalendarClock size={12} /> {t("release.moveDue")}
                </>
              ) : (
                <>
                  <RotateCcw size={12} /> {t("status.recreate")}
                </>
              )}
            </button>
          ) : (
            next && (
              <button
                disabled={mutation.isPending}
                onClick={(e) => {
                  e.stopPropagation();
                  void setStatus(next);
                }}
                className="hidden rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-700 opacity-0 transition hover:bg-stone-100 group-hover:opacity-100 disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800 sm:inline-flex"
              >
                {next === "InProgress" ? t("status.start") : t("status.complete")}
              </button>
            )
          )}
        </div>
      </Card>
    </motion.div>
  );
}

/** A task row; cross-project rows bring their own project context. */
export function TaskRow(props: RowProps) {
  return props.task.groupId ? (
    <GroupProvider value={props.task.groupId}>
      <TaskRowInner {...props} />
    </GroupProvider>
  ) : (
    <TaskRowInner {...props} />
  );
}

type SectionItem = { task: Task } | { releaseId: string; title: string; tasks: Task[] };

/** Steps of one release become one block, placed where its first step falls in the list order. */
function groupByRelease(tasks: Task[]): SectionItem[] {
  const items: SectionItem[] = [];
  const blocks = new Map<string, Task[]>();
  for (const task of tasks) {
    if (!task.releaseId) {
      items.push({ task });
      continue;
    }
    const block = blocks.get(task.releaseId);
    if (block) block.push(task);
    else {
      const fresh = [task];
      blocks.set(task.releaseId, fresh);
      items.push({ releaseId: task.releaseId, title: task.releaseTitle ?? "", tasks: fresh });
    }
  }
  return items;
}

/** One card for a release's steps, headed by the release name; each row still works on its own. */
function ReleaseBlock({ releaseId, title, tasks, ...row }: Omit<RowProps, "task"> & { releaseId: string; title: string; tasks: Task[] }) {
  const { t } = useTranslation();
  const groupId = useGroupId();
  const [open, setOpen] = useState(true);
  return (
    <motion.div layout initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.18 }}>
      <Card className="overflow-hidden">
        <div className={cn("flex items-stretch bg-stone-50/80 text-sm dark:bg-neutral-800/40", open && "border-b border-stone-100 dark:border-neutral-800")}>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="group flex min-w-0 flex-1 items-center gap-2 py-2.5 pl-3 pr-2 text-left transition hover:bg-stone-100 dark:hover:bg-neutral-800"
          >
            <ChevronRight size={14} className={cn("shrink-0 text-stone-400 transition group-hover:text-stone-700 dark:group-hover:text-neutral-200", open && "rotate-90")} />
            <Disc3 size={15} className="shrink-0 text-stone-500 dark:text-neutral-400" />
            <span className="min-w-0 truncate font-semibold">{t("tasks.releaseBlock", { title })}</span>
          </button>
          <Link
            to={`/p/${groupId}/releases/${releaseId}`}
            className="flex shrink-0 items-center gap-1 px-4 text-xs text-stone-500 transition hover:bg-stone-100 hover:text-stone-800 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          >
            {t("tasks.releaseSteps", { count: tasks.length })}
            <ChevronRight size={14} className="shrink-0 text-stone-400" />
          </Link>
        </div>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              <div className="divide-y divide-stone-100 dark:divide-neutral-800">
                <AnimatePresence initial={false}>
                  {tasks.map((task) => (
                    <TaskRow key={task.id} task={task} inRelease {...row} />
                  ))}
                </AnimatePresence>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </Card>
    </motion.div>
  );
}

export function TaskSection({
  title,
  icon,
  tasks,
  tone,
  releaseBlocks,
  ...row
}: Omit<RowProps, "task" | "inRelease"> & { title: string; icon?: ReactNode; tasks: Task[]; tone?: "red"; releaseBlocks?: boolean }) {
  const [open, setOpen] = useState(true);
  if (!tasks.length) return null;
  const items: SectionItem[] = releaseBlocks ? groupByRelease(tasks) : tasks.map((task) => ({ task }));
  return (
    <section>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="group mb-2.5 flex items-center gap-2 rounded-md px-1"
      >
        <ChevronRight size={14} className={cn("text-stone-400 transition group-hover:text-stone-700 dark:group-hover:text-neutral-200", open && "rotate-90")} />
        {icon}
        <h2 className={cn("text-sm font-semibold", tone === "red" ? "text-red-600 dark:text-red-400" : "text-stone-700 dark:text-neutral-300")}>
          {title}
        </h2>
        <span className="rounded-full bg-stone-200/80 px-2 py-0.5 text-xs text-stone-500 dark:bg-neutral-800 dark:text-neutral-400">
          {tasks.length}
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="space-y-2">
              <AnimatePresence initial={false}>
                {items.map((item) =>
                  "task" in item ? (
                    <TaskRow key={item.task.id} task={item.task} {...row} />
                  ) : (
                    <ReleaseBlock key={`release-${item.releaseId}`} releaseId={item.releaseId} title={item.title} tasks={item.tasks} {...row} />
                  ),
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

/** Details and recreate (or, for a release step, move) dialogs, each opened in the task's own project. */
export function useTaskDialogs() {
  const [detail, setDetail] = useState<Task | null>(null);
  const [recreate, setRecreate] = useState<Task | null>(null);
  const dialogs = (
    <>
      <GroupProvider value={recreate?.groupId ?? null}>
        <RecreateTaskModal task={recreate?.releaseId ? null : recreate} onClose={() => setRecreate(null)} />
        <MoveStepModal task={recreate?.releaseId ? recreate : null} onClose={() => setRecreate(null)} />
      </GroupProvider>
      <GroupProvider value={detail?.groupId ?? null}>
        <TaskDetailsModal taskId={detail?.id ?? null} onClose={() => setDetail(null)} />
      </GroupProvider>
    </>
  );
  return { open: setDetail, recreate: setRecreate, dialogs };
}
