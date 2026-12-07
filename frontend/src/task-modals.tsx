import { type FormEvent, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Lock, X } from "lucide-react";
import { DueDatePicker, fieldLabel } from "./date-picker";
import { ReminderPicker, useDefaultReminders } from "./reminder-picker";
import { AnimatePresence, motion } from "framer-motion";
import { Avatar, Button, Card, Input } from "./components";
import { getApiErrorMessage } from "./api/client";
import { useMatch } from "react-router-dom";
import { useConfirm } from "./confirm";
import { toast } from "sonner";
import {
  GroupProvider,
  useCreateTaskMutation,
  useGroupsQuery,
  useMeQuery,
  usePersonalQuery,
  useRecreateTaskMutation,
  useUsersQuery,
} from "./api/hooks";
import { cn, colorFor, isTouch } from "./lib";
import type { Task } from "./types";

function AssigneePicker({
  value,
  onChange,
  highlight = false,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
  highlight?: boolean;
}) {
  const { t } = useTranslation();
  const users = useUsersQuery();
  return (
    <fieldset
      ref={(el) => { if (highlight) el?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }}
      className={cn("-mx-2 rounded-xl px-2 py-1.5 transition", highlight && "bg-amber-50 ring-2 ring-amber-400 dark:bg-amber-950/30")}
    >
      <legend className="text-sm font-medium">
        {t("common.assignees")}{" "}
        <span className="font-normal text-stone-400">
          {t("common.optional")}
        </span>
      </legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {users.isPending ? (
          <span className="text-sm text-stone-500">{t("common.loading")}</span>
        ) : (
          users.data?.map((user) => (
            <label
              key={user.id}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-sm transition",
                value.includes(user.id)
                  ? "border-stone-900 bg-stone-100 dark:border-neutral-300 dark:bg-neutral-800"
                  : "border-stone-200 hover:border-stone-300 dark:border-neutral-700",
              )}
            >
              <input
                className="sr-only"
                type="checkbox"
                checked={value.includes(user.id)}
                onChange={() =>
                  onChange(
                    value.includes(user.id)
                      ? value.filter((id) => id !== user.id)
                      : [...value, user.id],
                  )
                }
              />
              <Avatar user={user} size="sm" />
              {user.username}
            </label>
          ))
        )}
      </div>
    </fieldset>
  );
}
const pad = (n: number) => String(n).padStart(2, "0");
const toLocalInput = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
/** Tomorrow 18:00: a sensible default nobody has to type. */
const defaultDue = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(18, 0, 0, 0);
  return d;
};

function CreateTaskForm({ personal, initialDue, initialTitle = "", assignMe, projectName, onDone }: {
  personal: boolean;
  initialDue: Date;
  initialTitle?: string;
  assignMe: boolean;
  projectName?: string;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const me = useMeQuery();
  const create = useCreateTaskMutation();
  const [title, setTitle] = useState(initialTitle);
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState<Date>(initialDue);
  const [duration, setDuration] = useState<number | null>(null);
  const defaultReminders = useDefaultReminders();
  const [reminders, setReminders] = useState<number[] | null>(null);
  // Outside a project page the author is the natural assignee, so the task lands in "my tasks".
  const [assigneeIds, setAssigneeIds] = useState<string[]>(assignMe && me.data ? [me.data.id] : []);
  const confirm = useConfirm();
  const [nudge, setNudge] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    // Unassigned project tasks are allowed but easy to create by accident: ask once. Personal ones are yours anyway.
    if (!personal && !assigneeIds.length) {
      const ok = await confirm({
        title: t("task.noAssigneeTitle"),
        text: t("task.noAssigneeText"),
        confirmLabel: t("task.noAssigneeCreate"),
        cancelLabel: t("task.noAssigneePick"),
      });
      if (!ok) return setNudge(true);
    }
    try {
      await create.mutateAsync({
        task: {
          title: title.trim(),
          description: description.trim() || undefined,
          dueDate: dueDate.toISOString(),
          durationMinutes: duration ?? undefined,
          reminderMinutes: reminders ?? defaultReminders,
        },
        assigneeIds: personal && me.data ? [me.data.id] : assigneeIds,
      });
      toast.success(personal ? t("task.createdPersonal") : t("task.createdIn", { project: projectName }));
      onDone();
    } catch {}
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block text-sm font-medium">
        {t("common.title")}
        <Input
          autoFocus={!isTouch}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t("task.titlePlaceholder")}
          className="mt-1.5 text-base"
          maxLength={200}
          required
        />
      </label>
      <textarea
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder={t("task.descriptionPlaceholder")}
        aria-label={t("common.description")}
        className="focus-ring min-h-20 w-full resize-y rounded-xl border border-stone-200 bg-stone-50/60 px-3 py-2.5 text-sm placeholder:text-stone-400 dark:border-neutral-800 dark:bg-neutral-950"
        maxLength={2000}
      />
      <div>
        <span className={fieldLabel}>{t("common.dueDate")}</span>
        <DueDatePicker value={dueDate} onChange={setDueDate} duration={duration} onDurationChange={setDuration} />
      </div>
      <ReminderPicker value={reminders ?? defaultReminders} onChange={setReminders} />
      {!personal && (
        <AssigneePicker
          value={assigneeIds}
          highlight={nudge && !assigneeIds.length}
          onChange={setAssigneeIds}
        />
      )}
      {create.isError && <p className="text-sm text-red-700">{getApiErrorMessage(create.error)}</p>}
      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="secondary" onClick={onDone}>
          {t("common.cancel")}
        </Button>
        <Button disabled={create.isPending || !title.trim()}>
          {create.isPending ? t("common.creating") : t("task.create")}
        </Button>
      </div>
    </form>
  );
}

