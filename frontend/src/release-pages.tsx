import { type FormEvent, type PointerEvent as ReactPointerEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useMatch, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import { ArrowLeft, Check, ChevronRight, Disc3, Lock, MessageSquare, Music2, PartyPopper, Pencil, Plus, Trash2, X } from "lucide-react";
import { Button, Card, EmptyState, Input, PageHeader, Skeleton } from "./components";
import { DueDatePicker } from "./date-picker";
import { TracksSection } from "./track-pages";
import { useConfirm } from "./confirm";
import { getApiErrorMessage } from "./api/client";
import { GroupProvider, useGroupId, usePersonalQuery } from "./api/hooks";
import { WhereChooser } from "./task-modals";
import {
  useAddStepMutation,
  useCreateReleaseMutation,
  useDeleteReleaseMutation,
  useDeleteStepMutation,
  useMyReleasesQuery,
  useReleaseQuery,
  useReleasesQuery,
  useReorderStepsMutation,
  useUpdateReleaseMutation,
  useUpdateStepMutation,
} from "./api/releases";
import { cn, colorFor, pageMotion, isTouch } from "./lib";
import type { MyRelease, ReleaseDetails, ReleaseStep, Task } from "./types";

const DAY = 86_400_000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
// The default release date matches the "in a month" preset, so that chip starts selected.
const inOneMonth = () => {
  const d = new Date();
  d.setMonth(d.getMonth() + 1);
  return evening(d);
};
const addDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
/** Release days are picked as days; 18:00 local keeps them on that day in every time zone view. */
const evening = (d: Date) => {
  const x = new Date(d);
  x.setHours(18, 0, 0, 0);
  return x;
};
// Default steps of a new release and where each falls between today (0) and the release day (1),
// so a release a month away still starts with future deadlines.
const BASE_STEPS: [string, number][] = [
  ["release.stepBeat", 0.2],
  ["release.stepRecording", 0.4],
  ["release.stepMixing", 0.6],
  ["release.stepCover", 0.7],
  ["release.stepRelease", 1],
];

function useWhen() {
  const { t, i18n } = useTranslation();
  return (iso: string) => {
    const d = new Date(iso);
    const days = Math.round((startOfDay(d).getTime() - startOfDay(new Date()).getTime()) / DAY);
    const date = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "long" }).format(d);
    const rel = days > 0 ? t("release.inDays", { count: days }) : days === 0 ? t("release.today") : t("release.released");
    return { date, rel };
  };
}

/**
 * A release opens from its project (/p/:g/releases/:id) or from the global releases page (/releases/:g/:id),
 * which is the only home of personal releases. Links and "back" stay on the side the user came from.
 */
function useReleasePaths() {
  const g = useGroupId();
  const global = !!useMatch("/releases/*");
  return {
    list: global ? "/releases" : `/p/${g}/releases`,
    one: (id: string) => (global ? `/releases/${g}/${id}` : `/p/${g}/releases/${id}`),
  };
}

// ---------- list ----------

