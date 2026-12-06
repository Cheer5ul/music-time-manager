import { type FormEvent, type MutableRefObject, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import WaveSurfer from "wavesurfer.js";
import RegionsPlugin, { type Region } from "wavesurfer.js/dist/plugins/regions.esm.js";
import {
  Check,
  ChevronDown,
  CornerDownRight,
  Download,
  Loader2,
  MessageSquare,
  Music2,
  Pause,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Button, Card, Input, Skeleton, useDarkMode } from "./components";
import { useConfirm } from "./confirm";
import { getApiErrorMessage } from "./api/client";
import { useMeQuery } from "./api/hooks";
import {
  ACCEPT,
  UploadError,
  type UploadStage,
  useAddCommentMutation,
  useCreateTrackMutation,
  useDeleteCommentMutation,
  useDeleteTrackMutation,
  useDeleteVersionMutation,
  usePlaybackQuery,
  useRenameTrackMutation,
  useTrackCommentsQuery,
  useTracksQuery,
  useUpdateCommentMutation,
  useUploadVersionMutation,
} from "./api/tracks";
import { cn } from "./lib";
import type { CommentKind, Playback, ReleaseDetails, Track, TrackComment } from "./types";
import { VolumeControl, useVolume } from "./volume";

/** 75 → "1:15", 3725 → "1:02:05". */
export const formatTime = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
};
const span = (start: number, end?: number | null) =>
  end != null ? `${formatTime(start)}–${formatTime(end)}` : formatTime(start);

const textareaClass =
  "focus-ring min-h-[72px] w-full resize-y rounded-xl border border-stone-200 bg-stone-50/60 px-3 py-2.5 text-sm placeholder:text-stone-400 dark:border-neutral-800 dark:bg-neutral-950";

// ---------- list of tracks ----------

export function TracksSection({ release }: { release: ReleaseDetails }) {
  const { t } = useTranslation();
  const tracks = useTracksQuery(release.id);
  const create = useCreateTrackMutation(release.id);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");

  // A release with a single track opens it right away, once: after that the chevron is the user's.
  const autoOpened = useRef(false);
  useEffect(() => {
    if (autoOpened.current || !tracks.data) return;
    autoOpened.current = true;
    if (tracks.data.length === 1) setOpenId(tracks.data[0].id);
  }, [tracks.data]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    create.mutate(title.trim(), {
      onSuccess: ({ id }) => {
        setAdding(false);
        setTitle("");
        setOpenId(id);
      },
      onError: (err) => toast.error(getApiErrorMessage(err)),
    });
  };

  const addForm = adding && (
    <form onSubmit={submit} className="flex gap-2 p-3">
      <Input
        autoFocus
        value={title}
        maxLength={100}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && setAdding(false)}
        placeholder={t("track.namePlaceholder")}
      />
      <Button type="submit" disabled={!title.trim() || create.isPending}>
        {t("common.create")}
      </Button>
      <Button type="button" variant="ghost" onClick={() => setAdding(false)} aria-label={t("common.cancel")}>
        <X size={16} />
      </Button>
    </form>
  );

  return (
    <section className="mt-6">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-lg font-semibold">{t("track.title")}</h3>
        {!!tracks.data?.length && (
          <Button variant="secondary" onClick={() => setAdding(true)} icon={<Plus size={15} />}>
            {t("track.add")}
          </Button>
        )}
      </div>
      {tracks.isPending ? (
        <Skeleton className="h-16" />
      ) : !tracks.data?.length ? (
        <Card className="border-dashed">
          {addForm || (
            <div className="flex flex-col items-center gap-3 px-6 py-8 text-center">
              <div className="grid h-11 w-11 place-items-center rounded-full bg-stone-100 text-stone-500 dark:bg-neutral-800 dark:text-neutral-400">
                <Music2 size={20} />
              </div>
              <div>
                <p className="font-medium">{t("track.emptyTitle")}</p>
                <p className="mt-1 max-w-sm text-sm text-stone-500 dark:text-neutral-400">{t("track.emptyText")}</p>
              </div>
              <Button onClick={() => setAdding(true)} icon={<Plus size={15} />}>
                {t("track.add")}
              </Button>
            </div>
          )}
        </Card>
      ) : (
        // One card per track: two mixes must read as two separate things, not rows of one list.
        <div className="space-y-3">
          {tracks.data.map((track, i) => (
            <TrackRow
              key={track.id}
              number={i + 1}
              release={release}
              track={track}
              open={openId === track.id}
              onToggle={() => setOpenId((cur) => (cur === track.id ? null : track.id))}
            />
          ))}
          {addForm && <Card>{addForm}</Card>}
        </div>
      )}
    </section>
  );
}