/** "Where": the personal space or one of the user's projects, as chips. */
export function WhereChooser({ value, onChange, className }: { value: string; onChange: (groupId: string) => void; className?: string }) {
  const { t } = useTranslation();
  const groups = useGroupsQuery();
  const personal = usePersonalQuery().data?.groupId;
  const chip = (active: boolean) =>
    cn(
      "inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-medium transition",
      active
        ? "border-stone-900 bg-stone-900 text-white dark:border-white dark:bg-white dark:text-stone-900"
        : "border-stone-200 text-stone-600 hover:border-stone-300 dark:border-neutral-700 dark:text-neutral-300",
    );
  return (
    <div className={className}>
      <p className="mb-2 text-xs font-medium uppercase tracking-wider text-stone-400">{t("task.where")}</p>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("task.where")}>
        {personal && (
          <button type="button" role="radio" aria-checked={value === personal} onClick={() => onChange(personal)} className={chip(value === personal)}>
            <Lock size={11} /> {t("task.personal")}
          </button>
        )}
        {groups.data?.map((g) => (
          <button key={g.id} type="button" role="radio" aria-checked={g.id === value} onClick={() => onChange(g.id)} className={chip(g.id === value)}>
            <span className="h-2 w-2 rounded-full" style={{ background: colorFor(g.id) }} />
            {g.name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Global "new task" dialog: personal list or a project; opens on a given day from the calendar. */
export function CreateTaskModal() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const routeProject = useMatch("/p/:groupId/*")?.params.groupId;
  const groups = useGroupsQuery();
  const personal = usePersonalQuery();
  const [target, setTarget] = useState<string | null>(null);
  const [due, setDue] = useState<Date>(defaultDue);
  // From "take a beat": the task is named after it and lands on the taker.
  const [prefill, setPrefill] = useState<{ title?: string; assignMe?: boolean }>({});

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ due?: Date; title?: string; assignMe?: boolean } | undefined>).detail;
      setDue(detail?.due ?? defaultDue());
      setPrefill({ title: detail?.title, assignMe: detail?.assignMe });
      // On a project page: that project. Elsewhere: the personal list.
      setTarget(routeProject ?? personal.data?.groupId ?? null);
      setOpen(true);
    };
    window.addEventListener("open-new-task", handler);
    return () => window.removeEventListener("open-new-task", handler);
  }, [routeProject, personal.data]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const close = () => setOpen(false);
  const isPersonal = target === personal.data?.groupId;
  const project = groups.data?.find((g) => g.id === target);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-stone-950/30 p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => e.target === e.currentTarget && close()}
        >
          <motion.div initial={{ y: 12, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 12, scale: 0.98 }} className="w-full max-w-lg">
            <Card className="p-6 shadow-2xl">
              <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">{t("task.new")}</h2>
                <button aria-label={t("common.close")} onClick={close} className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 dark:hover:bg-neutral-800">
                  <X size={18} />
                </button>
              </div>
              {!target ? (
                <p className="text-sm text-stone-500">{t("common.loading")}</p>
              ) : (
                <>
                  <WhereChooser value={target} onChange={setTarget} className="mb-5" />
                  <GroupProvider value={target}>
                    <CreateTaskForm
                      key={target}
                      personal={isPersonal}
                      initialDue={due}
                      initialTitle={prefill.title}
                      assignMe={prefill.assignMe ?? !routeProject}
                      projectName={project?.name}
                      onDone={close}
                    />
                  </GroupProvider>
                </>
              )}
            </Card>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