export function ReleasesPage() {
  const { t } = useTranslation();
  const releases = useReleasesQuery();
  const when = useWhen();
  const [creating, setCreating] = useState(false);

  return (
    <motion.div {...pageMotion}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{t("project.releases")}</h2>
        <Button onClick={() => setCreating(true)} icon={<Plus size={16} />}>
          {t("release.new")}
        </Button>
      </div>
      {releases.isPending ? (
        <div className="space-y-2">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ) : !releases.data?.length ? (
        <EmptyState
          icon={<Disc3 size={22} />}
          title={t("release.emptyTitle")}
          text={t("release.emptyText")}
          action={<Button onClick={() => setCreating(true)} icon={<Plus size={16} />}>{t("release.new")}</Button>}
        />
      ) : (
        <Card className="divide-y divide-stone-100 dark:divide-neutral-800">
          {releases.data.map((r) => {
            const w = when(r.releaseDate);
            return (
              <Link
                key={r.id}
                to={r.id}
                className="flex items-center gap-4 px-4 py-3.5 transition first:rounded-t-xl last:rounded-b-xl hover:bg-stone-50 dark:hover:bg-neutral-800/40"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 font-medium">
                    <span className="truncate">{r.title}</span>
                    {r.stepCount > 0 && r.doneCount === r.stepCount && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        <Check size={12} strokeWidth={3} /> {t("release.ready")}
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-sm text-stone-500 dark:text-neutral-400">
                    {w.date} · {w.rel} · {t("release.progress", { done: r.doneCount, total: r.stepCount })}
                  </p>
                  <div className="mt-2 h-1 overflow-hidden rounded-full bg-stone-100 dark:bg-neutral-800">
                    <div
                      className="h-full rounded-full bg-stone-900 dark:bg-neutral-100"
                      style={{ width: `${r.stepCount ? (r.doneCount / r.stepCount) * 100 : 0}%` }}
                    />
                  </div>
                </div>
                <ChevronRight size={18} className="shrink-0 text-stone-400" />
              </Link>
            );
          })}
        </Card>
      )}
      <ReleaseModal open={creating} onClose={() => setCreating(false)} />
    </motion.div>
  );
}

// ---------- all releases (menu "Releases") ----------

/** Personal releases and those of every project in one place, soonest first; finished ones below. */
export function MyReleasesPage() {
  const { t } = useTranslation();
  const releases = useMyReleasesQuery();
  const personal = usePersonalQuery().data?.groupId;
  const [creating, setCreating] = useState(false);
  const [target, setTarget] = useState<string | null>(null);
  const today = startOfDay(new Date()).getTime();
  const upcoming = (releases.data ?? []).filter((r) => new Date(r.releaseDate).getTime() >= today);
  const out = (releases.data ?? []).filter((r) => new Date(r.releaseDate).getTime() < today).reverse();
  const create = () => {
    setTarget(personal ?? null);
    setCreating(true);
  };
  const newButton = (
    <Button onClick={create} disabled={!personal} icon={<Plus size={16} />}>
      {t("release.new")}
    </Button>
  );

  return (
    <motion.div {...pageMotion}>
      <PageHeader title={t("nav.releases")} description={t("release.allDescription")} action={newButton} />
      {releases.isPending ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
        </div>
      ) : !releases.data?.length ? (
        <EmptyState icon={<Disc3 size={22} />} title={t("release.emptyTitle")} text={t("release.emptyAllText")} action={newButton} />
      ) : (
        <div className="space-y-8">
          {upcoming.length > 0 && <ReleaseGrid releases={upcoming} />}
          {out.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-stone-400 dark:text-neutral-500">{t("release.outSection")}</h2>
              <ReleaseGrid releases={out} />
            </section>
          )}
        </div>
      )}
      {target && (
        <GroupProvider value={target}>
          <ReleaseModal
            open={creating}
            onClose={() => setCreating(false)}
            where={<WhereChooser value={target} onChange={setTarget} />}
          />
        </GroupProvider>
      )}
    </motion.div>
  );
}

function ReleaseGrid({ releases }: { releases: MyRelease[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {releases.map((r) => (
        <ReleaseCard key={r.id} release={r} />
      ))}
    </div>
  );
}

function ReleaseCard({ release: r }: { release: MyRelease }) {
  const { t } = useTranslation();
  const w = useWhen()(r.releaseDate);
  const ready = r.stepCount > 0 && r.doneCount === r.stepCount;
  return (
    <Link
      to={`/releases/${r.groupId}/${r.id}`}
      className="group block rounded-2xl border border-stone-200/80 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-stone-300 hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-700"
    >
      <div className="flex items-start gap-3">
        {/* Cover placeholder in the project's colour; personal releases stay neutral. */}
        <span
          className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-white shadow-inner"
          style={{ background: r.isPersonal ? "linear-gradient(135deg,#44403c,#1c1917)" : `linear-gradient(135deg, ${colorFor(r.groupId)}, #1c1917)` }}
        >
          <Disc3 size={22} className="transition-transform duration-700 group-hover:rotate-180" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2">
            <span className="truncate font-semibold">{r.title}</span>
            {ready && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <Check size={12} strokeWidth={3} /> {t("release.ready")}
              </span>
            )}
          </p>
          <p className="mt-0.5 truncate text-sm text-stone-500 dark:text-neutral-400">
            {w.date} · {w.rel}
          </p>
          <span className="mt-1.5 inline-flex max-w-full items-center gap-1.5 rounded-full bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-600 dark:bg-neutral-800 dark:text-neutral-300">
            {r.isPersonal ? <Lock size={11} /> : <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: colorFor(r.groupId) }} />}
            <span className="truncate">{r.isPersonal ? t("task.personal") : r.groupName}</span>
          </span>
        </div>
        <ChevronRight size={18} className="mt-1 shrink-0 text-stone-300 transition group-hover:translate-x-0.5 group-hover:text-stone-500" />
      </div>
      <div className="mt-4 h-1 overflow-hidden rounded-full bg-stone-100 dark:bg-neutral-800">
        <div className="h-full rounded-full bg-stone-900 dark:bg-neutral-100" style={{ width: `${r.stepCount ? (r.doneCount / r.stepCount) * 100 : 0}%` }} />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-500 dark:text-neutral-400">
        <span>{t("release.progress", { done: r.doneCount, total: r.stepCount })}</span>
        <span className="inline-flex items-center gap-1">
          <Music2 size={12} /> {t("release.tracks", { count: r.trackCount })}
        </span>
        {r.openNotes > 0 && (
          <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
            <MessageSquare size={12} /> {t("track.openComments", { count: r.openNotes })}
          </span>
        )}
      </div>
    </Link>
  );
}