function TrackRow({ number, release, track, open, onToggle }: { number: number; release: ReleaseDetails; track: Track; open: boolean; onToggle: () => void }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const rename = useRenameTrackMutation(release.id);
  const remove = useDeleteTrackMutation(release.id);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(track.title);
  const latest = track.versions[0];

  const saveTitle = () => {
    setEditing(false);
    const next = title.trim();
    if (!next || next === track.title) return setTitle(track.title);
    rename.mutate({ trackId: track.id, title: next }, { onError: (err) => (setTitle(track.title), toast.error(getApiErrorMessage(err))) });
  };
  const deleteTrack = async () => {
    const ok = await confirm({
      title: t("track.deleteTrackTitle", { title: track.title }),
      text: t("track.deleteTrackText", { count: track.versions.length }),
      confirmLabel: t("common.delete"),
      danger: true,
    });
    if (ok) remove.mutate(track.id, { onError: (err) => toast.error(getApiErrorMessage(err)) });
  };

  return (
    <Card className={cn("transition-shadow", open && "shadow-[0_8px_30px_rgba(0,0,0,0.06)] dark:shadow-none")}>
      <div className="flex items-center gap-3 px-4 py-3.5">
        <button type="button" onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-expanded={open}>
          {/* Tracklist number, like on a record sleeve. */}
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-stone-900 text-sm font-semibold tabular-nums text-white dark:bg-neutral-100 dark:text-neutral-900">
            {String(number).padStart(2, "0")}
          </span>
          {editing ? null : (
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-semibold">{track.title}</span>
              <span className="block text-sm text-stone-500 dark:text-neutral-400">
                {latest ? `v${latest.number} · ${formatTime(latest.durationSeconds)}` : t("track.noVersions")}
                {track.openComments > 0 && (
                  <span className="text-amber-600 dark:text-amber-400"> · {t("track.openComments", { count: track.openComments })}</span>
                )}
              </span>
            </span>
          )}
        </button>
        {editing && (
          <Input
            autoFocus
            value={title}
            maxLength={100}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={saveTitle}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") (setTitle(track.title), setEditing(false));
            }}
            className="flex-1"
          />
        )}
        {open && !editing && (
          <div className="flex shrink-0 items-center">
            <IconButton label={t("track.rename")} onClick={() => setEditing(true)}>
              <Pencil size={15} />
            </IconButton>
            <IconButton label={t("track.deleteTrack")} onClick={() => void deleteTrack()} danger>
              <Trash2 size={15} />
            </IconButton>
          </div>
        )}
        <button type="button" onClick={onToggle} aria-label={track.title} className="shrink-0 rounded-lg p-1 text-stone-400 hover:bg-stone-100 dark:hover:bg-neutral-800">
          <ChevronDown size={18} className={cn("transition-transform duration-300 ease-out", open && "rotate-180")} />
        </button>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            // Smooth ease instead of a stiff spring: height glides, content fades in after it starts opening
            // and fades out before it finishes closing.
            initial={{ height: 0, opacity: 0 }}
            animate={{
              height: "auto",
              opacity: 1,
              transition: { height: { duration: 0.42, ease: [0.22, 1, 0.36, 1] }, opacity: { duration: 0.3, delay: 0.08 } },
            }}
            exit={{
              height: 0,
              opacity: 0,
              transition: { height: { duration: 0.36, ease: [0.4, 0, 0.2, 1] }, opacity: { duration: 0.18 } },
            }}
            className="overflow-hidden"
          >
            <div className="border-t border-stone-100 pt-4 dark:border-neutral-800">
              <TrackWorkspace release={release} track={track} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}

function IconButton({ label, onClick, danger, children }: { label: string; onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "rounded-lg p-2 text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white",
        danger && "hover:text-red-600 dark:hover:text-red-400",
      )}
    >
      {children}
    </button>
  );
}

// ---------- one track: versions, player, comments ----------

interface PlayerControls {
  seek: (seconds: number, play?: boolean) => void;
  playRange: (start: number, end?: number | null) => void;
  time: () => number;
  playing: () => boolean;
  clearDraft: () => void;
}
type Draft = { start: number; end: number | null };

