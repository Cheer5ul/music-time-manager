import { type FormEvent, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import { Bell, Check, Clock3, Lock, Pencil, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { Avatar, AvatarGroup, Button, Card, Input } from "./components";
import { getApiErrorMessage } from "./api/client";
import {
  useAssignSubtaskUsersMutation,
  useAssignTaskUsersMutation,
  useCreateSubtaskMutation,
  useDeleteSubtaskMutation,
  useDeleteTaskMutation,
  useGroupId,
  useGroupsQuery,
  useMembersQuery,
  usePersonalQuery,
  useSubtaskStatusMutation,
  useTaskQuery,
  useTaskStatusMutation,
  useUpdateSubtaskMutation,
  useUpdateTaskMutation,
  useUsersQuery,
} from "./api/hooks";
import { useConfirm } from "./confirm";
import { cn, colorFor, dueLabel } from "./lib";
import { DueDatePicker, timeRange } from "./date-picker";
import { ReminderPicker, reminderLabel, useDefaultReminders } from "./reminder-picker";
import type { UpdateTaskRequest } from "./api/tasks";
import { StatusPill } from "./task-list";
import type { Subtask, Task, TaskStatus, User } from "./types";
/** Section labels and secondary actions stay quiet so the one main button stands out. */
const labelClass = "text-sm text-stone-500 dark:text-neutral-400";
const quietButton =
  "inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 -mx-1.5 text-sm text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100";
const chipClass =
  "inline-flex items-center gap-1.5 rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-700 dark:bg-neutral-800 dark:text-neutral-200";
/** Detail responses carry names only; photos come from the project's member list. */
function useMemberLookup() {
  const members = useMembersQuery();
  return (id: string, username?: string | null): User | null => {
    const m = members.data?.find((x) => x.userId === id);
    return m ? { id, username: m.username, avatarVersion: m.avatarVersion } : username ? { id, username } : null;
  };
}
const statusKey: Record<TaskStatus, string> = {
  ToDo: "status.todo",
  InProgress: "status.inProgress",
  Done: "status.done",
};
function UserPicker({
  selected,
  onChange,
}: {
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const { t } = useTranslation();
  const users = useUsersQuery();
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {users.isPending ? (
        <span className="text-sm text-stone-500">{t("common.loading")}</span>
      ) : (
        users.data?.map((user) => (
          <label
            key={user.id}
            className={cn(
              "flex max-w-full cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-xs",
              selected.includes(user.id)
                ? "border-stone-900 bg-white"
                : "border-stone-200 bg-white",
            )}
          >
            <input
              className="sr-only"
              type="checkbox"
              checked={selected.includes(user.id)}
              onChange={() =>
                onChange(
                  selected.includes(user.id)
                    ? selected.filter((id) => id !== user.id)
                    : [...selected, user.id],
                )
              }
            />
            <Avatar user={user} size="sm" />
            <span className="truncate">{user.username}</span>
          </label>
        ))
      )}
    </div>
  );
}
function TaskAssignees({ task }: { task: Task }) {
  const { t } = useTranslation();
  const lookup = useMemberLookup();
  const assign = useAssignTaskUsersMutation();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(
    task.assignees?.map((user) => user.id) ?? [],
  );
  useEffect(
    () => setSelected(task.assignees?.map((user) => user.id) ?? []),
    [task.id, task.assignees],
  );
  if (!open)
    return (
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        {task.assignees?.map((user: User) => (
          <div key={user.id} className="flex items-center gap-2 text-sm">
            <Avatar user={lookup(user.id, user.username) ?? user} size="sm" />
            {user.username}
          </div>
        ))}
        <button className={quietButton} onClick={() => setOpen(true)}>
          {task.assignees?.length ? (
            <>
              <Pencil size={13} /> {t("common.change")}
            </>
          ) : (
            <>
              <Plus size={14} /> {t("common.assign")}
            </>
          )}
        </button>
      </div>
    );
  return (
    <div className="mt-2 rounded-lg bg-stone-50 p-3">
      <UserPicker selected={selected} onChange={setSelected} />
      {assign.isError && (
        <p className="mt-2 text-xs text-red-700">
          {getApiErrorMessage(assign.error)}
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <Button
          variant="secondary"
          className="px-2.5 py-1.5 text-xs"
          onClick={() => setOpen(false)}
        >
          {t("common.cancel")}
        </Button>
        <Button
          className="px-2.5 py-1.5 text-xs"
          disabled={!selected.length || assign.isPending}
          onClick={() =>
            assign.mutate(
              { id: task.id, userIds: selected },
              { onSuccess: () => setOpen(false) },
            )
          }
        >
          {assign.isPending ? t("common.saving") : t("common.save")}
        </Button>
      </div>
    </div>
  );
}
function SubtaskRow({ subtask, taskId }: { subtask: Subtask; taskId: string }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const status = useSubtaskStatusMutation();
  const update = useUpdateSubtaskMutation();
  const remove = useDeleteSubtaskMutation();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(subtask.title ?? "");
  const action =
    subtask.status === "ToDo"
      ? { label: t("status.start"), value: "InProgress" as const }
      : subtask.status === "InProgress"
        ? { label: t("status.complete"), value: "Done" as const }
        : null;
  const save = () =>
    title.trim() !== (subtask.title ?? "")
      ? update.mutate(
          { id: subtask.id, taskId, title: title.trim() },
          { onSuccess: () => setEditing(false) },
        )
      : setEditing(false);
  return (
    <div className="rounded-lg border border-stone-200 px-3 py-3">
      <div className="flex items-center gap-3">
        <div
          className={cn(
            "h-2 w-2 shrink-0 rounded-full",
            subtask.status === "Done"
              ? "bg-emerald-500"
              : subtask.status === "InProgress"
                ? "bg-amber-500"
                : "bg-stone-300",
          )}
        />
        {editing ? (
          <input
            autoFocus
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            onKeyDown={(event) => event.key === "Enter" && save()}
            className="min-w-0 flex-1 rounded border border-stone-300 px-2 py-1 text-sm"
          />
        ) : (
          <p className="min-w-0 flex-1 break-words text-sm">
            {subtask.title ?? t("task.noTitle")}
          </p>
        )}
        <button
          aria-label={t("task.editSubtask")}
          onClick={() => (editing ? save() : setEditing(true))}
          className="shrink-0 rounded p-1.5 text-stone-500 hover:bg-stone-100"
        >
          <Pencil size={15} />
        </button>
        <button
          aria-label={t("task.deleteSubtask")}
          onClick={async () =>
            (await confirm({ title: t("task.deleteSubtaskConfirm"), confirmLabel: t("common.delete"), danger: true })) &&
            remove.mutate({ id: subtask.id, taskId })
          }
          className="shrink-0 rounded p-1.5 text-stone-500 hover:bg-red-50 hover:text-red-700"
        >
          <Trash2 size={15} />
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3 pl-5 text-xs text-stone-500">
        <span>{t(statusKey[subtask.status])}</span>
        {subtask.isOverdue && (
          <span className="text-red-600">{t("common.overdue")}</span>
        )}
        {subtask.assignees?.length ? (
          <AvatarGroup users={subtask.assignees} />
        ) : null}
        {action ? (
          <motion.button
            whileTap={{ scale: 0.96 }}
            disabled={status.isPending}
            onClick={() =>
              status.mutate({ id: subtask.id, taskId, status: action.value })
            }
            className="rounded-md border border-stone-300 px-2 py-1 font-medium text-stone-700 hover:bg-stone-100"
          >
            {action.label}
          </motion.button>
        ) : (
          <span className="inline-flex items-center gap-1 text-emerald-700">
            <Check size={13} />
            {t("common.completed")}
          </span>
        )}
      </div>
    </div>
  );
}
function Subtasks({
  taskId,
  subtasks,
}: {
  taskId: string;
  subtasks: Subtask[];
}) {
  const { t } = useTranslation();
  const create = useCreateSubtaskMutation();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (title.trim())
      create.mutate(
        { taskId, title: title.trim() },
        {
          onSuccess: () => {
            setTitle("");
            setOpen(false);
          },
        },
      );
  };
  return (
    <section>
      <h3 className={labelClass}>
        {t("task.subtasks")}
        {subtasks.length > 0 && (
          <span className="ml-2 text-stone-400 dark:text-neutral-500">
            {t("task.subtasksProgress", { done: subtasks.filter((s) => s.status === "Done").length, total: subtasks.length })}
          </span>
        )}
      </h3>
      {subtasks.length > 0 && (
        <div className="mt-2 space-y-2">
          {subtasks.map((subtask) => (
            <SubtaskRow key={subtask.id} subtask={subtask} taskId={taskId} />
          ))}
        </div>
      )}
      {open ? (
        <form onSubmit={submit} className="mt-3 flex gap-2">
          <Input
            className="min-w-0 flex-1"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={t("task.newSubtask")}
            maxLength={200}
            autoFocus
          />
          <Button
            className="shrink-0"
            disabled={create.isPending}
            icon={<Plus size={15} />}
          >
            {create.isPending ? t("common.adding") : t("common.add")}
          </Button>
        </form>
      ) : (
        <button className={cn(quietButton, "mt-2")} onClick={() => setOpen(true)}>
          <Plus size={14} /> {t("task.addSubtask")}
        </button>
      )}
    </section>
  );
}
function EditTaskForm({
  task,
  close,
  onDeleted,
}: {
  task: Task;
  close: () => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const update = useUpdateTaskMutation();
  const remove = useDeleteTaskMutation();
  const [title, setTitle] = useState(task.title ?? "");
  const [description, setDescription] = useState(task.description ?? "");
  const [dueDate, setDueDate] = useState(() => new Date(task.dueDate));
  const [duration, setDuration] = useState<number | null>(task.durationMinutes ?? null);
  const defaultReminders = useDefaultReminders();
  const [reminders, setReminders] = useState<number[] | null>(task.reminderMinutes ?? null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const body: UpdateTaskRequest = {};
    if (duration !== (task.durationMinutes ?? null)) body.durationMinutes = duration ?? 0;
    // Untouched default stays null on the server, so a later change of the default still applies.
    if (reminders !== (task.reminderMinutes ?? null)) body.reminderMinutes = reminders ?? defaultReminders;
    if (title !== (task.title ?? "")) body.title = title;
    if (description !== (task.description ?? ""))
      body.description = description;
    if (dueDate.getTime() !== new Date(task.dueDate).getTime())
      body.dueDate = dueDate.toISOString();
    if (!Object.keys(body).length) return close();
    update.mutate({ id: task.id, body }, { onSuccess: close });
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block text-sm font-medium">
        {t("common.title")}
        <Input
          className="mt-1.5"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
      <label className="block text-sm font-medium">
        {t("common.description")}
        <textarea
          className="mt-1.5 min-h-20 w-full max-w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </label>
      <div className="text-sm font-medium">
        <p className="mb-1.5">{t("common.dueDate")}</p>
        <DueDatePicker value={dueDate} onChange={setDueDate} duration={duration} onDurationChange={setDuration} />
      </div>
      <ReminderPicker value={reminders ?? defaultReminders} onChange={setReminders} />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Button
          type="button"
          variant="ghost"
          className="w-full hover:bg-red-50 hover:text-red-700 sm:w-auto"
          onClick={async () =>
            (await confirm({ title: t("task.deleteTaskConfirm"), confirmLabel: t("common.delete"), danger: true })) &&
            remove.mutate(task.id, {
              onSuccess: () => {
                onDeleted();
                toast.success(t("task.deletedToast", { title: task.title ?? t("task.noTitle") }));
              },
            })
          }
          disabled={remove.isPending}
          icon={<Trash2 size={15} />}
        >
          {t("common.delete")}
        </Button>
        <div className="flex w-full gap-2 sm:w-auto">
          <Button
            type="button"
            variant="secondary"
            className="flex-1 sm:flex-none"
            onClick={close}
          >
            {t("common.cancel")}
          </Button>
          <Button className="flex-1 sm:flex-none" disabled={update.isPending}>
            {update.isPending ? t("common.saving") : t("common.save")}
          </Button>
        </div>
      </div>
    </form>
  );
}
/** "Created …" as a quiet note, and the main action always in reach. */
function TaskFooter({ task, created, author }: { task: Task; created: string; author: User | null }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const status = useTaskStatusMutation();
  const done = task.status === "Done";
  const toggle = async () => {
    if (!done && !(await confirm({ title: t("task.confirmDoneTitle"), text: task.title ?? undefined, confirmLabel: t("task.confirmDoneButton") })))
      return;
    status.mutate({ id: task.id, status: done ? "ToDo" : "Done" });
  };
  return (
    <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-stone-400 dark:text-neutral-500">
        {author && (
          <>
            <span>{t("task.author")}</span>
            <Avatar user={author} size="xs" className="ring-0" />
            <span className="text-stone-600 dark:text-neutral-300">{author.username}</span>
            <span>·</span>
          </>
        )}
        <span>
          {t("common.created")} {created}
        </span>
      </p>
      <Button
        variant={done ? "secondary" : "primary"}
        disabled={status.isPending}
        onClick={() => void toggle()}
        icon={done ? <RotateCcw size={15} /> : <Check size={15} />}
      >
        {done ? t("task.reopen") : t("task.markDone")}
      </Button>
    </div>
  );
}

export function TaskDetailsModal({
  taskId,
  editInitially = false,
  onClose,
}: {
  taskId: string | null;
  editInitially?: boolean;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const query = useTaskQuery(taskId);
  const groupId = useGroupId();
  const groups = useGroupsQuery();
  const personal = usePersonalQuery();
  const lookup = useMemberLookup();
  const [editing, setEditing] = useState(editInitially);
  useEffect(() => setEditing(editInitially), [taskId, editInitially]);
  useEffect(() => {
    if (!taskId) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [taskId, onClose]);
  const task = query.data;
  const isPersonal = groupId != null && groupId === personal.data?.groupId;
  const project = groups.data?.find((g) => g.id === groupId);
  const fullDate = (value: string) =>
    new Intl.DateTimeFormat(i18n.language, {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value));
  return (
    <AnimatePresence>
      {taskId && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 overflow-y-auto bg-stone-950/30 p-4 backdrop-blur-[2px]"
        >
          <div className="grid min-h-full place-items-center" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
            <Card className="w-full max-w-2xl p-6 shadow-2xl sm:p-7">
              {/* The task's own name is the header; edit and close are icons beside it. */}
              <div className="flex items-start justify-between gap-3">
                <h2
                  className={cn(
                    "min-w-0 break-words text-xl font-semibold leading-snug",
                    !editing && task?.status === "Done" && "text-stone-400 line-through dark:text-neutral-500",
                  )}
                >
                  {editing ? t("task.editing") : task ? (task.title ?? t("task.noTitle")) : "\u00a0"}
                </h2>
                <div className="-mt-1 -mr-2 flex shrink-0 items-center">
                  {task && !editing && (
                    <button
                      aria-label={t("common.edit")}
                      title={t("common.edit")}
                      onClick={() => setEditing(true)}
                      className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                    >
                      <Pencil size={17} />
                    </button>
                  )}
                  <button
                    aria-label={t("common.close")}
                    title={t("common.close")}
                    onClick={onClose}
                    className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>
              {query.isPending ? (
                <p className="py-10 text-center text-sm text-stone-500">
                  {t("common.loading")}
                </p>
              ) : query.isError ? (
                <p className="py-10 text-center text-sm text-red-700">
                  {getApiErrorMessage(query.error)}
                </p>
              ) : (
                task && (
                  <div className="mt-3">
                    {editing ? (
                      <div className="mt-2">
                        <EditTaskForm
                          task={task}
                          close={() => setEditing(false)}
                          onDeleted={onClose}
                        />
                      </div>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusPill task={task} />
                          <span className={cn(chipClass, task.isOverdue && "bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300")}>
                            <Clock3 size={13} /> {dueLabel(task.dueDate)}
                            {task.durationMinutes ? ` – ${timeRange(new Date(new Date(task.dueDate).getTime() + task.durationMinutes * 60_000), null, i18n.language)}` : ""}
                          </span>
                          {task.reminderMinutes && task.reminderMinutes.length > 0 && (
                            <span className={chipClass}>
                              <Bell size={12} /> {task.reminderMinutes.map((m) => reminderLabel(m, t)).join(", ")}
                            </span>
                          )}
                          {task.recreatedFromTitle && (
                            <span className={chipClass}>
                              <RotateCcw size={12} /> {t("task.recreatedFrom", { title: task.recreatedFromTitle })}
                            </span>
                          )}
                          {isPersonal ? (
                            <span className={chipClass}>
                              <Lock size={11} /> {t("task.personal")}
                            </span>
                          ) : (
                            project && (
                              <span className={chipClass}>
                                <span className="h-2 w-2 rounded-full" style={{ background: colorFor(project.id) }} />
                                {project.name}
                              </span>
                            )
                          )}
                        </div>
                        {task.description ? (
                          <p className="mt-5 break-words whitespace-pre-wrap text-[15px] leading-7 text-stone-700 dark:text-neutral-300">
                            {task.description}
                          </p>
                        ) : (
                          <button className={cn(quietButton, "mt-4")} onClick={() => setEditing(true)}>
                            <Plus size={14} /> {t("task.addDescription")}
                          </button>
                        )}
                        <div className="mt-7 space-y-7">
                          {!isPersonal && (
                            <section>
                              <h3 className={labelClass}>{t("common.assignees")}</h3>
                              <TaskAssignees task={task} />
                            </section>
                          )}
                          <Subtasks taskId={task.id} subtasks={task.subtasks ?? []} />
                        </div>
                        <TaskFooter
                          task={task}
                          created={fullDate(task.createdAt)}
                          author={isPersonal ? null : lookup(task.createdBy)}
                        />
                      </>
                    )}
                  </div>
                )
              )}
            </Card>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
