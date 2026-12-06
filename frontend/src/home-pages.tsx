import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { updateTask, updateTaskStatus, type UpdateTaskRequest } from "./api/tasks";
import { useConfirm } from "./confirm";
import { getApiErrorMessage } from "./api/client";
import { durationLabel, timeRange } from "./date-picker";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, CalendarRange, CheckCircle2, ChevronDown, Circle, ChevronLeft, ChevronRight, CalendarClock, Clock4, List, FolderKanban, Hourglass, Inbox, Lock, Plus, Users } from "lucide-react";
import { Button, Card, EmptyState, Skeleton } from "./components";
import { useMeQuery, useMyTasksQuery, usePersonalQuery } from "./api/hooks";
import { cn, colorFor, hueFor, isSameDay, pageMotion } from "./lib";
import type { Task } from "./types";
import { TaskSection, useTaskDialogs } from "./task-list";

/** Opens the global new-task dialog, optionally on a given day. */
export const newTask = (due?: Date) => window.dispatchEvent(new CustomEvent("open-new-task", { detail: { due } }));

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string; icon?: ReactNode; badge?: number }[]; onChange: (v: T) => void }) {
  return (
    // Full width with equal parts on a phone, so labels never wrap onto two lines.
    <div className="flex w-full rounded-xl bg-stone-200/60 p-1 text-sm dark:bg-neutral-800 sm:inline-flex sm:w-auto">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 transition sm:flex-none sm:px-3",
            value === o.value ? "bg-white font-medium text-stone-900 shadow-sm dark:bg-neutral-700 dark:text-white" : "text-stone-600 hover:text-stone-900 dark:text-neutral-400 dark:hover:text-neutral-100",
          )}
        >
          {o.icon}
          {o.label}
          {!!o.badge && (
            <span className="rounded-full bg-stone-300/70 px-1.5 text-[11px] leading-[18px] font-medium tabular-nums text-stone-600 dark:bg-neutral-600 dark:text-neutral-200">
              {o.badge}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

/** Tasks split into "personal" (private list) and "project" (shared work). */
function useSplitTasks() {
  const me = useMeQuery();
  const personal = usePersonalQuery();
  const query = useMyTasksQuery(false);
  const pid = personal.data?.groupId;
  return useMemo(() => {
    const all = query.data ?? [];
    const isMine = (t: Task) => t.assignees?.some((a) => a.id === me.data?.id);
    return {
      isPending: query.isPending || personal.isPending,
      personal: all.filter((t) => t.groupId === pid),
      projectMine: all.filter((t) => t.groupId !== pid && isMine(t)),
      projectAll: all.filter((t) => t.groupId !== pid),
    };
  }, [query.data, query.isPending, personal.isPending, pid, me.data?.id]);
}

function greetingKey(hour: number) {
  if (hour < 5) return "home.night";
  if (hour < 12) return "home.morning";
  if (hour < 18) return "home.day";
  return "home.evening";
}

type Tab = "all" | "personal" | "projects";

export function MyTasksPage() {
  const { t, i18n } = useTranslation();
  const me = useMeQuery();
  const split = useSplitTasks();
  const [tab, setTab] = useState<Tab>("all");
  const [everyone, setEveryone] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const { open, recreate, dialogs } = useTaskDialogs();
  const now = new Date();
  const todayLabel = new Intl.DateTimeFormat(i18n.language, { weekday: "long", day: "numeric", month: "long" }).format(now);

  const source = tab === "personal" ? split.personal : tab === "projects" ? (everyone ? split.projectAll : split.projectMine) : [...split.personal, ...split.projectMine];
  const buckets = useMemo(() => {
    const active = source.filter((task) => task.status !== "Done").sort((a, b) => Date.parse(a.dueDate) - Date.parse(b.dueDate));
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);
    const endOfWeek = new Date(endOfToday);
    endOfWeek.setDate(endOfWeek.getDate() + 7);
    const due = (task: Task) => new Date(task.dueDate);
    return {
      overdue: active.filter((task) => task.isOverdue),
      today: active.filter((task) => !task.isOverdue && due(task) <= endOfToday),
      week: active.filter((task) => due(task) > endOfToday && due(task) <= endOfWeek),
      later: active.filter((task) => due(task) > endOfWeek),
      // Most recent first: what was just finished is what people look for.
      done: source.filter((task) => task.status === "Done").sort((a, b) => Date.parse(b.dueDate) - Date.parse(a.dueDate)),
    };
  }, [source]);
  const row = { onOpen: open, onRecreate: recreate, showProject: true };
  const activeCount = buckets.overdue.length + buckets.today.length + buckets.week.length + buckets.later.length;
  const othersActive = split.projectAll.filter((task) => task.status !== "Done").length - split.projectMine.filter((task) => task.status !== "Done").length;

  return (
    <motion.div {...pageMotion}>
      <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-stone-500 dark:text-neutral-400">{todayLabel.charAt(0).toUpperCase() + todayLabel.slice(1)}</p>
          <h1 className="mt-1 text-[28px] font-semibold tracking-tight">{t(greetingKey(now.getHours()), { name: me.data?.username })}</h1>
        </div>
        <Button data-tour="newTask" onClick={() => newTask()} icon={<Plus size={16} />}>
          {t("task.new")}
        </Button>
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div data-tour="tabs" className="w-full sm:w-auto">
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { value: "all", label: t("home.tabAll") },
            { value: "personal", label: t("home.tabPersonal"), icon: <Lock size={13} /> },
            { value: "projects", label: t("home.tabProjects"), icon: <FolderKanban size={13} /> },
          ]}
        />
        </div>
        {tab === "projects" && (
          <Segmented<"mine" | "team">
            value={everyone ? "team" : "mine"}
            onChange={(v) => setEveryone(v === "team")}
            options={[
              { value: "mine", label: t("home.scopeMine") },
              { value: "team", label: t("home.scopeTeam"), icon: <Users size={13} />, badge: everyone ? 0 : othersActive },
            ]}
          />
        )}
      </div>

      <p className="mb-6 text-sm text-stone-500 dark:text-neutral-400">
        {t(`home.hint_${tab}`)}
        {" · "}
        <span className="text-stone-700 dark:text-neutral-300">{t("home.activeCount", { count: activeCount })}</span>
        {buckets.overdue.length > 0 && <span className="text-red-600 dark:text-red-400"> · {t("home.overdueCount", { count: buckets.overdue.length })}</span>}
        {/* Says the switch worked even when teammates have nothing open. */}
        {tab === "projects" && everyone && activeCount > 0 && othersActive === 0 && <span> · {t("home.teamNothingMore")}</span>}
      </p>

      {split.isPending ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[74px] rounded-xl" />
          ))}
        </div>
      ) : !activeCount ? (
        <EmptyState
          icon={<Inbox size={22} />}
          title={t(`home.empty_${tab}_title`)}
          text={t(`home.empty_${tab}_text`)}
          action={
            <div className="flex flex-col items-center gap-3">
              <Button onClick={() => newTask()} icon={<Plus size={16} />}>
                {t("task.new")}
              </Button>
              {/* Teammates' tasks hide behind "Whole team": say they exist instead of showing a bare "empty". */}
              {tab !== "personal" && !everyone && othersActive > 0 && (
                <button
                  onClick={() => {
                    setTab("projects");
                    setEveryone(true);
                  }}
                  className="text-sm text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline dark:text-neutral-400 dark:hover:text-neutral-100"
                >
                  {t("home.teamHasTasks", { count: othersActive })}
                </button>
              )}
            </div>
          }
        />
      ) : (
        <div className="space-y-8">
          <TaskSection title={t("home.overdue")} icon={<AlertCircle size={15} className="text-red-500" />} tone="red" tasks={buckets.overdue} {...row} />
          <TaskSection title={t("home.today")} icon={<Clock4 size={15} className="text-stone-500" />} tasks={buckets.today} {...row} />
          <TaskSection title={t("home.week")} icon={<CalendarRange size={15} className="text-stone-500" />} tasks={buckets.week} {...row} />
          <TaskSection title={t("home.later")} icon={<Hourglass size={15} className="text-stone-400" />} tasks={buckets.later} {...row} />
        </div>
      )}
      {buckets.done.length > 0 && (
        <div className="mt-8">
          <button
            onClick={() => setShowDone((v) => !v)}
            aria-expanded={showDone}
            className="mx-auto flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-stone-500 transition hover:bg-stone-100 hover:text-stone-800 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          >
            <ChevronDown size={14} className={cn("transition", showDone && "rotate-180")} />
            {showDone ? t("home.hideDone") : t("home.showDone", { count: buckets.done.length })}
          </button>
          <AnimatePresence initial={false}>
            {showDone && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                <div className="pt-4">
                  <TaskSection title={t("home.done")} icon={<CheckCircle2 size={15} className="text-emerald-500" />} tasks={buckets.done} {...row} />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
      {dialogs}
    </motion.div>
  );
}

// ---------- calendar ----------

/** Monday-first grid covering the whole month (5 or 6 weeks). */
function monthGrid(month: Date) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = Math.ceil((offset + daysInMonth) / 7) * 7;
  const start = new Date(first);
  start.setDate(first.getDate() - offset);
  return Array.from({ length: cells }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
}

const isWeekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;

const VIEW_KEY = "calendar_day_view";
const HOUR_PX = 44;

const SNAP = 15;
const MIN_BLOCK = 15;
/** Rows a plain deadline (no duration) takes: a one-line chip, not an hour-long block. */
const PLAIN_SLOT = 30;
/** Minutes a block covers: its duration, or a short slot for a plain deadline; never past midnight. */
const blockLength = (top: number, task: Task) => Math.min(task.durationMinutes ?? PLAIN_SLOT, 24 * 60 - top);

/** Plain deadline: a check circle, like a to-do; timed task: a colored dot, like an event. */
function TaskMark({ task, className }: { task: Task; className?: string }) {
  const color = colorFor(task.groupId ?? "");
  if (task.durationMinutes) return <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", className)} style={{ background: color }} />;
  const Icon = task.status === "Done" ? CheckCircle2 : Circle;
  return <Icon size={12} strokeWidth={2.25} className={cn("shrink-0", className)} style={{ color }} />;
}

/** Overlapping tasks share the width, like a day view in a calendar app. */
function layoutDay(tasks: Task[]) {
  const start = (t: Task) => { const d = new Date(t.dueDate); return d.getHours() * 60 + d.getMinutes(); };
  const placed: { task: Task; top: number; length: number; lane: number; lanes: number }[] = [];
  let cluster: typeof placed = [];
  let clusterEnd = -1;
  let laneEnds: number[] = [];
  const close = () => cluster.forEach((p) => (p.lanes = laneEnds.length));
  for (const task of [...tasks].sort((a, b) => start(a) - start(b))) {
    const s = start(task);
    if (s >= clusterEnd) {
      close();
      cluster = [];
      laneEnds = [];
    }
    let lane = laneEnds.findIndex((end) => end <= s);
    if (lane === -1) lane = laneEnds.push(0) - 1;
    const length = blockLength(s, task);
    laneEnds[lane] = s + length;
    clusterEnd = Math.max(clusterEnd, s + length);
    const item = { task, top: s, length, lane, lanes: 1 };
    cluster.push(item);
    placed.push(item);
  }
  close();
  return placed;
}

function DayTimeline({ day, tasks, onOpen }: { day: Date; tasks: Task[]; onOpen: (t: Task) => void }) {
  const { t, i18n } = useTranslation();
  const scroller = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const isToday = isSameDay(day, now);
  const placed = layoutDay(tasks);
  const fmtTime = (d: Date) => new Intl.DateTimeFormat(i18n.language, { hour: "2-digit", minute: "2-digit" }).format(d);
  // Open at the current hour today, otherwise at the first task (or the morning), with an hour of context above.
  useEffect(() => {
    const anchor = isToday ? now.getHours() * 60 : placed[0]?.top ?? 9 * 60;
    if (scroller.current) scroller.current.scrollTop = Math.max(0, ((anchor - 60) / 60) * HOUR_PX);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day.toDateString()]);
  const drag = useTimelineDrag(day, scroller);
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  // The check circle of a plain task: mark done (asked first, undo in the toast) or reopen.
  const toggleDone = async (task: Task) => {
    const groupId = task.groupId!;
    const done = task.status === "Done";
    if (!done && !(await confirm({ title: t("task.confirmDoneTitle"), text: task.title ?? undefined, confirmLabel: t("task.confirmDoneButton") }))) return;
    const refresh = () => Promise.all([
      queryClient.invalidateQueries({ queryKey: ["me", "tasks"] }),
      queryClient.invalidateQueries({ queryKey: ["groups", groupId, "tasks"] }),
    ]);
    try {
      await updateTaskStatus(groupId, task.id, done ? "ToDo" : "Done");
      await refresh();
      if (!done)
        toast.success(t("task.completedToast", { title: task.title }), {
          action: { label: t("task.undo"), onClick: () => void updateTaskStatus(groupId, task.id, task.status).then(refresh) },
          duration: 8000,
        });
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    }
  };
  const createAt = (hour: number) => {
    const due = new Date(day);
    due.setHours(hour, 0, 0, 0);
    newTask(due);
  };
  return (
    <div ref={scroller} className="relative mt-4 max-h-[440px] overflow-y-auto overscroll-contain rounded-lg border border-stone-200/80 dark:border-neutral-800">
      <div className="relative" style={{ height: 24 * HOUR_PX }}>
        {Array.from({ length: 24 }, (_, h) => (
          <button
            key={h}
            onClick={() => createAt(h)}
            title={t("calendar.addAt", { time: `${String(h).padStart(2, "0")}:00` })}
            className="group absolute inset-x-0 flex border-t border-stone-100 text-left first:border-t-0 hover:bg-stone-50 dark:border-neutral-800/80 dark:hover:bg-neutral-800/40"
            style={{ top: h * HOUR_PX, height: HOUR_PX }}
          >
            <span className="w-11 shrink-0 -translate-y-2 pr-2 text-right text-[10px] tabular-nums text-stone-400 group-first:translate-y-0.5">
              {h > 0 && `${String(h).padStart(2, "0")}:00`}
            </span>
            <Plus size={13} className="mt-1 text-stone-300 opacity-0 transition group-hover:opacity-100" />
          </button>
        ))}
        {placed.map(({ task, top: top0, length: length0, lane, lanes }) => {
          const hue = hueFor(task.groupId ?? "");
          const done = task.status === "Done";
          const live = drag.preview?.id === task.id ? drag.preview : null;
          const top = live?.top ?? top0;
          const length = live?.length ?? length0;
          const start = new Date(day);
          start.setHours(0, top, 0, 0);
          const short = (length / 60) * HOUR_PX < 34;
          const box = {
            top: (top / 60) * HOUR_PX + 1,
            left: `calc(2.75rem + (100% - 2.75rem - 4px) * ${lane / lanes})`,
            width: `calc((100% - 2.75rem - 4px) / ${lanes} - 2px)`,
          };
          // A plain deadline is a moment, not a span: a to-do chip with a check circle, moved but never stretched.
          if (!task.durationMinutes)
            return (
              <button
                key={task.id}
                onClick={() => !drag.consumeClick() && onOpen(task)}
                onPointerDown={(e) => drag.start(e, task, "move", top0, length0)}
                className={cn(
                  "absolute flex touch-pan-y select-none items-center gap-1.5 overflow-hidden rounded-md border bg-white px-1.5 text-left text-xs leading-none shadow-sm transition hover:bg-stone-50 dark:bg-neutral-900 dark:hover:bg-neutral-800",
                  done && "opacity-50",
                  live && "z-20 cursor-grabbing shadow-lg ring-2 ring-stone-900/20 dark:ring-white/30",
                  !live && task.groupId && "cursor-grab",
                )}
                style={{ ...box, height: 20, borderColor: `hsl(${hue} 45% 48% / 0.45)` }}
              >
                {/* The circle completes the task; the rest of the chip opens and drags it. */}
                <span
                  role="button"
                  tabIndex={0}
                  aria-label={done ? t("task.reopen") : t("status.complete")}
                  title={done ? t("task.reopen") : t("status.complete")}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => { e.stopPropagation(); void toggleDone(task); }}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); void toggleDone(task); } }}
                  className="-m-1 grid shrink-0 cursor-pointer place-items-center rounded-full p-1 transition hover:scale-110 hover:bg-stone-100 dark:hover:bg-neutral-800"
                >
                  <TaskMark task={task} />
                </span>
                <span className={cn("min-w-0 truncate font-medium text-stone-800 dark:text-neutral-100", done && "line-through")}>{task.title ?? t("task.noTitle")}</span>
                <span className={cn("ml-auto shrink-0 tabular-nums", task.isOverdue && !live ? "text-red-600 dark:text-red-400" : "text-stone-500 dark:text-neutral-400")}>{fmtTime(start)}</span>
              </button>
            );
          return (
            <button
              key={task.id}
              onClick={() => !drag.consumeClick() && onOpen(task)}
              onPointerDown={(e) => drag.start(e, task, "move", top0, length0)}
              className={cn(
                "absolute touch-pan-y select-none overflow-hidden rounded-md border-l-[3px] px-2 text-left text-xs leading-tight shadow-sm transition-[filter] hover:brightness-95 dark:hover:brightness-110",
                short ? "flex items-center gap-1.5 py-0" : "py-1",
                done && "opacity-50",
                live && "z-20 cursor-grabbing shadow-lg ring-2 ring-stone-900/20 dark:ring-white/30",
                !live && task.groupId && "cursor-grab",
              )}
              style={{
                ...box,
                height: Math.max(16, (length / 60) * HOUR_PX - 2),
                background: `hsl(${hue} 55% 52% / ${live ? 0.28 : 0.16})`,
                borderColor: `hsl(${hue} 45% 48%)`,
              }}
            >
              <span className={cn("block truncate font-semibold text-stone-800 dark:text-neutral-100", done && "line-through")}>{task.title ?? t("task.noTitle")}</span>
              <span className={cn("block shrink-0 truncate tabular-nums", task.isOverdue && !live ? "text-red-600 dark:text-red-400" : "text-stone-500 dark:text-neutral-400")}>
                {timeRange(start, length, i18n.language)}
              </span>
              {/* Bottom edge: drag to change the length. */}
              <span
                aria-hidden
                onPointerDown={(e) => drag.start(e, task, "resize", top0, length0)}
                className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize"
              />
            </button>
          );
        })}
        {isToday && (
          <div className="pointer-events-none absolute right-0 left-10 z-10 flex items-center" style={{ top: ((now.getHours() * 60 + now.getMinutes()) / 60) * HOUR_PX }}>
            <span className="-ml-1 h-2 w-2 rounded-full bg-red-500" />
            <span className="h-px flex-1 bg-red-500" />
          </div>
        )}
      </div>
    </div>
  );
}