function TrackWorkspace({ release, track }: { release: ReleaseDetails; track: Track }) {
  const { t, i18n } = useTranslation();
  const confirm = useConfirm();
  const me = useMeQuery().data;
  const [picked, setPicked] = useState<string | undefined>(track.versions[0]?.id);
  const version = track.versions.find((v) => v.id === picked) ?? track.versions[0];
  const playback = usePlaybackQuery(release.id, track.id, version?.id);
  const comments = useTrackCommentsQuery(release.id, track.id);
  const removeVersion = useDeleteVersionMutation(release.id);
  const player = useRef<PlayerControls | null>(null);
  // Switching versions keeps the moment and keeps playing: comparing mixes at the same spot.
  const resume = useRef<{ time: number; play: boolean } | null>(null);
  const pendingSeek = useRef<{ time: number; end?: number | null } | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [time, setTime] = useState(0);
  // What is typed in the composer: a tap elsewhere drops only an empty draft, never written text.
  const composerText = useRef("");
  const clearDraft = () => (player.current?.clearDraft(), setDraft(null));
  const dropEmptyDraft = () => {
    if (!composerText.current.trim()) clearDraft();
  };

  const pick = (id: string, seekTo?: { time: number; end?: number | null }) => {
    if (id === version?.id) {
      if (seekTo) player.current?.playRange(seekTo.time, seekTo.end);
      return;
    }
    resume.current = player.current ? { time: player.current.time(), play: player.current.playing() } : null;
    pendingSeek.current = seekTo ?? null;
    setDraft(null);
    setPicked(id);
  };

  const all = useMemo(() => comments.data ?? [], [comments.data]);
  // Stable between time ticks: the waveform redraws its regions only when comments change.
  const roots = useMemo(() => all.filter((c) => !c.parentId && c.versionId === version?.id), [all, version?.id]);
  const elsewhere = all.filter((c) => !c.parentId && c.versionId !== version?.id);
  const repliesOf = (id: string) => all.filter((c) => c.parentId === id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const date = (iso: string) => new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "short" }).format(new Date(iso));

  const deleteVersion = async () => {
    if (!version) return;
    const ok = await confirm({
      title: t("track.deleteVersionTitle", { number: version.number }),
      text: t("track.deleteVersionText"),
      confirmLabel: t("common.delete"),
      danger: true,
    });
    if (ok)
      removeVersion.mutate(
        { trackId: track.id, versionId: version.id },
        { onSuccess: () => setPicked(undefined), onError: (err) => toast.error(getApiErrorMessage(err)) },
      );
  };

  return (
    <UploadDropZone release={release} track={track} onUploaded={(id) => pick(id)}>
      {(upload) => (
        <div className="space-y-4 px-4 pb-5">
          {!version ? (
            <div className="rounded-xl border border-dashed border-stone-300 px-4 py-6 text-center dark:border-neutral-700">
              <p className="text-sm text-stone-500 dark:text-neutral-400">{t("track.formats")}</p>
              <div className="mt-3 flex justify-center">{upload.button(t("track.uploadFirst"))}</div>
              {upload.progress}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap gap-1.5" role="tablist" aria-label={t("track.versions")}>
                  {track.versions.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      role="tab"
                      aria-selected={v.id === version.id}
                      onClick={() => pick(v.id)}
                      className={cn(
                        "rounded-full px-3 py-1 text-sm font-medium transition",
                        v.id === version.id
                          ? "bg-stone-900 text-white dark:bg-neutral-100 dark:text-neutral-900"
                          : "bg-stone-100 text-stone-600 hover:bg-stone-200 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700",
                      )}
                    >
                      v{v.number}
                    </button>
                  ))}
                </div>
                <div className="flex-1" />
                {upload.button(t("track.uploadNew"), "secondary")}
              </div>
              {upload.progress}
              <p className="text-xs text-stone-500 dark:text-neutral-400">
                {version.fileName} · {t("track.uploadedBy", { name: version.uploadedByName || "—", date: date(version.uploadedAt) })}
              </p>

              {playback.isPending ? (
                <Skeleton className="h-[136px]" />
              ) : playback.data ? (
                <Waveform
                  key={version.id}
                  playback={playback.data}
                  comments={roots}
                  controls={player}
                  resume={resume}
                  pendingSeek={pendingSeek}
                  onTime={setTime}
                  onDraft={setDraft}
                  onBlankClick={dropEmptyDraft}
                  extra={
                    <>
                      <a
                        href={playback.data.downloadUrl}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
                      >
                        <Download size={15} /> <span className="hidden sm:inline">{t("track.download")}</span>
                      </a>
                      <IconButton label={t("track.deleteVersion")} onClick={() => void deleteVersion()} danger>
                        <Trash2 size={15} />
                      </IconButton>
                    </>
                  }
                />
              ) : (
                <p className="rounded-xl bg-stone-100 px-3 py-3 text-sm text-stone-500 dark:bg-neutral-800 dark:text-neutral-400">
                  {getApiErrorMessage(playback.error)}
                </p>
              )}

              {draft ? (
                <Composer
                  release={release}
                  track={track}
                  versionId={version.id}
                  draft={draft}
                  textRef={composerText}
                  onDone={clearDraft}
                  onClickAway={dropEmptyDraft}
                />
              ) : (
                playback.data && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Button variant="secondary" onClick={() => setDraft({ start: time, end: null })} icon={<MessageSquare size={15} />}>
                      {t("track.commentAt", { time: formatTime(time) })}
                    </Button>
                    <span className="text-sm text-stone-500 dark:text-neutral-400">{t("track.hint")}</span>
                  </div>
                )
              )}

              <div>
                {comments.isPending ? (
                  <Skeleton className="h-14" />
                ) : roots.length === 0 ? (
                  <p className="text-sm text-stone-500 dark:text-neutral-400">{t("track.noComments")}</p>
                ) : (
                  <ul className="space-y-2">
                    {roots.map((c) => (
                      <CommentThread
                        key={c.id}
                        release={release}
                        track={track}
                        comment={c}
                        replies={repliesOf(c.id)}
                        myId={me?.id}
                        onSeek={() => player.current?.playRange(c.startSeconds, c.endSeconds)}
                        date={date}
                      />
                    ))}
                  </ul>
                )}
              </div>
              {elsewhere.length > 0 && (
                <OtherVersions
                  release={release}
                  track={track}
                  comments={elsewhere}
                  onOpen={(c) => pick(c.versionId, { time: c.startSeconds, end: c.endSeconds })}
                />
              )}
            </>
          )}
        </div>
      )}
    </UploadDropZone>
  );
}

