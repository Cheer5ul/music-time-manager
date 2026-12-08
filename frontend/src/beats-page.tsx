import { type FormEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import {
  AudioLines,
  ChevronUp,
  Download,
  Hand,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  Search,
  Send,
  Trash2,
  Undo2,
  Upload,
  X,
} from "lucide-react";
import { Button, Card, EmptyState, Input, Skeleton } from "./components";
import { useConfirm } from "./confirm";
import { getApiErrorMessage } from "./api/client";
import { useMeQuery } from "./api/hooks";
import { ACCEPT, UploadError, type UploadStage } from "./api/tracks";
import {
  type BeatDetails,
  MAX_BPM,
  useAddBeatCommentMutation,
  useBeatCommentsQuery,
  useDeleteBeatCommentMutation,
  MIN_BPM,
  NOTES,
  useBeatPlaybackQuery,
  useBeatsQuery,
  useDeleteBeatMutation,
  useFetchBeatPlayback,
  useShareBeatMutation,
  useTakeBeatMutation,
  useUpdateBeatMutation,
  useUploadBeatMutation,
} from "./api/beats";
import { AudioPlayer, CommentThread } from "./feed-page";
import { cn, isTouch, pageMotion } from "./lib";
import type { Beat } from "./types";

type Status = "free" | "taken" | "all";

const clock = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const baseName = (fileName: string) => fileName.replace(/\.[^./\\]+$/, "").slice(0, 100);
const chip = (active: boolean) =>
  cn(
    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition",
    active
      ? "border-stone-900 bg-stone-900 text-white dark:border-white dark:bg-white dark:text-stone-900"
      : "border-stone-200 text-stone-600 hover:border-stone-300 dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-neutral-600",
  );

/** Free beats of the project: listen, take one to write on, share to the feed. */
export function BeatsPage() {
  const { t } = useTranslation();
  const beats = useBeatsQuery();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<Status>("free");
  const [bpmFrom, setBpmFrom] = useState("");
  const [bpmTo, setBpmTo] = useState("");
  const [key, setKey] = useState<string | null>(null);
  const [adding, setAdding] = useState<File | null>(null);
  const [editing, setEditing] = useState<Beat | null>(null);
  const [sharing, setSharing] = useState<Beat | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  // shortcut: filtered in the browser; a project holds at most 500 beats. Move to the API if that cap grows.
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const from = Number(bpmFrom) || 0, to = Number(bpmTo) || Infinity;
    return (beats.data ?? []).filter(
      (b) =>
        (status === "all" || (status === "free") === !b.takenBy) &&
        (!q || [b.title, b.uploadedByName, b.fileName, b.comment ?? ""].some((s) => s.toLowerCase().includes(q))) &&
        (!key || b.key === key) &&
        (!(bpmFrom || bpmTo) || (b.bpm != null && b.bpm >= from && b.bpm <= to)),
    );
  }, [beats.data, query, status, bpmFrom, bpmTo, key]);
  const filtered = !!(query.trim() || bpmFrom || bpmTo || key);
  const freeCount = beats.data?.filter((b) => !b.takenBy).length ?? 0;

  const pick = (file: File | undefined) => file && setAdding(file);
  const addButton = (
    <Button onClick={() => input.current?.click()} icon={<Plus size={16} />}>
      {t("beats.add")}
    </Button>
  );

  return (
    <motion.div
      {...pageMotion}
      className="relative"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        pick(e.dataTransfer.files[0]);
      }}
    >
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{t("project.beats")}</h2>
          {!!beats.data?.length && (
            <p className="text-sm text-stone-500 dark:text-neutral-400">{t("beats.summary", { free: freeCount, total: beats.data.length })}</p>
          )}
        </div>
        {addButton}
      </div>

      {beats.isPending ? (
        <div className="space-y-2">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ) : !beats.data?.length ? (
        <EmptyState icon={<AudioLines size={22} />} title={t("beats.emptyTitle")} text={t("beats.emptyText")} action={addButton} />
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-[12rem] flex-1">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("beats.search")} className="pl-9" aria-label={t("beats.search")} />
            </div>
            <div className="flex items-center gap-1.5">
              <Input
                inputMode="numeric"
                value={bpmFrom}
                onChange={(e) => setBpmFrom(e.target.value.replace(/\D/g, "").slice(0, 3))}
                placeholder={t("beats.bpmFrom")}
                aria-label={t("beats.bpmFrom")}
                className="w-[5.5rem]"
              />
              <span className="text-stone-400">–</span>
              <Input
                inputMode="numeric"
                value={bpmTo}
                onChange={(e) => setBpmTo(e.target.value.replace(/\D/g, "").slice(0, 3))}
                placeholder={t("beats.bpmTo")}
                aria-label={t("beats.bpmTo")}
                className="w-[5.5rem]"
              />
            </div>
            <KeyFilter value={key} onChange={setKey} />
          </div>
          <div className="mb-4 flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("beats.status")}>
            {(["free", "taken", "all"] as const).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={status === s} onClick={() => setStatus(s)} className={chip(status === s)}>
                {t(`beats.status_${s}`)}
              </button>
            ))}
          </div>

          {!shown.length ? (
            <div className="rounded-xl border border-dashed border-stone-300 px-4 py-10 text-center text-sm text-stone-500 dark:border-neutral-700 dark:text-neutral-400">
              {filtered ? t("beats.nothingFound") : status === "free" ? t("beats.noneFree") : t("beats.noneTaken")}
            </div>
          ) : (
            <div className="space-y-2.5">
              {shown.map((b) => (
                <BeatRow
                  key={b.id}
                  beat={b}
                  open={playing === b.id}
                  onPlay={() => setPlaying(playing === b.id ? null : b.id)}
                  onEdit={() => setEditing(b)}
                  onShare={() => setSharing(b)}
                />
              ))}
            </div>
          )}
        </>
      )}

      {over && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center rounded-xl border-2 border-dashed border-stone-400 bg-white/85 text-sm font-medium dark:border-neutral-500 dark:bg-neutral-900/85">
          {t("beats.dropHere")}
        </div>
      )}
      <BeatDialog file={adding} beat={editing} onClose={() => (setAdding(null), setEditing(null))} />
      <ShareDialog beat={sharing} onClose={() => setSharing(null)} />
    </motion.div>
  );
}