/** A missed task usually moves to the next day; 18:00 is a sane default to adjust. */
const tomorrowEvening = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(18, 0, 0, 0);
  return d;
};

export function RecreateTaskModal({
  task,
  onClose,
}: {
  task: Task | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const recreate = useRecreateTaskMutation();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState(tomorrowEvening);
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [keepSubtasks, setKeepSubtasks] = useState(true);
  const subtaskCount = task?.subtasks?.length ?? 0;
  useEffect(() => {
    if (task) {
      setKeepSubtasks(true);
      setTitle(task.title ?? "");
      setDescription(task.description ?? "");
      setAssigneeIds(task.assignees?.map((user) => user.id) ?? []);
      setDueDate(tomorrowEvening());
    }
  }, [task]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!task) return;
    const original = task.assignees?.map((user) => user.id) ?? [];
    const changed =
      assigneeIds.length !== original.length ||
      assigneeIds.some((id) => !original.includes(id));
    const body: {
      dueDate: string;
      title?: string;
      description?: string;
      assigneeIds?: string[];
      keepSubtasks?: boolean;
    } = { dueDate: dueDate.toISOString() };
    if (subtaskCount > 0 && !keepSubtasks) body.keepSubtasks = false;
    if (title !== (task.title ?? "")) body.title = title;
    if (description !== (task.description ?? ""))
      body.description = description;
    if (changed) body.assigneeIds = assigneeIds;
    try {
      await recreate.mutateAsync({ id: task.id, body });
      onClose();
    } catch {}
  };
  return (
    <AnimatePresence>
      {task && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 grid place-items-center bg-stone-950/20 p-4"
        >
          <Card className="w-full max-w-lg p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">{t("task.recreate")}</h2>
              <button
                aria-label={t("common.close")}
                onClick={onClose}
                className="rounded p-1 text-stone-500 hover:bg-stone-100"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={submit} className="mt-5 space-y-4">
              <label className="block text-sm font-medium">
                {t("common.title")}
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1.5"
                />
              </label>
              <label className="block text-sm font-medium">
                {t("common.description")}
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1.5 min-h-20 w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm"
                />
              </label>
              <div className="text-sm font-medium">
                <p className="mb-1.5">{t("task.newDueDate")}</p>
                <DueDatePicker value={dueDate} onChange={setDueDate} />
              </div>
              <AssigneePicker value={assigneeIds} onChange={setAssigneeIds} />
              {/* Asked only when there is something to lose; kept by default. */}
              {subtaskCount > 0 && (
                <div className="text-sm font-medium">
                  <p className="mb-1.5">{t("task.keepSubtasks", { count: subtaskCount })}</p>
                  <div className="flex gap-2" role="radiogroup" aria-label={t("task.keepSubtasks", { count: subtaskCount })}>
                    {([true, false] as const).map((value) => (
                      <button
                        key={String(value)}
                        type="button"
                        role="radio"
                        aria-checked={keepSubtasks === value}
                        onClick={() => setKeepSubtasks(value)}
                        className={cn(
                          "rounded-full border px-3 py-1 text-xs font-medium transition",
                          keepSubtasks === value
                            ? "border-stone-900 bg-stone-900 text-white dark:border-white dark:bg-white dark:text-stone-900"
                            : "border-stone-200 text-stone-600 hover:border-stone-300 dark:border-neutral-700 dark:text-neutral-300",
                        )}
                      >
                        {t(value ? "task.keepSubtasksYes" : "task.keepSubtasksNo")}
                      </button>
                    ))}
                  </div>
                  {!keepSubtasks && <p className="mt-1.5 text-xs font-normal text-red-600 dark:text-red-400">{t("task.keepSubtasksDropHint")}</p>}
                </div>
              )}
              {recreate.isError && (
                <p className="text-sm text-red-700">
                  {getApiErrorMessage(recreate.error)}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={onClose}>
                  {t("common.cancel")}
                </Button>
                <Button disabled={recreate.isPending}>
                  {recreate.isPending
                    ? t("common.creating")
                    : t("status.recreate")}
                </Button>
              </div>
            </form>
          </Card>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