// ---------- waveform ----------

/** Praise violet, open notes amber, fixed notes faint green. */
const regionColor = (c: TrackComment) =>
  c.kind === "Praise" ? "rgba(139,92,246,0.22)" : c.resolved ? "rgba(16,185,129,0.16)" : "rgba(245,158,11,0.24)";

function Waveform({
  playback,
  comments,
  controls,
  resume,
  pendingSeek,
  onTime,
  onDraft,
  onBlankClick,
  extra,
}: {
  playback: Playback;
  comments: TrackComment[];
  controls: MutableRefObject<PlayerControls | null>;
  resume: MutableRefObject<{ time: number; play: boolean } | null>;
  pendingSeek: MutableRefObject<{ time: number; end?: number | null } | null>;
  onTime: (seconds: number) => void;
  onDraft: (draft: Draft | null) => void;
  /** A click (not a drag) on the waveform outside the marked part. */
  onBlankClick: () => void;
  extra: React.ReactNode;
}) {
  const { t } = useTranslation();
  const [dark] = useDarkMode();
  const container = useRef<HTMLDivElement>(null);
  const ws = useRef<WaveSurfer | null>(null);
  const regions = useRef<RegionsPlugin | null>(null);
  const draftRegion = useRef<Region | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  // Latest callbacks for wavesurfer listeners that are registered once.
  const handlers = useRef({ onTime, onDraft, onBlankClick });
  handlers.current = { onTime, onDraft, onBlankClick };

  useEffect(() => {
    if (!container.current) return;
    const plugin = RegionsPlugin.create();
    const instance = WaveSurfer.create({
      container: container.current,
      height: 96,
      barWidth: 2,
      barGap: 1,
      barRadius: 2,
      cursorWidth: 2,
      normalize: true,
      // Peaks and duration come with the URL, so the file is streamed for listening, never downloaded to draw.
      url: playback.url,
      peaks: [Float32Array.from(playback.peaks)],
      duration: playback.durationSeconds,
      plugins: [plugin],
    });
    ws.current = instance;
    regions.current = plugin;

    const tick = (s: number) => {
      setTime(s);
      handlers.current.onTime(s);
    };
    instance.on("timeupdate", tick);
    instance.on("play", () => setPlaying(true));
    instance.on("pause", () => setPlaying(false));
    instance.on("finish", () => setPlaying(false));
    instance.on("ready", () => {
      setReady(true);
      const seek = pendingSeek.current, from = resume.current;
      pendingSeek.current = resume.current = null;
      if (seek) controls.current?.playRange(seek.time, seek.end);
      else if (from) {
        instance.setTime(Math.min(from.time, instance.getDuration()));
        if (from.play) void instance.play();
      }
    });

    // Dragging across the waveform marks a region for a new comment; the marked region can be resized after.
    const stopSelection = plugin.enableDragSelection({ color: "rgba(120,113,108,0.22)" });
    plugin.on("region-created", (region) => {
      if (region.id.startsWith("c:")) return;
      if (draftRegion.current && draftRegion.current !== region) draftRegion.current.remove();
      draftRegion.current = region;
      handlers.current.onDraft({ start: region.start, end: region.end });
    });
    plugin.on("region-updated", (region) => {
      if (region === draftRegion.current) handlers.current.onDraft({ start: region.start, end: region.end });
    });
    // Like a DAW: clicking off the selection drops it (the click still moves the playhead).
    instance.on("click", (x) => {
      const at = x * instance.getDuration(), r = draftRegion.current;
      // The click that ends a drag lands on the region's edge: keep that one.
      if (r && at >= r.start - 0.05 && at <= r.end + 0.05) return;
      handlers.current.onBlankClick();
    });
    plugin.on("region-clicked", (region, e) => {
      e.stopPropagation();
      region.play(true);
    });

    controls.current = {
      seek: (s, play) => {
        instance.setTime(s);
        if (play) void instance.play();
      },
      playRange: (start, end) => {
        instance.setTime(start);
        void instance.play();
        if (end != null) {
          // Stop at the end of the region, like a loop marker in a DAW.
          const stop = instance.on("timeupdate", (s) => {
            if (s >= end) {
              instance.pause();
              stop();
            }
          });
          instance.once("pause", stop);
        }
      },
      time: () => instance.getCurrentTime(),
      playing: () => instance.isPlaying(),
      clearDraft: () => {
        draftRegion.current?.remove();
        draftRegion.current = null;
      },
    };

    return () => {
      stopSelection();
      controls.current = null;
      draftRegion.current = null;
      instance.destroy();
    };
    // One player per version: the parent keys this component by version id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playback.url]);

  // Runs after the player effect above, so a player rebuilt for a new version gets the volume too.
  const volume = useVolume();
  useEffect(() => ws.current?.setVolume(volume), [volume, playback.url]);

  // Theme follows the app without rebuilding the player.
  useEffect(() => {
    ws.current?.setOptions({
      waveColor: dark ? "#404040" : "#d6d3d1",
      progressColor: dark ? "#f5f5f5" : "#1c1917",
      cursorColor: dark ? "#f5f5f5" : "#1c1917",
    });
  }, [dark]);

  // Comment regions coloured by kind and state. Points show as thin markers.
  useEffect(() => {
    const plugin = regions.current;
    if (!plugin || !ready) return;
    for (const r of plugin.getRegions()) if (r.id.startsWith("c:")) r.remove();
    for (const c of comments)
      plugin.addRegion({
        id: `c:${c.id}`,
        start: c.startSeconds,
        end: c.endSeconds ?? c.startSeconds,
        color: regionColor(c),
        drag: false,
        resize: false,
      });
  }, [comments, ready]);

  const toggle = () => void ws.current?.playPause();

  return (
    <div className="rounded-xl border border-stone-200 p-3 dark:border-neutral-800">
      <div ref={container} data-waveform className={cn("touch-pan-y transition-opacity", !ready && "opacity-60")} />
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          onClick={toggle}
          disabled={!ready}
          aria-label={playing ? t("track.pause") : t("track.play")}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-stone-900 text-white transition hover:bg-stone-700 disabled:opacity-40 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-300"
        >
          {!ready ? <Loader2 size={17} className="animate-spin" /> : playing ? <Pause size={17} /> : <Play size={17} className="translate-x-px" />}
        </button>
        <span className="text-sm tabular-nums text-stone-500 dark:text-neutral-400">
          {formatTime(time)} / {formatTime(playback.durationSeconds)}
        </span>
        <VolumeControl />
        <div className="flex-1" />
        {extra}
      </div>
    </div>
  );
}

// ---------- upload ----------

function UploadDropZone({
  release,
  track,
  onUploaded,
  children,
}: {
  release: ReleaseDetails;
  track: Track;
  onUploaded: (versionId: string) => void;
  children: (upload: { button: (label: string, variant?: "primary" | "secondary") => React.ReactNode; progress: React.ReactNode }) => React.ReactNode;
}) {
  const { t } = useTranslation();
  const upload = useUploadVersionMutation(release.id, track.id);
  const input = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<{ stage: UploadStage; part: number } | null>(null);
  const [over, setOver] = useState(false);

  // Closing the tab mid-upload loses the file: ask first.
  useEffect(() => {
    if (!upload.isPending) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [upload.isPending]);

  const start = (file: File | undefined) => {
    if (!file || upload.isPending) return;
    upload.mutate(
      { file, onProgress: (s, part) => setStage({ stage: s, part }) },
      {
        onSuccess: (id) => {
          toast.success(t("track.uploaded"));
          onUploaded(id);
        },
        onError: (err) =>
          toast.error(
            err instanceof UploadError ? t(`track.err_${err.reason}`) : getApiErrorMessage(err),
          ),
        onSettled: () => setStage(null),
      },
    );
  };

  const button = (label: string, variant: "primary" | "secondary" = "primary") => (
    <Button variant={variant} onClick={() => input.current?.click()} disabled={upload.isPending} icon={<Upload size={15} />}>
      {label}
    </Button>
  );
  const progress = stage && (
    <div className="mt-3">
      <div className="flex items-center justify-between text-sm text-stone-500 dark:text-neutral-400">
        <span>
          {stage.stage === "uploading" || stage.stage === "converting"
            ? t(`track.${stage.stage}`, { percent: Math.round(stage.part * 100) })
            : t(`track.${stage.stage}`)}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-stone-100 dark:bg-neutral-800">
        <motion.div
          className={cn("h-full rounded-full bg-stone-900 dark:bg-neutral-100", (stage.stage === "reading" || stage.stage === "saving") && "animate-pulse")}
          animate={{ width: `${stage.stage === "reading" ? 6 : stage.stage === "saving" ? 100 : Math.max(6, stage.part * 100)}%` }}
        />
      </div>
    </div>
  );

  return (
    <div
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
        start(e.dataTransfer.files[0]);
      }}
    >
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => {
          start(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {children({ button, progress })}
      {over && (
        <div className="pointer-events-none absolute inset-2 grid place-items-center rounded-xl border-2 border-dashed border-stone-400 bg-white/85 text-sm font-medium dark:border-neutral-500 dark:bg-neutral-900/85">
          {t("track.dropHere")}
        </div>
      )}
    </div>
  );
}

// ---------- comments ----------

function Composer({
  release,
  track,
  versionId,
  draft,
  textRef,
  onDone,
  onClickAway,
}: {
  release: ReleaseDetails;
  track: Track;
  versionId: string;
  draft: Draft;
  textRef: MutableRefObject<string>;
  onDone: () => void;
  onClickAway: () => void;
}) {
  const { t } = useTranslation();
  const add = useAddCommentMutation(release.id, track.id);
  const [text, setText] = useState("");
  const [kind, setKind] = useState<CommentKind>("Note");
  const input = useRef<HTMLTextAreaElement>(null);
  const form = useRef<HTMLFormElement>(null);
  textRef.current = text;
  const away = useRef(onClickAway);
  away.current = onClickAway;
  // A click anywhere else drops an empty draft. Click, not pointerdown: scrolling on a phone must not drop it.
  // Waveform clicks are judged by the player itself (inside the selection keeps it).
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (!target?.isConnected || form.current?.contains(target) || target.closest("[data-waveform]")) return;
      away.current();
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!text.trim()) return;
    add.mutate(
      { versionId, kind, startSeconds: draft.start, endSeconds: draft.end, text: text.trim() },
      { onSuccess: onDone, onError: (err) => toast.error(getApiErrorMessage(err)) },
    );
  };
  return (
    <form ref={form} onSubmit={submit} className="rounded-xl border border-stone-200 p-3 dark:border-neutral-800">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center">
          <TimeChip label={span(draft.start, draft.end)} kind={kind} />
          <button
            type="button"
            onClick={onDone}
            aria-label={t("track.clearSelection")}
            title={t("track.clearSelection")}
            className="ml-0.5 grid h-6 w-6 place-items-center rounded-md text-stone-400 transition hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-neutral-800 dark:hover:text-white"
          >
            <X size={14} />
          </button>
        </span>
        <div role="radiogroup" aria-label={t("track.kind")} className="inline-flex rounded-lg bg-stone-100 p-0.5 dark:bg-neutral-800">
          {(["Note", "Praise"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => (setKind(k), input.current?.focus())}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition",
                kind === k
                  ? "bg-white text-stone-900 shadow-sm dark:bg-neutral-950 dark:text-white"
                  : "text-stone-500 hover:text-stone-900 dark:text-neutral-400 dark:hover:text-white",
              )}
            >
              {k === "Note" ? <MessageSquare size={13} /> : <Sparkles size={13} className="text-violet-500" />}
              {t(k === "Note" ? "track.kindNote" : "track.kindPraise")}
            </button>
          ))}
        </div>
      </div>
      <textarea
        ref={input}
        autoFocus
        value={text}
        maxLength={1000}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit();
          if (e.key === "Escape") onDone();
        }}
        placeholder={t(kind === "Note" ? "track.commentPlaceholder" : "track.praisePlaceholder")}
        className={textareaClass}
      />
      <div className="mt-2 flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" disabled={!text.trim() || add.isPending}>
          {t("track.send")}
        </Button>
      </div>
    </form>
  );
}