type DragMode = "move" | "resize";

/**
 * Drag a block in the day view: the body moves the start, the bottom edge changes the length; 15-minute steps.
 * Mouse drags after 4 px; touch waits for a 300 ms hold so a swipe still scrolls. Saved on release, undo in the toast.
 */
function useTimelineDrag(day: Date, scroller: React.RefObject<HTMLDivElement | null>) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [preview, setPreview] = useState<{ id: string; top: number; length: number } | null>(null);
  const state = useRef<{
    task: Task; mode: DragMode; pointerId: number; y0: number; top0: number; length0: number;
    ready: boolean; active: boolean; timer?: number; top: number; length: number;
  } | null>(null);
  const clickBlocked = useRef(false);

  // While a touch drag is on, stop the page from scrolling under the finger.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const block = (e: TouchEvent) => { if (state.current?.ready) e.preventDefault(); };
    el.addEventListener("touchmove", block, { passive: false });
    return () => el.removeEventListener("touchmove", block);
  }, [scroller]);

  const reset = () => {
    window.clearTimeout(state.current?.timer);
    state.current = null;
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
  };
  const refresh = (groupId: string) =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["me", "tasks"] }),
      queryClient.invalidateQueries({ queryKey: ["groups", groupId, "tasks"] }),
    ]);
  const at = (minutes: number) => {
    const d = new Date(day);
    d.setHours(0, minutes, 0, 0);
    return d;
  };

  function onMove(e: PointerEvent) {
    const s = state.current;
    if (!s || e.pointerId !== s.pointerId) return;
    const dy = e.clientY - s.y0;
    if (!s.ready) {
      if (Math.abs(dy) > 8) reset(); // a swipe: let it scroll
      return;
    }
    if (!s.active && Math.abs(dy) < 4) return;
    s.active = true;
    const minutes = (dy / HOUR_PX) * 60;
    if (s.mode === "move") {
      s.top = Math.min(24 * 60 - SNAP, Math.max(0, Math.round((s.top0 + minutes) / SNAP) * SNAP));
      s.length = Math.min(s.length0, 24 * 60 - s.top);
    } else {
      const end = Math.min(24 * 60, Math.round((s.top0 + s.length0 + minutes) / SNAP) * SNAP);
      s.length = Math.max(MIN_BLOCK, end - s.top0);
    }
    setPreview({ id: s.task.id, top: s.top, length: s.length });
  }

  function onUp(e: PointerEvent) {
    const s = state.current;
    if (!s || e.pointerId !== s.pointerId) return;
    reset();
    if (!s.active) return setPreview(null);
    clickBlocked.current = true;
    void save(s);
  }
  function onCancel() {
    reset();
    setPreview(null);
  }

  async function save(s: NonNullable<typeof state.current>) {
    const { task } = s;
    const groupId = task.groupId!;
    const oldStart = new Date(task.dueDate);
    const oldDuration = task.durationMinutes ?? null;
    const body: UpdateTaskRequest = {};
    if (s.mode === "move") {
      if (s.top === s.top0) return setPreview(null);
      const start = at(s.top);
      // The server refuses a start in the past.
      if (start < new Date()) {
        setPreview(null);
        return toast.error(t("calendar.pastMove"));
      }
      body.dueDate = start.toISOString();
    } else {
      if (s.length === s.length0 && oldDuration !== null) return setPreview(null);
      body.durationMinutes = s.length;
    }
    try {
      await updateTask(groupId, task.id, body);
      await refresh(groupId);
      const undo = async () => {
        try {
          await updateTask(groupId, task.id, s.mode === "move" ? { dueDate: oldStart.toISOString() } : { durationMinutes: oldDuration ?? 0 });
          await refresh(groupId);
        } catch (error) {
          toast.error(getApiErrorMessage(error));
        }
      };
      // Moving back into the past would be refused, so no undo then.
      const canUndo = s.mode === "resize" || oldStart > new Date();
      toast.success(
        s.mode === "move" ? t("calendar.moved", { time: timeRange(at(s.top), null, i18n.language) }) : t("calendar.resized", { length: durationLabel(s.length, t) }),
        // One toast for all drags: each new move replaces it instead of stacking up.
        { id: "day-reschedule", action: canUndo ? { label: t("task.undo"), onClick: () => void undo() } : undefined, duration: canUndo ? 8000 : 4000 },
      );
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    } finally {
      setPreview(null);
    }
  }

  const start = (e: React.PointerEvent, task: Task, mode: DragMode, top0: number, length0: number) => {
    if (e.button !== 0 || !task.groupId || state.current) return;
    e.stopPropagation();
    const touch = e.pointerType === "touch";
    state.current = {
      task, mode, pointerId: e.pointerId, y0: e.clientY, top0, length0,
      ready: !touch, active: false, top: top0, length: length0,
    };
    if (touch)
      state.current.timer = window.setTimeout(() => {
        if (!state.current) return;
        state.current.ready = true;
        navigator.vibrate?.(10);
        setPreview({ id: task.id, top: top0, length: length0 });
      }, 300);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
  };

  return {
    preview,
    start,
    /** True once after a drag, so the release does not also open the task. */
    consumeClick: () => {
      const blocked = clickBlocked.current;
      clickBlocked.current = false;
      return blocked;
    },
  };
}