function BeatRow({ beat, open, onPlay, onEdit, onShare }: { beat: Beat; open: boolean; onPlay: () => void; onEdit: () => void; onShare: () => void }) {
  const { t } = useTranslation();
  const me = useMeQuery().data;
  const confirm = useConfirm();
  const take = useTakeBeatMutation();
  const remove = useDeleteBeatMutation();
  const fetchPlayback = useFetchBeatPlayback();
  const playback = useBeatPlaybackQuery(open ? beat.id : undefined);
  const [talk, setTalk] = useState(false);
  const mine = !!me && beat.takenBy === me.id;
  const canFree = !!me && !!beat.takenBy && (mine || beat.uploadedBy === me.id);
  // Own beat: the uploader is the author, named next to the title. Rework: they only brought it, so say so here.
  const meta = [beat.bpm && `${beat.bpm} BPM`, beat.key, clock(beat.durationSeconds), beat.rework && t("beats.uploadedBy", { name: beat.uploadedByName })]
    .filter(Boolean)
    .join(" · ");

  const takeIt = () =>
    take.mutate(
      { id: beat.id, take: true },
      {
        onSuccess: () =>
          toast.success(t("beats.taken", { title: beat.title }), {
            // Time to read it and reach the button.
            duration: 8000,
            action: {
              label: t("beats.makeTask"),
              onClick: () =>
                window.dispatchEvent(
                  new CustomEvent("open-new-task", { detail: { title: t("beats.taskTitle", { title: beat.title }), assignMe: true } }),
                ),
            },
          }),
        onError: (err) => toast.error(getApiErrorMessage(err)),
      },
    );

  const free = async () => {
    const ok = await confirm({
      title: mine ? t("beats.giveBackTitle", { title: beat.title }) : t("beats.freeTitle", { title: beat.title, name: beat.takenByName }),
      text: t("beats.freeText"),
      confirmLabel: mine ? t("beats.giveBack") : t("beats.free"),
    });
    if (ok) take.mutate({ id: beat.id, take: false }, { onError: (err) => toast.error(getApiErrorMessage(err)) });
  };

  const deleteIt = async () => {
    const ok = await confirm({
      title: t("beats.deleteTitle", { title: beat.title }),
      text: t("beats.deleteText"),
      confirmLabel: t("common.delete"),
      danger: true,
    });
    if (ok)
      remove.mutate(beat.id, {
        onSuccess: () => toast.success(t("beats.deleted", { title: beat.title })),
        onError: (err) => toast.error(getApiErrorMessage(err)),
      });
  };

  const download = async () => {
    try {
      window.location.assign((await fetchPlayback(beat.id)).downloadUrl);
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  return (
    <Card className="px-3 py-3 shadow-sm sm:px-4">
      <div className="flex items-center gap-3">
        <button
          onClick={onPlay}
          aria-label={open ? t("beats.hidePlayer") : t("feed.play")}
          aria-expanded={open}
          className={cn(
            "grid h-10 w-10 shrink-0 place-items-center rounded-full transition",
            open
              ? "bg-stone-200 text-stone-700 hover:bg-stone-300 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
              : "bg-stone-900 text-white hover:bg-stone-700 dark:bg-white dark:text-stone-900 dark:hover:bg-neutral-300",
          )}
        >
          {open ? <ChevronUp size={18} /> : <Play size={16} className="ml-0.5 fill-current" />}
        </button>
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-baseline gap-1.5">
            <span className="truncate font-medium">{beat.title}</span>
            {beat.rework ? (
              <span className="shrink-0 text-sm font-medium text-orange-600 dark:text-orange-400">({t("beats.forRework")})</span>
            ) : (
              <span className="min-w-0 shrink truncate text-sm text-stone-500 dark:text-neutral-400">({t("beats.byAuthor", { name: beat.uploadedByName })})</span>
            )}
          </p>
          <p className="truncate text-sm text-stone-500 dark:text-neutral-400">{meta}</p>
          {beat.comment && <p className="mt-1 line-clamp-2 whitespace-pre-line break-words text-sm text-stone-700 dark:text-neutral-300">{beat.comment}</p>}
          <button
            type="button"
            onClick={() => setTalk(!talk)}
            aria-expanded={talk}
            className={cn(
              "-ml-1.5 mt-1 inline-flex items-center gap-1.5 rounded-lg px-1.5 py-0.5 text-sm transition hover:bg-stone-100 dark:hover:bg-neutral-800",
              talk ? "text-stone-900 dark:text-neutral-100" : "text-stone-500 dark:text-neutral-400",
            )}
          >
            <MessageCircle size={14} />
            {beat.comments > 0 ? t("feed.comments", { count: beat.comments }) : t("feed.comment")}
          </button>
        </div>
        {beat.takenBy ? (
          <span
            className={cn(
              "hidden shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium sm:inline-flex",
              mine ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300" : "bg-stone-100 text-stone-600 dark:bg-neutral-800 dark:text-neutral-300",
            )}
          >
            <Hand size={12} /> {mine ? t("beats.takenByMe") : t("beats.takenBy", { name: beat.takenByName })}
          </span>
        ) : (
          <Button variant="secondary" onClick={takeIt} disabled={take.isPending} icon={<Hand size={15} />} className="shrink-0">
            <span className="hidden sm:inline">{t("beats.take")}</span>
          </Button>
        )}
        <RowMenu
          items={[
            { icon: <Send size={15} />, label: t("beats.share"), onClick: onShare },
            { icon: <Download size={15} />, label: t("beats.download"), onClick: () => void download() },
            { icon: <Pencil size={15} />, label: t("beats.edit"), onClick: onEdit },
            ...(canFree ? [{ icon: <Undo2 size={15} />, label: mine ? t("beats.giveBack") : t("beats.free"), onClick: () => void free() }] : []),
            { icon: <Trash2 size={15} />, label: t("common.delete"), onClick: () => void deleteIt(), danger: true },
          ]}
        />
      </div>
      {beat.takenBy && (
        <p className={cn("mt-1.5 pl-[3.25rem] text-xs sm:hidden", mine ? "text-emerald-700 dark:text-emerald-300" : "text-stone-500 dark:text-neutral-400")}>
          {mine ? t("beats.takenByMe") : t("beats.takenBy", { name: beat.takenByName })}
        </p>
      )}
      {open && (
        <div className="mt-3">
          {playback.data ? (
            <AudioPlayer
              media={{ id: beat.id, kind: "Audio", url: playback.data.url, width: 0, height: 0, durationSeconds: beat.durationSeconds, peaks: playback.data.peaks, fileName: beat.fileName }}
              autoPlay
            />
          ) : playback.isError ? (
            <p className="text-sm text-red-600 dark:text-red-400">{getApiErrorMessage(playback.error)}</p>
          ) : (
            <div className="flex h-[62px] items-center gap-2 rounded-xl border border-stone-200 px-4 text-sm text-stone-500 dark:border-neutral-800">
              <Loader2 size={15} className="animate-spin" /> {t("common.loading")}
            </div>
          )}
        </div>
      )}
      {talk && (
        <div className="mt-2 sm:pl-[3.25rem]">
          <BeatComments beat={beat} />
        </div>
      )}
    </Card>
  );
}

/** The beat's discussion. Its uploader may clear out any message: it is their beat. */
function BeatComments({ beat }: { beat: Beat }) {
  const me = useMeQuery().data;
  const comments = useBeatCommentsQuery(beat.id);
  const add = useAddBeatCommentMutation(beat.id);
  const remove = useDeleteBeatCommentMutation(beat.id);
  return <CommentThread comments={comments} add={add} remove={remove} canDelete={(c) => !!me && (me.id === c.authorId || me.id === beat.uploadedBy)} />;
}

function RowMenu({ items }: { items: { icon: ReactNode; label: string; onClick: () => void; danger?: boolean }[] }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <div className="relative shrink-0">
      <button
        onClick={() => setOpen(!open)}
        aria-label={t("beats.actions")}
        aria-expanded={open}
        className="grid h-9 w-9 place-items-center rounded-lg text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
      >
        <MoreHorizontal size={18} />
      </button>
      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
            <motion.div
              role="menu"
              initial={{ opacity: 0, y: -4, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -4, scale: 0.98 }}
              transition={{ duration: 0.12 }}
              className="absolute right-0 top-full z-40 mt-1 w-52 overflow-hidden rounded-2xl border border-stone-200 bg-white p-1.5 shadow-2xl dark:border-neutral-700 dark:bg-neutral-900"
            >
              {items.map((item) => (
                <button
                  key={item.label}
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    item.onClick();
                  }}
                  className={cn("menu-item", item.danger && "text-red-600 dark:text-red-400")}
                >
                  {item.icon} {item.label}
                </button>
              ))}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Key chooser without a native select: 12 notes and major/minor; tapping the chosen note again clears it.
 * optional: a "not set" choice comes first and hides the notes, so leaving the key empty is plainly allowed.
 */
function KeyPicker({ value, onChange, optional }: { value: string | null; onChange: (key: string | null) => void; optional?: boolean }) {
  const { t } = useTranslation();
  const [minor, setMinor] = useState(value?.endsWith("m") ?? false);
  const [unset, setUnset] = useState(!!optional && !value);
  useEffect(() => {
    if (value) setMinor(value.endsWith("m"));
    if (optional) setUnset(!value);
  }, [value, optional]);
  const note = value?.replace(/m$/, "") ?? null;
  const set = (n: string | null, m = minor) => onChange(n ? `${n}${m ? "m" : ""}` : null);
  const segment = (active: boolean) =>
    cn("flex-1 rounded-lg px-3 py-1.5 text-sm transition", active ? "bg-white font-medium shadow-sm dark:bg-neutral-700" : "text-stone-500 dark:text-neutral-400");
  return (
    <div>
      <div className={cn("flex rounded-xl bg-stone-100 p-1 dark:bg-neutral-800", !unset && "mb-2")} role="radiogroup" aria-label={t("beats.mode")}>
        {optional && (
          <button type="button" role="radio" aria-checked={unset} onClick={() => (setUnset(true), onChange(null))} className={segment(unset)}>
            {t("beats.noKey")}
          </button>
        )}
        {[false, true].map((m) => (
          <button
            key={String(m)}
            type="button"
            role="radio"
            aria-checked={!unset && minor === m}
            onClick={() => (setUnset(false), setMinor(m), note && set(note, m))}
            className={segment(!unset && minor === m)}
          >
            {m ? t("beats.minor") : t("beats.major")}
          </button>
        ))}
      </div>
      {!unset && (
        <div className="grid grid-cols-6 gap-1.5" role="radiogroup" aria-label={t("beats.key")}>
          {NOTES.map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={note === n}
              onClick={() => set(note === n ? null : n)}
              className={cn(
                "rounded-lg border py-1.5 text-sm tabular-nums transition",
                note === n
                  ? "border-stone-900 bg-stone-900 text-white dark:border-white dark:bg-white dark:text-stone-900"
                  : "border-stone-200 hover:border-stone-300 dark:border-neutral-700 dark:hover:border-neutral-600",
              )}
            >
              {n}
              {minor ? "m" : ""}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function KeyFilter({ value, onChange }: { value: string | null; onChange: (key: string | null) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <div className={cn(chip(!!value), "py-2 pr-2")}>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>
          {value ? t("beats.keyIs", { key: value }) : t("beats.anyKey")}
        </button>
        {value && (
          <button type="button" onClick={() => onChange(null)} aria-label={t("beats.clearKey")} className="rounded-full p-0.5 hover:bg-white/20">
            <X size={13} />
          </button>
        )}
      </div>
      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.12 }}
              className="absolute right-0 top-full z-40 mt-1 w-72 rounded-2xl border border-stone-200 bg-white p-3 shadow-2xl dark:border-neutral-700 dark:bg-neutral-900"
            >
              <KeyPicker value={value} onChange={(k) => (onChange(k), k && setOpen(false))} />
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

function Dialog({ open, onClose, onSubmit, title, children }: { open: boolean; onClose: () => void; onSubmit: (e: FormEvent) => void; title: string; children: ReactNode }) {
  const { t } = useTranslation();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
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
            onSubmit={onSubmit}
            initial={{ y: 12, scale: 0.97 }}
            animate={{ y: 0, scale: 1 }}
            exit={{ y: 12, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
            className="w-full max-w-md"
          >
            <Card className="space-y-5 p-6 shadow-2xl">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">{title}</h2>
                <button type="button" aria-label={t("common.close")} onClick={onClose} className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 dark:hover:bg-neutral-800">
                  <X size={18} />
                </button>
              </div>
              {children}
            </Card>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** New beat (a file was picked) or editing one: whose it is, title, optional BPM, key and comment. */
function BeatDialog({ file, beat, onClose }: { file: File | null; beat: Beat | null; onClose: () => void }) {
  const { t } = useTranslation();
  const upload = useUploadBeatMutation();
  const update = useUpdateBeatMutation();
  const [title, setTitle] = useState("");
  const [bpm, setBpm] = useState("");
  const [key, setKey] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  // null until chosen: a new upload must say whether it is the uploader's own beat or one to rework.
  const [rework, setRework] = useState<boolean | null>(null);
  const [touched, setTouched] = useState(false);
  const [stage, setStage] = useState<{ stage: UploadStage; part: number } | null>(null);
  const open = !!file || !!beat;

  useEffect(() => {
    if (!open) return;
    setTitle(beat?.title ?? (file ? baseName(file.name) : ""));
    setBpm(beat?.bpm ? String(beat.bpm) : "");
    setKey(beat?.key ?? null);
    setComment(beat?.comment ?? "");
    setRework(beat ? beat.rework : null);
    setTouched(false);
  }, [open, file, beat]);

  // Closing the tab mid-upload loses the file: ask first.
  useEffect(() => {
    if (!upload.isPending) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [upload.isPending]);

  const bpmValue = bpm ? Number(bpm) : null;
  const bpmBad = bpmValue !== null && (bpmValue < MIN_BPM || bpmValue > MAX_BPM);
  const busy = upload.isPending || update.isPending;
  // An upload in progress cannot be cancelled halfway; the dialog stays until it ends.
  const close = () => !upload.isPending && onClose();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!title.trim() || bpmBad || rework === null || busy) return;
    const details: BeatDetails = { title: title.trim(), bpm: bpmValue, key, comment: comment.trim() || null, rework };
    if (beat) {
      update.mutate({ id: beat.id, ...details }, { onSuccess: onClose, onError: (err) => toast.error(getApiErrorMessage(err)) });
      return;
    }
    upload.mutate(
      { file: file!, details, onProgress: (s, part) => setStage({ stage: s, part }) },
      {
        onSuccess: () => {
          toast.success(t("beats.uploaded", { title: details.title }));
          onClose();
        },
        onError: (err) => toast.error(err instanceof UploadError ? t(`track.err_${err.reason}`) : getApiErrorMessage(err)),
        onSettled: () => setStage(null),
      },
    );
  };

  return (
    <Dialog open={open} onClose={close} onSubmit={submit} title={beat ? t("beats.editTitle") : t("beats.add")}>
      {file && (
        <p className="flex items-center gap-2 rounded-xl bg-stone-100 px-3 py-2.5 text-sm text-stone-600 dark:bg-neutral-800 dark:text-neutral-300">
          <Upload size={15} className="shrink-0" /> <span className="truncate">{file.name}</span>
        </p>
      )}
      <div>
        <span className="mb-1.5 block text-sm text-stone-500 dark:text-neutral-400">{t("beats.whose")}</span>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("beats.whose")}>
          {[false, true].map((r) => (
            <button
              key={String(r)}
              type="button"
              role="radio"
              aria-checked={rework === r}
              onClick={() => setRework(r)}
              className={cn(
                "rounded-xl border px-3 py-2.5 text-left transition",
                rework === r
                  ? r
                    ? "border-orange-500 bg-orange-50 dark:border-orange-400 dark:bg-orange-950/40"
                    : "border-stone-900 bg-stone-50 dark:border-white dark:bg-neutral-800"
                  : touched && rework === null
                    ? "border-red-400 dark:border-red-500"
                    : "border-stone-200 hover:border-stone-300 dark:border-neutral-700 dark:hover:border-neutral-600",
              )}
            >
              <span className={cn("block text-sm font-medium", r && rework === r && "text-orange-700 dark:text-orange-300")}>
                {r ? t("beats.rework") : t("beats.own")}
              </span>
              <span className="mt-0.5 block text-xs text-stone-500 dark:text-neutral-400">{r ? t("beats.reworkHint") : t("beats.ownHint")}</span>
            </button>
          ))}
        </div>
        {touched && rework === null && <span className="mt-1 block text-xs text-red-600">{t("beats.whoseRequired")}</span>}
      </div>
      <label className="block">
        <span className="mb-1.5 block text-sm text-stone-500 dark:text-neutral-400">{t("beats.title")}</span>
        <Input
          autoFocus={!isTouch}
          value={title}
          maxLength={100}
          onChange={(e) => setTitle(e.target.value)}
          className={cn(touched && !title.trim() && "border-red-500 focus:border-red-500")}
        />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-sm text-stone-500 dark:text-neutral-400">
          BPM <span className="text-stone-400">· {t("beats.optional")}</span>
        </span>
        <Input
          inputMode="numeric"
          value={bpm}
          placeholder="140"
          onChange={(e) => setBpm(e.target.value.replace(/\D/g, "").slice(0, 3))}
          className={cn("w-28", touched && bpmBad && "border-red-500 focus:border-red-500")}
        />
        {touched && bpmBad && <span className="mt-1 block text-xs text-red-600">{t("beats.bpmRange", { min: MIN_BPM, max: MAX_BPM })}</span>}
      </label>
      <div>
        <span className="mb-1.5 block text-sm text-stone-500 dark:text-neutral-400">
          {t("beats.key")} <span className="text-stone-400">· {t("beats.optional")}</span>
        </span>
        <KeyPicker value={key} onChange={setKey} optional />
      </div>
      <label className="block">
        <span className="mb-1.5 block text-sm text-stone-500 dark:text-neutral-400">
          {t("beats.comment")} <span className="text-stone-400">· {t("beats.optional")}</span>
        </span>
        <textarea
          value={comment}
          maxLength={500}
          rows={2}
          placeholder={t("beats.commentPlaceholder")}
          onChange={(e) => setComment(e.target.value)}
          className="focus-ring w-full resize-none rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm dark:border-neutral-700 dark:bg-neutral-950"
        />
      </label>
      {stage && (
        <div>
          <p className="text-sm text-stone-500 dark:text-neutral-400">
            {stage.stage === "uploading" || stage.stage === "converting"
              ? t(`track.${stage.stage}`, { percent: Math.round(stage.part * 100) })
              : t(`track.${stage.stage}`)}
          </p>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-stone-100 dark:bg-neutral-800">
            <motion.div
              className={cn("h-full rounded-full bg-stone-900 dark:bg-neutral-100", (stage.stage === "reading" || stage.stage === "saving") && "animate-pulse")}
              animate={{ width: `${stage.stage === "reading" ? 6 : stage.stage === "saving" ? 100 : Math.max(6, stage.part * 100)}%` }}
            />
          </div>
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={close} disabled={upload.isPending}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" disabled={busy}>
          {beat ? t("common.save") : t("beats.upload")}
        </Button>
      </div>
    </Dialog>
  );
}

/** Posts the beat to the site-wide feed with an editable caption. */
function ShareDialog({ beat, onClose }: { beat: Beat | null; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const share = useShareBeatMutation();
  const [text, setText] = useState("");

  useEffect(() => {
    if (!beat) return;
    const details = [beat.bpm && `${beat.bpm} BPM`, beat.key].filter(Boolean).join(" · ");
    setText(t(beat.rework ? "beats.shareDefaultRework" : "beats.shareDefault", { title: beat.title, details: details ? ` · ${details}` : "" }));
  }, [beat, t]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!beat || share.isPending) return;
    share.mutate(
      { id: beat.id, text: text.trim() },
      {
        onSuccess: () => {
          onClose();
          toast.success(t("beats.shared"), { action: { label: t("beats.openFeed"), onClick: () => navigate("/feed") } });
        },
        onError: (err) => toast.error(getApiErrorMessage(err)),
      },
    );
  };

  return (
    <Dialog open={!!beat} onClose={onClose} onSubmit={submit} title={t("beats.shareTitle")}>
      <p className="text-sm text-stone-500 dark:text-neutral-400">{t("beats.shareNote")}</p>
      <textarea
        value={text}
        maxLength={2000}
        rows={4}
        onChange={(e) => setText(e.target.value)}
        aria-label={t("beats.caption")}
        className="focus-ring w-full resize-none rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm dark:border-neutral-700 dark:bg-neutral-950"
      />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" disabled={share.isPending} icon={<Send size={15} />}>
          {t("beats.publish")}
        </Button>
      </div>
    </Dialog>
  );
}