function TimeChip({ label, onClick, kind = "Note" }: { label: string; onClick?: () => void; kind?: CommentKind }) {
  const cls = cn(
    "inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums",
    kind === "Praise"
      ? "bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300"
      : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  );
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      className={cn(cls, "transition", kind === "Praise" ? "hover:bg-violet-200 dark:hover:bg-violet-900/60" : "hover:bg-amber-200 dark:hover:bg-amber-900/60")}
    >
      <Play size={10} /> {label}
    </button>
  ) : (
    <span className={cls}>{label}</span>
  );
}

function CommentThread({
  release,
  track,
  comment,
  replies,
  myId,
  onSeek,
  date,
}: {
  release: ReleaseDetails;
  track: Track;
  comment: TrackComment;
  replies: TrackComment[];
  myId?: string;
  onSeek: () => void;
  date: (iso: string) => string;
}) {
  const { t } = useTranslation();
  const add = useAddCommentMutation(release.id, track.id);
  const update = useUpdateCommentMutation(release.id, track.id);
  const [replying, setReplying] = useState(false);
  const [reply, setReply] = useState("");

  const sendReply = (e: FormEvent) => {
    e.preventDefault();
    if (!reply.trim()) return;
    add.mutate(
      { versionId: comment.versionId, parentId: comment.id, startSeconds: comment.startSeconds, text: reply.trim() },
      { onSuccess: () => (setReply(""), setReplying(false)), onError: (err) => toast.error(getApiErrorMessage(err)) },
    );
  };

  return (
    <li className={cn("rounded-xl border border-stone-200 p-3 transition dark:border-neutral-800", comment.resolved && "bg-stone-50/70 dark:bg-neutral-900/60")}>
      <div className="flex items-start gap-2">
        <TimeChip label={span(comment.startSeconds, comment.endSeconds)} onClick={onSeek} kind={comment.kind} />
        <div className="min-w-0 flex-1">
          <CommentBody release={release} track={track} comment={comment} mine={comment.authorId === myId} date={date} />
          {replies.length > 0 && (
            <ul className="mt-2 space-y-2 border-l-2 border-stone-100 pl-3 dark:border-neutral-800">
              {replies.map((r) => (
                <li key={r.id}>
                  <CommentBody release={release} track={track} comment={r} mine={r.authorId === myId} date={date} />
                </li>
              ))}
            </ul>
          )}
          {replying ? (
            <form onSubmit={sendReply} className="mt-2 flex gap-2">
              <Input
                autoFocus
                value={reply}
                maxLength={1000}
                onChange={(e) => setReply(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && setReplying(false)}
                placeholder={t("track.replyPlaceholder")}
                className="py-2"
              />
              <Button type="submit" disabled={!reply.trim() || add.isPending}>
                {t("track.send")}
              </Button>
            </form>
          ) : (
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {comment.kind === "Praise" ? (
                <span className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-violet-600 dark:text-violet-300">
                  <Sparkles size={13} /> {t("track.kindPraise")}
                </span>
              ) : (
              <button
                type="button"
                onClick={() => update.mutate({ id: comment.id, resolved: !comment.resolved }, { onError: (err) => toast.error(getApiErrorMessage(err)) })}
                className={cn(
                  "inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition",
                  comment.resolved
                    ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300"
                    : "text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white",
                )}
              >
                <Check size={13} strokeWidth={3} /> {comment.resolved ? t("track.resolved") : t("track.markResolved")}
              </button>
              )}
              <button
                type="button"
                onClick={() => setReplying(true)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
              >
                <CornerDownRight size={13} /> {t("track.reply")}
              </button>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

/** Author, text, and for the author's own comment: edit in place and delete. */
function CommentBody({ release, track, comment, mine, date }: { release: ReleaseDetails; track: Track; comment: TrackComment; mine: boolean; date: (iso: string) => string }) {
  const { t, i18n } = useTranslation();
  const confirm = useConfirm();
  const update = useUpdateCommentMutation(release.id, track.id);
  const remove = useDeleteCommentMutation(release.id, track.id);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(comment.text);

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    update.mutate({ id: comment.id, text: text.trim() }, { onSuccess: () => setEditing(false), onError: (err) => toast.error(getApiErrorMessage(err)) });
  };
  const del = async () => {
    const ok = await confirm({
      title: t("track.deleteCommentTitle"),
      text: comment.parentId ? undefined : t("track.deleteCommentText"),
      confirmLabel: t("common.delete"),
      danger: true,
    });
    if (ok) remove.mutate(comment.id, { onError: (err) => toast.error(getApiErrorMessage(err)) });
  };

  return (
    <div className="group/comment">
      <p className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-neutral-400">
        <span className="font-medium text-stone-700 dark:text-neutral-200">{comment.authorName || "—"}</span>
        <span>· {date(comment.createdAt)}</span>
        {comment.editedAt && (
          <span title={new Date(comment.editedAt).toLocaleString(i18n.language)}>· {t("track.edited")}</span>
        )}
        {mine && !editing && (
          <span className="ml-auto flex opacity-100 transition sm:opacity-0 sm:group-hover/comment:opacity-100">
            <button type="button" onClick={() => (setText(comment.text), setEditing(true))} className="rounded p-1 hover:bg-stone-100 dark:hover:bg-neutral-800" aria-label={t("common.edit")}>
              <Pencil size={12} />
            </button>
            <button type="button" onClick={() => void del()} className="rounded p-1 hover:bg-stone-100 hover:text-red-600 dark:hover:bg-neutral-800" aria-label={t("common.delete")}>
              <Trash2 size={12} />
            </button>
          </span>
        )}
      </p>
      {editing ? (
        <form onSubmit={save} className="mt-1">
          <textarea autoFocus value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} className={textareaClass} />
          <div className="mt-1.5 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={!text.trim() || update.isPending}>
              {t("common.save")}
            </Button>
          </div>
        </form>
      ) : (
        <p className={cn("mt-0.5 whitespace-pre-wrap break-words text-sm", comment.resolved && !comment.parentId && "text-stone-500 line-through decoration-stone-300 dark:text-neutral-500 dark:decoration-neutral-600")}>
          {comment.text}
        </p>
      )}
    </div>
  );
}

/** Notes left on other versions: in v2 the team sees which v1 notes were fixed. Opening one jumps to its version. */
function OtherVersions({ release, track, comments, onOpen }: { release: ReleaseDetails; track: Track; comments: TrackComment[]; onOpen: (c: TrackComment) => void }) {
  const { t } = useTranslation();
  const update = useUpdateCommentMutation(release.id, track.id);
  const [open, setOpen] = useState(false);
  const sorted = useMemo(() => [...comments].sort((a, b) => b.versionNumber - a.versionNumber || a.startSeconds - b.startSeconds), [comments]);
  const openCount = comments.filter((c) => c.kind === "Note" && !c.resolved).length;

  return (
    <div className="rounded-xl bg-stone-50 dark:bg-neutral-900/60">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm font-medium" aria-expanded={open}>
        <ChevronDown size={16} className={cn("shrink-0 transition-transform", !open && "-rotate-90")} />
        {t("track.otherVersions", { count: comments.length })}
        {openCount > 0 && <span className="text-amber-600 dark:text-amber-400">· {t("track.openComments", { count: openCount })}</span>}
      </button>
      {open && (
        <ul className="space-y-1 px-3 pb-3">
          {sorted.map((c) => (
            <li key={c.id} className="flex items-start gap-2 text-sm">
              <span className="mt-0.5 shrink-0 rounded bg-stone-200 px-1.5 text-xs font-semibold leading-5 dark:bg-neutral-800">v{c.versionNumber}</span>
              <TimeChip label={span(c.startSeconds, c.endSeconds)} onClick={() => onOpen(c)} kind={c.kind} />
              <span className={cn("min-w-0 flex-1 break-words", c.resolved && "text-stone-500 line-through dark:text-neutral-500")}>{c.text}</span>
              {c.kind === "Praise" ? (
                <Sparkles size={16} className="mt-0.5 shrink-0 text-violet-500" aria-label={t("track.kindPraise")} />
              ) : (
              <button
                type="button"
                title={c.resolved ? t("track.resolved") : t("track.markResolved")}
                aria-label={c.resolved ? t("track.resolved") : t("track.markResolved")}
                onClick={() => update.mutate({ id: c.id, resolved: !c.resolved }, { onError: (err) => toast.error(getApiErrorMessage(err)) })}
                className={cn(
                  "grid h-5 w-5 shrink-0 place-items-center rounded-full border transition",
                  c.resolved ? "border-emerald-500 bg-emerald-500 text-white" : "border-stone-300 hover:border-stone-500 dark:border-neutral-600",
                )}
              >
                {c.resolved && <Check size={12} strokeWidth={3} />}
              </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