// ---------- create / edit ----------

function ReleaseModal({
  open,
  onClose,
  release,
  where,
}: {
  open: boolean;
  onClose: () => void;
  release?: ReleaseDetails;
  /** Chooser of the project or personal space, for a release created outside a project. */
  where?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const paths = useReleasePaths();
  const confirm = useConfirm();
  const create = useCreateReleaseMutation();
  const update = useUpdateReleaseMutation();
  const remove = useDeleteReleaseMutation();
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(inOneMonth);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(release?.title ?? "");
    setDate(release ? new Date(release.releaseDate) : inOneMonth());
    setTouched(false);
  }, [open, release]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const presets = ([["release.in1m", 1], ["release.in2m", 2], ["release.in3m", 3]] as const).map(([key, months]) => {
    const d = new Date();
    d.setMonth(d.getMonth() + months);
    return { label: t(key), date: evening(d) };
  });
  const busy = create.isPending || update.isPending;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!title.trim()) return;
    const releaseDate = evening(date);
    if (release) {
      update.mutate(
        { id: release.id, title: title.trim(), releaseDate: releaseDate.toISOString() },
        { onSuccess: onClose, onError: (err) => toast.error(getApiErrorMessage(err)) },
      );
      return;
    }
    const span = Math.round((startOfDay(releaseDate).getTime() - startOfDay(new Date()).getTime()) / DAY);
    const steps = BASE_STEPS.map(([key, part]) => ({
      title: t(key),
      dueDate: (part === 1 ? releaseDate : evening(addDays(new Date(), Math.max(1, Math.round(span * part))))).toISOString(),
    }));
    create.mutate(
      { title: title.trim(), releaseDate: releaseDate.toISOString(), steps },
      {
        onSuccess: ({ id }) => {
          onClose();
          navigate(paths.one(id));
        },
        onError: (err) => toast.error(getApiErrorMessage(err)),
      },
    );
  };

  const deleteRelease = async () => {
    if (!release) return;
    const ok = await confirm({
      title: t("release.deleteReleaseTitle", { title: release.title }),
      text: t("release.deleteReleaseText", { count: release.steps.length }),
      confirmLabel: t("common.delete"),
      danger: true,
    });
    if (!ok) return;
    remove.mutate(release.id, {
      onSuccess: () => {
        toast.success(t("release.deleted", { title: release.title }));
        onClose();
        navigate(paths.list);
      },
      onError: (err) => toast.error(getApiErrorMessage(err)),
    });
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-stone-950/30 p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        >
          <motion.form
            onSubmit={submit}
            initial={{ y: 12, scale: 0.97 }}
            animate={{ y: 0, scale: 1 }}
            exit={{ y: 12, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
            className="w-full max-w-md"
          >
            <Card className="space-y-5 p-6 shadow-2xl">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">{release ? t("release.editTitle") : t("release.new")}</h2>
                <button type="button" aria-label={t("common.close")} onClick={onClose} className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 dark:hover:bg-neutral-800">
                  <X size={18} />
                </button>
              </div>
              {where}
              <label className="block">
                <span className="mb-1.5 block text-sm text-stone-500 dark:text-neutral-400">{t("release.name")}</span>
                <Input
                  autoFocus={!isTouch}
                  value={title}
                  maxLength={100}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t("release.namePlaceholder")}
                  className={cn(touched && !title.trim() && "border-red-500 focus:border-red-500")}
                />
              </label>
              <div>
                <span className="mb-1.5 block text-sm text-stone-500 dark:text-neutral-400">{t("release.date")}</span>
                <DueDatePicker value={date} onChange={setDate} presets={presets} hideTime allowPast={!!release} />
              </div>
              <p className="rounded-xl bg-stone-100 px-3 py-2.5 text-sm text-stone-500 dark:bg-neutral-800 dark:text-neutral-400">
                {release ? t("release.shiftNote") : t("release.baseNote")}
              </p>
              <div className="flex items-center gap-2">
                {release && (
                  <Button type="button" variant="ghost" onClick={() => void deleteRelease()} icon={<Trash2 size={15} />} className="text-red-600 hover:text-red-700 dark:text-red-400">
                    {t("release.deleteRelease")}
                  </Button>
                )}
                <div className="flex-1" />
                <Button type="button" variant="secondary" onClick={onClose}>
                  {t("common.cancel")}
                </Button>
                <Button type="submit" disabled={busy}>
                  {release ? t("common.save") : t("common.create")}
                </Button>
              </div>
            </Card>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ---------- one release ----------

export function ReleasePage() {
  const { t } = useTranslation();
  const { releaseId } = useParams<{ releaseId: string }>();
  const query = useReleaseQuery(releaseId!);
  const when = useWhen();
  const paths = useReleasePaths();
  const isPersonal = useGroupId() === usePersonalQuery().data?.groupId;
  const [editing, setEditing] = useState(false);

  if (query.isPending)
    return (
      <div className="space-y-3">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-56" />
      </div>
    );
  if (!query.data)
    return (
      <EmptyState
        icon={<Disc3 size={22} />}
        title={t("release.notFound")}
        action={
          <Link to={paths.list} className="text-sm font-medium underline underline-offset-4">
            {t("release.back")}
          </Link>
        }
      />
    );

  const release = query.data;
  const done = release.steps.filter((s) => s.done).length;
  const w = when(release.releaseDate);

  return (
    <motion.div {...pageMotion}>
      <Link to={paths.list} className="mb-3 inline-flex items-center gap-1.5 text-sm text-stone-500 hover:text-stone-900 dark:text-neutral-400 dark:hover:text-white">
        <ArrowLeft size={15} /> {t("release.back")}
      </Link>
      <StepBoard release={release}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="break-words text-2xl font-semibold tracking-tight">{release.title}</h2>
            <p className="mt-0.5 text-stone-500 dark:text-neutral-400">
              {t("release.out", { date: w.date })} · {w.rel}
            </p>
            {isPersonal && (
              <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-600 dark:bg-neutral-800 dark:text-neutral-300">
                <Lock size={11} /> {t("release.personalBadge")}
              </span>
            )}
          </div>
          <Button variant="secondary" onClick={() => setEditing(true)} icon={<Pencil size={14} />}>
            <span className="hidden sm:inline">{t("common.change")}</span>
          </Button>
        </div>
        <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-stone-100 dark:bg-neutral-800">
          <motion.div
            className="h-full rounded-full bg-stone-900 dark:bg-neutral-100"
            animate={{ width: `${release.steps.length ? (done / release.steps.length) * 100 : 0}%` }}
          />
        </div>
        <p className="mt-1.5 text-sm text-stone-500 dark:text-neutral-400">
          {t("release.progressLong", { done, total: release.steps.length })}
        </p>
      </StepBoard>
      <AnimatePresence>{release.steps.length > 0 && done === release.steps.length && <ReleaseDone release={release} />}</AnimatePresence>
      <TracksSection release={release} />
      <ReleaseModal open={editing} onClose={() => setEditing(false)} release={release} />
    </motion.div>
  );
}

/** Shown once every step is done: what was achieved and what to do next. Bursts only when it just happened. */
function ReleaseDone({ release }: { release: ReleaseDetails }) {
  const { t } = useTranslation();
  const when = useWhen();
  const paths = useReleasePaths();
  const [creating, setCreating] = useState(false);
  // Opening an already finished release shows the card quietly; finishing it here plays the burst.
  const [burst] = useState(() => justFinished.delete(release.id));
  const w = when(release.releaseDate);
  const first = Math.min(...release.steps.map((s) => new Date(s.dueDate).getTime()));
  const prepDays = Math.max(0, Math.round((startOfDay(new Date(release.releaseDate)).getTime() - startOfDay(new Date(first)).getTime()) / DAY));
  const left = Math.round((startOfDay(new Date(release.releaseDate)).getTime() - startOfDay(new Date()).getTime()) / DAY);
  const stats = [
    [t("release.statSteps"), String(release.steps.length)],
    [t("release.statPrep"), t("release.days", { count: prepDays })],
    left > 0 ? [t("release.statLeft"), t("release.days", { count: left })] : [t("release.statOut"), w.date],
  ];

  return (
    <motion.div
      initial={burst ? { opacity: 0, y: 16, scale: 0.96 } : false}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 8 }}
      transition={{ type: "spring", stiffness: 260, damping: 22, delay: burst ? 0.25 : 0 }}
      className="mt-4"
    >
      <Card className="relative overflow-hidden p-5 sm:p-6">
        <div className="flex items-start gap-4">
          <div className="relative grid h-12 w-12 shrink-0 place-items-center">
            {burst &&
              Array.from({ length: 12 }, (_, i) => {
                const a = (i / 12) * Math.PI * 2;
                return (
                  <motion.span
                    key={i}
                    aria-hidden="true"
                    className={cn("absolute h-1.5 w-1.5 rounded-full", i % 3 === 0 ? "bg-emerald-500" : i % 3 === 1 ? "bg-amber-400" : "bg-stone-900 dark:bg-neutral-100")}
                    initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                    animate={{ x: Math.cos(a) * 46, y: Math.sin(a) * 46, opacity: 0, scale: 0.4 }}
                    transition={{ duration: 0.9, ease: "easeOut", delay: 0.35 }}
                  />
                );
              })}
            <motion.div
              initial={burst ? { scale: 0, rotate: -40 } : false}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: "spring", stiffness: 300, damping: 14, delay: burst ? 0.3 : 0 }}
              className="grid h-12 w-12 place-items-center rounded-full bg-emerald-500 text-white"
            >
              <PartyPopper size={22} />
            </motion.div>
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-lg font-semibold">{t("release.doneTitle")}</h3>
            <p className="mt-0.5 text-stone-500 dark:text-neutral-400">
              {t("release.doneText", { title: release.title })} {left > 0 ? t("release.doneWaiting", { date: w.date }) : t("release.doneOut")}
            </p>
            <dl className="mt-4 grid grid-cols-3 gap-2">
              {stats.map(([label, value]) => (
                <div key={label} className="rounded-xl bg-stone-100 px-3 py-2 dark:bg-neutral-800">
                  <dt className="text-xs text-stone-500 dark:text-neutral-400">{label}</dt>
                  <dd className="mt-0.5 font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={() => setCreating(true)} icon={<Plus size={16} />}>
                {t("release.nextRelease")}
              </Button>
              <Link
                to={paths.list}
                className="inline-flex items-center rounded-xl px-3 py-2 text-sm font-medium text-stone-600 hover:bg-stone-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
              >
                {t("release.back")}
              </Link>
            </div>
          </div>
        </div>
      </Card>
      <ReleaseModal open={creating} onClose={() => setCreating(false)} />
    </motion.div>
  );
}

// Releases whose last step was marked done in this tab; their card plays the burst once.
const justFinished = new Set<string>();

/** "Move the deadline" for an overdue release step: it stays the same step of the same release. */
export function MoveStepModal({ task, onClose }: { task: Task | null; onClose: () => void }) {
  const { t } = useTranslation();
  const update = useUpdateStepMutation();
  const [date, setDate] = useState(() => evening(addDays(new Date(), 1)));
  useEffect(() => {
    if (task) setDate(evening(addDays(new Date(), 1)));
  }, [task]);
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!task?.releaseId) return;
    update.mutate(
      { releaseId: task.releaseId, stepId: task.id, dueDate: date.toISOString() },
      { onSuccess: onClose, onError: (err) => toast.error(getApiErrorMessage(err)) },
    );
  };
  return (
    <AnimatePresence>
      {task && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 grid place-items-center bg-stone-950/30 p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        >
          <motion.form
            onSubmit={save}
            initial={{ y: 12, scale: 0.97 }}
            animate={{ y: 0, scale: 1 }}
            exit={{ y: 12, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
            className="w-full max-w-md"
          >
            <Card className="space-y-4 p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold">{t("release.moveDue")}</h2>
                  <p className="mt-0.5 flex items-center gap-1.5 text-sm text-stone-500 dark:text-neutral-400">
                    <span className="truncate">{task.title}</span> · <Disc3 size={13} className="shrink-0" /> <span className="truncate">{task.releaseTitle}</span>
                  </p>
                </div>
                <button type="button" aria-label={t("common.close")} onClick={onClose} className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 dark:hover:bg-neutral-800">
                  <X size={18} />
                </button>
              </div>
              <DueDatePicker value={date} onChange={setDate} />
              <p className="rounded-xl bg-stone-100 px-3 py-2.5 text-sm text-stone-500 dark:bg-neutral-800 dark:text-neutral-400">{t("release.moveNote")}</p>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={onClose}>
                  {t("common.cancel")}
                </Button>
                <Button type="submit" disabled={update.isPending}>
                  {t("common.save")}
                </Button>
              </div>
            </Card>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const PANEL_WIDTH = 300;

/** The circles of a release: click opens a small panel beside the card, drag reorders, "+" adds a step. */
function StepBoard({ release, children }: { release: ReleaseDetails; children: React.ReactNode }) {
  const { t, i18n } = useTranslation();
  const addStep = useAddStepMutation();
  const reorder = useReorderStepsMutation();
  const [openId, setOpenId] = useState<string | null>(null);
  // While a drag or a reorder request is in flight the local order wins over the server's.
  const [order, setOrder] = useState<string[] | null>(null);
  const [draftTitle, setDraftTitle] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);

  useEffect(() => setOrder(null), [release]);
  useEffect(() => setDraftTitle(null), [openId]);

  const byId = new Map(release.steps.map((s) => [s.id, s]));
  const steps = order ? order.map((id) => byId.get(id)).filter((s): s is ReleaseStep => !!s) : release.steps;
  const lastDone = steps.reduce((last, s, i) => (s.done ? i : last), -1);
  // A finished release takes no new steps; reopening a step brings the "+" back.
  const finished = steps.length > 0 && steps.every((s) => s.done);
  const now = new Date();
  const open = steps.find((s) => s.id === openId) ?? null;
  const short = (iso: string) => new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "short" }).format(new Date(iso));

  // ----- drag to reorder (mouse: move 5 px; touch: hold 300 ms, so a swipe still scrolls the row) -----
  const drag = useRef<{ id: string; x: number; y: number; active: boolean; timer?: number; ids: string[] } | null>(null);
  const startDrag = (pointerId: number) => {
    if (!drag.current) return;
    drag.current.active = true;
    setDragId(drag.current.id);
    rowRef.current?.setPointerCapture?.(pointerId);
  };
  const onPointerDown = (e: ReactPointerEvent, id: string) => {
    if (e.button !== 0) return;
    drag.current = { id, x: e.clientX, y: e.clientY, active: false, ids: steps.map((s) => s.id) };
    if (e.pointerType !== "mouse") drag.current.timer = window.setTimeout(() => startDrag(e.pointerId), 300);
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dist = Math.hypot(e.clientX - d.x, e.clientY - d.y);
    if (!d.active) {
      if (e.pointerType !== "mouse") {
        if (dist > 8) {
          window.clearTimeout(d.timer);
          drag.current = null;
        }
        return;
      }
      if (dist < 5) return;
      startDrag(e.pointerId);
    }
    // Move the dragged circle to the slot under the pointer.
    const cells = Array.from(rowRef.current?.querySelectorAll<HTMLElement>("[data-step]") ?? []);
    const index = cells.findIndex((c) => {
      const r = c.getBoundingClientRect();
      return e.clientX < r.right;
    });
    const target = index === -1 ? cells.length - 1 : index;
    const ids = d.ids.filter((x) => x !== d.id);
    ids.splice(target, 0, d.id);
    if (ids.join() !== d.ids.join()) {
      d.ids = ids;
      setOrder(ids);
    }
  };
  // The row gets every pointerup: a drag captures the pointer, so the circle itself may not see it.
  const onPointerUp = (e: ReactPointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const id = d.id;
    window.clearTimeout(d.timer);
    if (d.active) {
      setDragId(null);
      if (d.ids.join() !== release.steps.map((s) => s.id).join())
        reorder.mutate(
          { releaseId: release.id, stepIds: d.ids },
          { onError: (err) => (setOrder(null), toast.error(getApiErrorMessage(err))) },
        );
      else setOrder(null);
    } else if (e.type === "pointerup") setOpenId((cur) => (cur === id ? null : id));
  };

  const add = () => {
    const last = steps.at(-1);
    addStep.mutate(
      { releaseId: release.id, title: t("release.newStep"), dueDate: last?.dueDate ?? release.releaseDate },
      { onSuccess: ({ id }) => setOpenId(id), onError: (err) => toast.error(getApiErrorMessage(err)) },
    );
  };

  // Close on a click outside the panel and the circles, and on Escape.
  useEffect(() => {
    if (!openId) return;
    const onDown = (e: PointerEvent) => {
      const el = e.target as Element;
      if (!el.closest("[data-step-panel], [data-step], [role=dialog], [role=alertdialog]")) setOpenId(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenId(null);
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [openId]);

  return (
    // With the panel open on a wide screen the card makes room for it; the circles re-spread smoothly.
    <div className="relative flex items-start gap-6" ref={cardRef}>
      <Card className="min-w-0 flex-1 p-5 sm:p-6">
        {children}
        <div className="-mx-5 mt-5 overflow-x-auto px-5 pb-2 pt-1 sm:-mx-6 sm:px-6" style={{ overflowX: dragId ? "hidden" : undefined }}>
          <div ref={rowRef} className="flex min-w-full" onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
            {steps.map((step, i) => {
              const late = !step.done && new Date(step.dueDate) < now;
              const title = step.id === openId && draftTitle !== null ? draftTitle : step.title;
              return (
                <motion.div
                  layout
                  transition={{ type: "spring", stiffness: 500, damping: 35 }}
                  key={step.id}
                  data-step={step.id}
                  onPointerDown={(e) => onPointerDown(e, step.id)}
                  className={cn(
                    "group relative min-w-[84px] flex-1 cursor-pointer select-none rounded-xl px-1 pb-1.5 pt-1.5 text-center",
                    dragId === step.id && "z-10 cursor-grabbing bg-stone-100 dark:bg-neutral-800",
                  )}
                  style={{ touchAction: "pan-x" }}
                >
                  {i > 0 && <Segment side="left" done={i <= lastDone} />}
                  {!(finished && i === steps.length - 1) && <Segment side="right" done={i < lastDone} />}
                  <div
                    data-dot
                    className={cn(
                      "relative mx-auto mb-1.5 grid h-9 w-9 place-items-center rounded-full border-2 text-sm font-semibold transition group-hover:ring-4 group-hover:ring-stone-100 dark:group-hover:ring-neutral-800",
                      step.done
                        ? "border-stone-900 bg-stone-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900"
                        : late
                          ? "border-red-500 bg-white dark:bg-neutral-900"
                          : "border-stone-200 bg-white dark:border-neutral-700 dark:bg-neutral-900",
                      step.id === openId && "ring-4 ring-stone-200 dark:ring-neutral-700",
                      dragId === step.id && "scale-110",
                    )}
                  >
                    {step.done && <Check size={16} strokeWidth={3} />}
                  </div>
                  <p className={cn("break-words text-[13px] leading-tight", step.done && "text-stone-400 dark:text-neutral-500", late && "text-red-600 dark:text-red-400")}>
                    {title || t("release.untitled")}
                  </p>
                  <p className={cn("text-xs text-stone-500 dark:text-neutral-400", late && "text-red-600 dark:text-red-400")}>
                    {late ? t("release.overdueOn", { date: short(step.dueDate) }) : short(step.dueDate)}
                  </p>
                </motion.div>
              );
            })}
            {!finished && <div className="relative min-w-[84px] flex-1 px-1 pt-1.5 text-center">
              {steps.length > 0 && <Segment side="left" done={false} />}
              <button
                type="button"
                onClick={add}
                disabled={addStep.isPending}
                className="relative mx-auto mb-1.5 grid h-9 w-9 place-items-center rounded-full border-2 border-dashed border-stone-300 bg-white text-stone-400 transition hover:border-stone-500 hover:text-stone-700 disabled:opacity-50 dark:border-neutral-600 dark:bg-neutral-900"
                aria-label={t("release.add")}
              >
                <Plus size={16} />
              </button>
              <p className="text-[13px] text-stone-400">{t("release.add")}</p>
            </div>}
          </div>
        </div>
        <p className="mt-2 text-sm text-stone-500 dark:text-neutral-400">{t("release.hint")}</p>
      </Card>
      <AnimatePresence>
        {open && (
          <StepPanel
            key={open.id}
            release={release}
            step={open}
            cardRef={cardRef}
            rowRef={rowRef}
            onTitle={setDraftTitle}
            onClose={() => setOpenId(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function Segment({ side, done }: { side: "left" | "right"; done: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "absolute top-[23px] h-0.5 transition-colors",
        side === "left" ? "left-0 right-1/2" : "left-1/2 right-0",
        done ? "bg-stone-900 dark:bg-neutral-100" : "bg-stone-200 dark:bg-neutral-700",
      )}
    />
  );
}

function StepPanel({
  release,
  step,
  cardRef,
  rowRef,
  onTitle,
  onClose,
}: {
  release: ReleaseDetails;
  step: ReleaseStep;
  cardRef: React.RefObject<HTMLDivElement | null>;
  rowRef: React.RefObject<HTMLDivElement | null>;
  onTitle: (title: string | null) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const update = useUpdateStepMutation();
  const remove = useDeleteStepMutation();
  const [title, setTitle] = useState(step.title);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Beside the card on wide screens, under it on tablets, a bottom sheet on phones.
  const placeFor = () => (window.innerWidth < 640 ? "sheet" : window.innerWidth < 1024 ? "below" : "side");
  const [place, setPlace] = useState<"side" | "below" | "sheet">(placeFor);

  useEffect(() => {
    const measure = () => setPlace(placeFor());
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  // The panel grows out of the circle that was clicked.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const dot = rowRef.current?.querySelector(`[data-step="${step.id}"] [data-dot]`)?.getBoundingClientRect();
    if (!panel || !dot || place === "sheet") return;
    // Measured without the running scale animation: offsetLeft/Top are layout positions.
    const box = cardRef.current!.getBoundingClientRect();
    const left = box.left + panel.offsetLeft, top = box.top + panel.offsetTop;
    panel.style.transformOrigin = `${dot.left + dot.width / 2 - left}px ${dot.top + dot.height / 2 - top}px`;
  }, [place, step.id, rowRef, cardRef]);
  useEffect(() => {
    const id = window.setTimeout(() => {
      inputRef.current?.focus({ preventScroll: true });
      if (step.title === t("release.newStep")) inputRef.current?.select();
    }, 120);
    return () => window.clearTimeout(id);
  }, [step.title, t]);

  const save = (body: { title?: string; dueDate?: string; done?: boolean }) =>
    update.mutate({ releaseId: release.id, stepId: step.id, ...body }, { onError: (err) => toast.error(getApiErrorMessage(err)) });
  const saveTitle = () => {
    const next = title.trim();
    if (!next) {
      setTitle(step.title);
      onTitle(null);
      return;
    }
    if (next !== step.title) save({ title: next });
  };
  const releaseDay = new Date(release.releaseDate);
  const presets = ([["release.weekBefore", -7], ["release.twoWeeks", -14], ["release.monthBefore", -30]] as const).map(([key, n]) => ({
    label: t(key),
    date: evening(addDays(releaseDay, n)),
  }));
  const deleteStep = async () => {
    const ok = await confirm({ title: t("release.deleteStepTitle", { title: step.title }), confirmLabel: t("common.delete"), danger: true });
    if (!ok) return;
    remove.mutate({ releaseId: release.id, stepId: step.id }, { onSuccess: onClose, onError: (err) => toast.error(getApiErrorMessage(err)) });
  };

  const spring = { type: "spring", stiffness: 380, damping: 24, mass: 0.8 } as const;
  return (
    <motion.div
      ref={panelRef}
      data-step-panel
      role="group"
      aria-label={t("release.step")}
      initial={place === "sheet" ? { y: "110%" } : { opacity: 0, scale: 0.4 }}
      animate={place === "sheet" ? { y: 0 } : { opacity: 1, scale: 1 }}
      exit={place === "sheet" ? { y: "110%" } : { opacity: 0, scale: 0.6, transition: { duration: 0.15 } }}
      transition={spring}
      style={{ width: place === "sheet" ? undefined : PANEL_WIDTH }}
      className={cn(
        "z-40 rounded-2xl border border-stone-200 bg-white p-4 shadow-[0_18px_50px_rgba(0,0,0,0.12)] dark:border-neutral-800 dark:bg-neutral-900",
        place === "side" && "shrink-0",
        place === "below" && "absolute right-4 top-full mt-2",
        place === "sheet" && "fixed inset-x-3 bottom-3 max-h-[80vh] overflow-y-auto",
      )}
    >
      <motion.div
        initial="hidden"
        animate="shown"
        variants={{ shown: { transition: { staggerChildren: 0.04, delayChildren: 0.05 } } }}
        className="space-y-4"
      >
        <PanelItem className="flex items-center justify-between">
          <span className="font-semibold">{t("release.step")}</span>
          <button type="button" aria-label={t("common.close")} onClick={onClose} className="rounded-lg p-1 text-stone-500 hover:bg-stone-100 dark:hover:bg-neutral-800">
            <X size={18} />
          </button>
        </PanelItem>
        <PanelItem>
          <label className="block">
            <span className="mb-1.5 block text-sm text-stone-500 dark:text-neutral-400">{t("release.name")}</span>
            <Input
              ref={inputRef}
              value={title}
              maxLength={100}
              onChange={(e) => {
                setTitle(e.target.value);
                onTitle(e.target.value);
              }}
              onBlur={saveTitle}
              onKeyDown={(e) => e.key === "Enter" && (e.currentTarget.blur(), e.preventDefault())}
            />
          </label>
        </PanelItem>
        <PanelItem>
          <span className="mb-1.5 block text-sm text-stone-500 dark:text-neutral-400">{t("release.stepDue")}</span>
          <DueDatePicker
            value={new Date(step.dueDate)}
            onChange={(d) => save({ dueDate: d.toISOString() })}
            presets={presets}
            allowPast
            hideTime
          />
        </PanelItem>
        <PanelItem>
          <Button
            type="button"
            variant={step.done ? "secondary" : "primary"}
            className="w-full"
            onClick={() => {
              const last = !step.done && release.steps.every((s) => s.done || s.id === step.id);
              if (last) {
                // The last step: close the panel so the "all done" card that follows is in view.
                justFinished.add(release.id);
                onClose();
              }
              save({ done: !step.done });
            }}
            icon={step.done ? undefined : <Check size={15} />}
          >
            {step.done ? t("release.reopen") : t("release.markDone")}
          </Button>
        </PanelItem>
        <PanelItem>
          <Button type="button" variant="ghost" className="w-full text-red-600 hover:text-red-700 dark:text-red-400" onClick={() => void deleteStep()} icon={<Trash2 size={15} />}>
            {t("release.deleteStep")}
          </Button>
        </PanelItem>
      </motion.div>
    </motion.div>
  );
}

function PanelItem({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <motion.div
      variants={{ hidden: { opacity: 0, y: 6 }, shown: { opacity: 1, y: 0 } }}
      transition={{ type: "spring", stiffness: 400, damping: 30 }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