export function CalendarPage() {
  const { t, i18n } = useTranslation();
  const split = useSplitTasks();
  const personalId = usePersonalQuery().data?.groupId;
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const today = new Date();
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [selected, setSelected] = useState(today);
  const [direction, setDirection] = useState(0);
  const { open, dialogs } = useTaskDialogs();
  // A display preference, so localStorage is fine here.
  const [view, setViewState] = useState<"list" | "day">(() => (localStorage.getItem(VIEW_KEY) === "day" ? "day" : "list"));
  const setView = (v: "list" | "day") => {
    localStorage.setItem(VIEW_KEY, v);
    setViewState(v);
  };

  const tasks = scope === "mine" ? [...split.personal, ...split.projectMine] : [...split.personal, ...split.projectAll];
  const days = monthGrid(month);
  const fmt = (o: Intl.DateTimeFormatOptions, d: Date) => new Intl.DateTimeFormat(i18n.language, o).format(d);
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const weekdays = Array.from({ length: 7 }, (_, i) => fmt({ weekday: "short" }, new Date(2024, 0, 1 + i)));
  const tasksOn = (day: Date) => tasks.filter((x) => isSameDay(new Date(x.dueDate), day)).sort((a, b) => Date.parse(a.dueDate) - Date.parse(b.dueDate));
  const go = (delta: number) => {
    setDirection(delta);
    setMonth(new Date(month.getFullYear(), month.getMonth() + delta, 1));
  };
  const goToday = () => {
    setDirection(today < month ? -1 : 1);
    setMonth(new Date(today.getFullYear(), today.getMonth(), 1));
    setSelected(today);
  };
  const onCurrentMonth = month.getFullYear() === today.getFullYear() && month.getMonth() === today.getMonth();
  const dayTasks = tasksOn(selected);
  const newOnSelected = () => {
    const due = new Date(selected);
    due.setHours(18, 0, 0, 0);
    newTask(due);
  };

  return (
    <motion.div {...pageMotion}>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1">
          <button onClick={() => go(-1)} aria-label={t("calendar.prev")} className="rounded-lg p-2 text-stone-500 transition hover:bg-stone-200/60 hover:text-stone-900 dark:hover:bg-neutral-800 dark:hover:text-white">
            <ChevronLeft size={20} />
          </button>
          <h1 className="min-w-[210px] text-center text-[26px] font-semibold tracking-tight">{cap(fmt({ month: "long", year: "numeric" }, month))}</h1>
          <button onClick={() => go(1)} aria-label={t("calendar.next")} className="rounded-lg p-2 text-stone-500 transition hover:bg-stone-200/60 hover:text-stone-900 dark:hover:bg-neutral-800 dark:hover:text-white">
            <ChevronRight size={20} />
          </button>
          {!onCurrentMonth && (
            <Button variant="secondary" className="ml-2 px-3 py-1.5" onClick={goToday}>
              {t("calendar.today")}
            </Button>
          )}
        </div>
        <Segmented
          value={scope}
          onChange={setScope}
          options={[
            { value: "mine", label: t("calendar.mine") },
            { value: "all", label: t("calendar.all") },
          ]}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
        <Card className="overflow-hidden">
          <div className="grid grid-cols-7 border-b border-stone-200/80 text-center text-[11px] font-medium uppercase tracking-wider dark:border-neutral-800">
            {weekdays.map((day, i) => (
              <div key={day} className={cn("py-2.5", i >= 5 ? "text-red-500/80 dark:text-red-400/80" : "text-stone-500 dark:text-neutral-400")}>
                {day}
              </div>
            ))}
          </div>
          <div className="relative overflow-hidden">
            <AnimatePresence initial={false} mode="popLayout" custom={direction}>
              <motion.div
                key={month.toISOString()}
                custom={direction}
                initial={{ opacity: 0, x: direction * 40 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: direction * -40 }}
                transition={{ duration: 0.22, ease: "easeOut" }}
                className="grid grid-cols-7"
              >
                {days.map((day, i) => {
                  const items = tasksOn(day);
                  const inMonth = day.getMonth() === month.getMonth();
                  const isToday = isSameDay(day, today);
                  const isSelected = isSameDay(day, selected);
                  return (
                    <button
                      key={i}
                      onClick={() => setSelected(day)}
                      className={cn(
                        "group relative flex min-h-[78px] flex-col border-b border-r border-stone-100 p-1.5 text-left transition sm:min-h-[104px] dark:border-neutral-800",
                        (i + 1) % 7 === 0 && "border-r-0",
                        isWeekend(day) && "bg-stone-50/80 dark:bg-neutral-950/40",
                        !inMonth && "opacity-45",
                        isSelected ? "bg-stone-100 ring-2 ring-inset ring-stone-900/70 dark:bg-neutral-800/70 dark:ring-white/60" : "hover:bg-stone-50 dark:hover:bg-neutral-800/40",
                      )}
                    >
                      <span
                        className={cn(
                          "mb-1 grid h-6 w-6 place-items-center self-end rounded-full text-xs tabular-nums",
                          isToday
                            ? "bg-stone-900 font-semibold text-white dark:bg-white dark:text-stone-900"
                            : isWeekend(day)
                              ? "text-red-500/90 dark:text-red-400/90"
                              : "text-stone-700 dark:text-neutral-300",
                        )}
                      >
                        {day.getDate()}
                      </span>
                      {/* Phones: colored dots; wider screens: task titles. */}
                      <div className="flex flex-wrap gap-1 sm:hidden">
                        {items.slice(0, 4).map((task) => (
                          <span key={task.id} className="h-1.5 w-1.5 rounded-full" style={{ background: task.isOverdue ? "#ef4444" : colorFor(task.groupId ?? "") }} />
                        ))}
                      </div>
                      <div className="hidden space-y-1 sm:block">
                        {items.slice(0, 2).map((task) => (
                          <span
                            key={task.id}
                            className={cn(
                              "flex items-center gap-1.5 truncate rounded px-1.5 py-0.5 text-[11px] font-medium",
                              task.status === "Done" && "line-through opacity-50",
                              task.isOverdue ? "bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300" : "bg-white text-stone-700 shadow-[0_0_0_1px_rgba(28,25,23,0.06)] dark:bg-neutral-800 dark:text-neutral-200",
                            )}
                          >
                            <TaskMark task={task} />
                            <span className="truncate">{task.title}</span>
                          </span>
                        ))}
                        {items.length > 2 && <span className="block px-1.5 text-[11px] text-stone-500">{t("calendar.more", { count: items.length - 2 })}</span>}
                      </div>
                    </button>
                  );
                })}
              </motion.div>
            </AnimatePresence>
          </div>
        </Card>

        <Card className="h-fit p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-stone-400">{isSameDay(selected, today) ? t("calendar.today") : cap(fmt({ weekday: "long" }, selected))}</p>
              <h2 className="mt-0.5 text-lg font-semibold">{fmt({ day: "numeric", month: "long" }, selected)}</h2>
            </div>
            <div className="flex rounded-lg bg-stone-100 p-0.5 dark:bg-neutral-800" role="group" aria-label={t("calendar.view")}>
              {(["list", "day"] as const).map((v) => (
                <button
                  key={v}
                  onClick={() => setView(v)}
                  aria-pressed={view === v}
                  title={t(`calendar.view_${v}`)}
                  aria-label={t(`calendar.view_${v}`)}
                  className={cn(
                    "grid h-7 w-8 place-items-center rounded-md transition",
                    view === v ? "bg-white text-stone-900 shadow-sm dark:bg-neutral-600 dark:text-white" : "text-stone-400 hover:text-stone-700 dark:hover:text-neutral-200",
                  )}
                >
                  {v === "list" ? <List size={15} /> : <CalendarClock size={15} />}
                </button>
              ))}
            </div>
          </div>
          {view === "day" ? (
            <DayTimeline day={selected} tasks={dayTasks} onOpen={open} />
          ) : (
          <div className="mt-4 space-y-2">
            {dayTasks.length ? (
              dayTasks.map((task) => (
                <button
                  key={task.id}
                  onClick={() => open(task)}
                  className="flex w-full items-start gap-2.5 rounded-lg border border-stone-200/80 px-3 py-2 text-left transition hover:border-stone-300 hover:bg-stone-50 dark:border-neutral-800 dark:hover:bg-neutral-800/50"
                >
                  <TaskMark task={task} className={task.durationMinutes ? "mt-1.5 h-2 w-2" : "mt-1"} />
                  <span className="min-w-0">
                    <span className={cn("block truncate text-sm font-medium", task.status === "Done" && "line-through opacity-50")}>{task.title}</span>
                    <span className={cn("text-xs", task.isOverdue ? "text-red-600" : "text-stone-500 dark:text-neutral-400")}>
                      {task.durationMinutes ? timeRange(new Date(task.dueDate), task.durationMinutes, i18n.language) : fmt({ hour: "2-digit", minute: "2-digit" }, new Date(task.dueDate))}
                      {task.groupName && task.groupId !== personalId ? ` · ${task.groupName}` : ` · ${t("task.personal")}`}
                    </span>
                  </span>
                </button>
              ))
            ) : (
              <p className="py-3 text-sm text-stone-500 dark:text-neutral-400">{t("calendar.free")}</p>
            )}
          </div>
          )}
          <Button variant="secondary" className="mt-4 w-full" onClick={newOnSelected} icon={<Plus size={15} />}>
            {t("calendar.addOnDay")}
          </Button>
        </Card>
      </div>
      {dialogs}
    </motion.div>
  );
}
