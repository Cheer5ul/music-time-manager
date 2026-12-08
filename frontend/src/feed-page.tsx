import { type FormEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Heart, ImagePlus, MessageCircle, Music, Newspaper, Pause, Play, Trash2, X } from "lucide-react";
import axios from "axios";
import { Avatar, Button, Card, EmptyState, PageHeader, Skeleton } from "./components";
import { useConfirm } from "./confirm";
import { getApiErrorMessage } from "./api/client";
import { useMeQuery } from "./api/hooks";
import { ACCEPT as AUDIO_ACCEPT } from "./api/tracks";
import {
  MAX_MEDIA,
  MediaError,
  type PreparedMedia,
  VIDEO_TYPES,
  prepareMedia,
  shrinkPeaks,
  stableMediaUrl,
  useAddFeedCommentMutation,
  useCreatePostMutation,
  useDeleteFeedCommentMutation,
  useDeletePostMutation,
  useFeedCommentsQuery,
  useFeedQuery,
  useLikeMutation,
} from "./api/feed";
import { cn, dueLabel, pageMotion } from "./lib";
import type { FeedComment, FeedMedia, FeedPost } from "./types";
import { VolumeControl, useVolume } from "./volume";

const MAX_TEXT = 2000;
/** The box grows with the text up to this height, then scrolls. */
const MAX_BOX_PX = 320;

const clock = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
/** Without a time fragment some browsers show a black first frame instead of a picture. */
const framed = (url: string) => `${url}#t=0.1`;
const trackName = (fileName?: string | null) => (fileName ?? "").replace(/\.[^.]+$/, "") || "—";

export function FeedPage() {
  const { t } = useTranslation();
  const feed = useFeedQuery();
  const posts = feed.data?.pages.flatMap((p) => p.posts) ?? [];
  const more = useRef<HTMLDivElement>(null);

  // Like any social feed: the next page loads by itself when the end of the list comes near.
  useEffect(() => {
    const el = more.current;
    if (!el || !feed.hasNextPage) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && !feed.isFetchingNextPage) void feed.fetchNextPage();
    }, { rootMargin: "600px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, [feed.hasNextPage, feed.isFetchingNextPage, feed.fetchNextPage]);

  return (
    <motion.div {...pageMotion} className="mx-auto max-w-2xl">
      <PageHeader title={t("nav.feed")} description={t("feed.description")} />
      <Composer />
      <div className="mt-6 space-y-4">
        {feed.isPending ? (
          <>
            <Skeleton className="h-40" />
            <Skeleton className="h-64" />
          </>
        ) : posts.length === 0 ? (
          <EmptyState icon={<Newspaper size={22} />} title={t("feed.emptyTitle")} text={t("feed.emptyText")} />
        ) : (
          posts.map((post) => <PostCard key={post.id} post={post} />)
        )}
        <div ref={more} />
        {feed.isFetchingNextPage && <Skeleton className="h-40" />}
        {!feed.hasNextPage && posts.length > 5 && (
          <p className="py-4 text-center text-sm text-stone-400 dark:text-neutral-500">{t("feed.end")}</p>
        )}
      </div>
    </motion.div>
  );
}

function Composer() {
  const { t } = useTranslation();
  const me = useMeQuery().data;
  const create = useCreatePostMutation();
  const [text, setText] = useState("");
  const [media, setMedia] = useState<PreparedMedia[]>([]);
  const [preparing, setPreparing] = useState<string | null>(null);
  const [uploaded, setUploaded] = useState(0);
  const visualInput = useRef<HTMLInputElement>(null);
  const audioInput = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  // Grows with the text instead of a resize handle that could squeeze the box to a sliver.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight + 2, MAX_BOX_PX)}px`;
  }, [text]);

  const reasonText = (e: unknown) => {
    const reason = e instanceof MediaError ? e.reason : "unreadable";
    return t(`feed.mediaError.${reason}`);
  };

  const addFiles = async (files: FileList | null) => {
    const picked = Array.from(files ?? []);
    const room = MAX_MEDIA - media.length;
    if (picked.length > room) toast.error(t("feed.tooManyFiles", { count: MAX_MEDIA }));
    for (const file of picked.slice(0, Math.max(room, 0))) {
      setPreparing(t("feed.reading", { name: file.name }));
      try {
        const video = file.type.startsWith("video/") || /\.mov$/i.test(file.name);
        const ready = await prepareMedia(file, (part) =>
          setPreparing(t(video ? "feed.compressingVideo" : "feed.converting", { percent: Math.round(part * 100) })),
        );
        setMedia((old) => [...old, ready]);
      } catch (e) {
        toast.error(`${file.name}: ${reasonText(e)}`);
      }
    }
    setPreparing(null);
  };

  const drop = (i: number) =>
    setMedia((old) => {
      URL.revokeObjectURL(old[i].preview);
      return old.filter((_, j) => j !== i);
    });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if ((!text.trim() && !media.length) || create.isPending || preparing) return;
    setUploaded(0);
    create.mutate(
      { text: text.trim(), media, onProgress: setUploaded },
      {
        onSuccess: () => {
          media.forEach((m) => URL.revokeObjectURL(m.preview));
          setMedia([]);
          setText("");
        },
        // Storage errors come without our error format: say what happened in plain words.
        onError: (err) =>
          toast.error(axios.isAxiosError(err) && !err.config?.url?.startsWith("/") ? t("feed.uploadFailed") : getApiErrorMessage(err)),
      },
    );
  };

  if (!me) return null;
  const busy = create.isPending || !!preparing;
  const full = media.length >= MAX_MEDIA;
  const attach = "flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 disabled:opacity-40 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100";
  return (
    <Card className="p-4">
      <form onSubmit={submit} className="flex gap-3">
        <Avatar user={me} className="mt-0.5 ring-0" />
        <div className="min-w-0 flex-1">
          <textarea
            ref={box}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit(e);
            }}
            maxLength={MAX_TEXT}
            rows={3}
            placeholder={t("feed.placeholder")}
            aria-label={t("feed.placeholder")}
            className="focus-ring block min-h-[84px] w-full resize-none overflow-y-auto rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm leading-relaxed placeholder:text-stone-400 dark:border-neutral-800 dark:bg-neutral-900 dark:placeholder:text-neutral-500"
          />
          {(media.length > 0 || preparing) && (
            <div className="mt-2 flex flex-wrap gap-2">
              {media.map((m, i) => (
                <div key={m.preview} className="relative">
                  {m.kind === "Audio" ? (
                    <div className="flex h-20 w-44 flex-col justify-center gap-1 rounded-lg bg-stone-100 px-3 dark:bg-neutral-800">
                      <span className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-neutral-400">
                        <Music size={13} /> {clock(m.durationSeconds)}
                      </span>
                      <span className="line-clamp-2 text-sm font-medium leading-snug">{trackName(m.fileName)}</span>
                    </div>
                  ) : m.kind === "Video" ? (
                    <div className="relative h-20 w-20 overflow-hidden rounded-lg bg-black">
                      <video src={framed(m.preview)} muted preload="metadata" className="h-full w-full object-cover" />
                      <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 text-[10px] font-medium text-white">
                        {clock(m.durationSeconds)}
                      </span>
                    </div>
                  ) : (
                    <img src={m.preview} alt="" className="h-20 w-20 rounded-lg object-cover" />
                  )}
                  <button
                    type="button"
                    onClick={() => drop(i)}
                    disabled={create.isPending}
                    aria-label={t("feed.removeFile")}
                    className="absolute -right-1.5 -top-1.5 grid h-6 w-6 place-items-center rounded-full bg-stone-900 text-white shadow dark:bg-white dark:text-stone-900"
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
              {preparing && (
                <div className="flex h-20 max-w-56 items-center rounded-lg border border-dashed border-stone-300 px-3 text-xs text-stone-500 dark:border-neutral-700 dark:text-neutral-400">
                  <span className="line-clamp-3">{preparing}</span>
                </div>
              )}
            </div>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <input
              ref={visualInput}
              type="file"
              accept={["image/jpeg", "image/png", "image/webp", "image/heic", ...VIDEO_TYPES, ".mov"].join(",")}
              multiple
              hidden
              onChange={(e) => {
                void addFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <input
              ref={audioInput}
              type="file"
              accept={AUDIO_ACCEPT}
              multiple
              hidden
              onChange={(e) => {
                void addFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <button type="button" onClick={() => visualInput.current?.click()} disabled={busy || full} className={attach}>
              <ImagePlus size={16} /> {t("feed.addVisual")}
            </button>
            <button type="button" onClick={() => audioInput.current?.click()} disabled={busy || full} className={attach}>
              <Music size={16} /> {t("feed.addAudio")}
            </button>
            {media.length > 0 && <span className="px-1 text-xs text-stone-400">{media.length}/{MAX_MEDIA}</span>}
            {text.length > MAX_TEXT - 200 && <span className="text-xs text-stone-400">{MAX_TEXT - text.length}</span>}
            <Button type="submit" className="ml-auto" disabled={busy || (!text.trim() && !media.length)}>
              {create.isPending
                ? media.length
                  ? t("feed.uploading", { percent: Math.round(uploaded * 100) })
                  : t("feed.publishing")
                : t("feed.publish")}
            </Button>
          </div>
        </div>
      </form>
    </Card>
  );
}

function PostCard({ post }: { post: FeedPost }) {
  const { t } = useTranslation();
  const me = useMeQuery().data;
  const confirm = useConfirm();
  const like = useLikeMutation();
  const remove = useDeletePostMutation();
  const [showComments, setShowComments] = useState(false);
  const [viewing, setViewing] = useState<number | null>(null);
  const canDelete = me && (me.id === post.authorId || me.isSiteAdmin);
  const visual = post.media.filter((m) => m.kind !== "Audio");
  const audio = post.media.filter((m) => m.kind === "Audio");

  const del = async () => {
    const ok = await confirm({
      title: t("feed.deleteTitle"),
      text: t("feed.deleteText"),
      confirmLabel: t("common.delete"),
      danger: true,
    });
    if (ok) remove.mutate(post.id, { onError: (err) => toast.error(getApiErrorMessage(err)) });
  };

  return (
    <Card className="p-4">
      <div className="flex items-center gap-3">
        <Avatar user={{ id: post.authorId, username: post.authorName, avatarVersion: post.authorAvatarVersion }} className="ring-0" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{post.authorName || "—"}</p>
          <p className="text-xs text-stone-500 dark:text-neutral-400">{dueLabel(post.publishedAt)}</p>
        </div>
        {canDelete && (
          <button
            onClick={del}
            title={t("common.delete")}
            aria-label={t("common.delete")}
            className="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-red-600 dark:hover:bg-neutral-800"
          >
            <Trash2 size={16} />
          </button>
        )}
      </div>
      {post.text && <p className="mt-3 whitespace-pre-wrap break-words text-[15px] leading-relaxed">{post.text}</p>}
      {visual.length > 0 && <VisualGrid media={visual} onOpen={setViewing} />}
      {audio.length > 0 && (
        <div className="mt-3 space-y-2">
          {audio.map((m) => (
            <AudioPlayer key={m.id} media={m} />
          ))}
        </div>
      )}
      <div className="mt-3 flex items-center gap-1 border-t border-stone-100 pt-2 dark:border-neutral-800">
        <button
          onClick={() => like.mutate({ id: post.id, liked: !post.likedByMe })}
          aria-pressed={post.likedByMe}
          className={cn(
            "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm transition hover:bg-stone-100 dark:hover:bg-neutral-800",
            post.likedByMe ? "text-red-600 dark:text-red-400" : "text-stone-500 dark:text-neutral-400",
          )}
        >
          <Heart size={16} className={cn(post.likedByMe && "fill-current")} />
          {post.likes > 0 ? post.likes : t("feed.like")}
        </button>
        <button
          onClick={() => setShowComments((v) => !v)}
          aria-expanded={showComments}
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-stone-500 transition hover:bg-stone-100 dark:text-neutral-400 dark:hover:bg-neutral-800"
        >
          <MessageCircle size={16} />
          {post.comments > 0 ? t("feed.comments", { count: post.comments }) : t("feed.comment")}
        </button>
      </div>
      {showComments && <Comments postId={post.id} />}
      <AnimatePresence>
        {viewing !== null && (
          <Lightbox media={visual} index={viewing} onIndex={setViewing} onClose={() => setViewing(null)} />
        )}
      </AnimatePresence>
    </Card>
  );
}

/** 1 item: as is (a single video plays in place); 2: side by side; 3: one large and two small; 4: a 2×2 grid. */
function VisualGrid({ media, onOpen }: { media: FeedMedia[]; onOpen: (i: number) => void }) {
  const { t } = useTranslation();
  const single = media.length === 1;
  if (single && media[0].kind === "Video") {
    const m = media[0];
    return (
      <video
        src={framed(stableMediaUrl(m.id, m.url))}
        controls
        playsInline
        preload="metadata"
        className="mt-3 max-h-[70vh] w-full rounded-xl bg-black"
        style={{ aspectRatio: `${m.width / m.height}` }}
      />
    );
  }
  return (
    <div
      className={cn(
        "mt-3 grid gap-1 overflow-hidden rounded-xl",
        !single && "aspect-[4/3] grid-cols-2",
        media.length >= 3 && "grid-rows-2",
      )}
    >
      {media.map((m, i) => (
        <button
          key={m.id}
          onClick={() => onOpen(i)}
          aria-label={t(m.kind === "Video" ? "feed.openVideo" : "feed.openPhoto", { number: i + 1 })}
          className={cn("relative min-h-0 bg-stone-100 dark:bg-neutral-800", media.length === 3 && i === 0 && "row-span-2")}
          style={single ? { aspectRatio: `${Math.max(m.width / m.height, 0.8)}` } : undefined}
        >
          {m.kind === "Video" ? (
            <>
              <video src={framed(stableMediaUrl(m.id, m.url))} muted preload="metadata" className="absolute inset-0 h-full w-full object-cover" />
              <span className="absolute inset-0 grid place-items-center">
                <span className="grid h-12 w-12 place-items-center rounded-full bg-black/55 text-white">
                  <Play size={22} className="ml-0.5 fill-current" />
                </span>
              </span>
              <span className="absolute bottom-2 left-2 rounded bg-black/60 px-1.5 text-xs font-medium text-white">{clock(m.durationSeconds)}</span>
            </>
          ) : (
            <img src={stableMediaUrl(m.id, m.url)} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
          )}
        </button>
      ))}
    </div>
  );
}

function Lightbox({ media, index, onIndex, onClose }: { media: FeedMedia[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const go = (step: number) => onIndex((index + step + media.length) % media.length);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const item = media[index];
  const url = stableMediaUrl(item.id, item.url);
  const arrow = "absolute top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20";
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 grid place-items-center bg-black/90 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      {item.kind === "Video" ? (
        <video key={item.id} src={url} controls autoPlay playsInline className="max-h-full max-w-full rounded-lg" onClick={(e) => e.stopPropagation()} />
      ) : (
        <img src={url} alt="" className="max-h-full max-w-full rounded-lg object-contain" onClick={(e) => e.stopPropagation()} />
      )}
      <button onClick={onClose} aria-label={t("common.close")} className="absolute right-4 top-4 rounded-full p-2 text-white hover:bg-white/10">
        <X size={22} />
      </button>
      {media.length > 1 && (
        <>
          <button onClick={(e) => (e.stopPropagation(), go(-1))} aria-label={t("feed.prev")} className={cn(arrow, "left-4")}>
            <ChevronLeft size={22} />
          </button>
          <button onClick={(e) => (e.stopPropagation(), go(1))} aria-label={t("feed.next")} className={cn(arrow, "right-4")}>
            <ChevronRight size={22} />
          </button>
          <span className="absolute bottom-4 text-sm text-white/70">
            {index + 1} / {media.length}
          </span>
        </>
      )}
    </motion.div>
  );
}

/**
 * Mastered tracks peak near the top almost everywhere, which draws a solid block. Stretching the range the track
 * actually uses brings out its shape: quiet intro, drop, break.
 */
function contrast(peaks: number[]) {
  const min = Math.min(...peaks);
  const range = Math.max(...peaks) - min;
  if (range < 0.02) return peaks.map(() => 0.6);
  return peaks.map((p) => 0.12 + 0.88 * ((p - min) / range) ** 1.6);
}

/** One song plays at a time across the whole feed. */
let playing: HTMLAudioElement | null = null;

/** autoPlay: starts at once, for a player opened by a tap on "play". */
export function AudioPlayer({ media, autoPlay }: { media: FeedMedia; autoPlay?: boolean }) {
  const { t } = useTranslation();
  const audio = useRef<HTMLAudioElement>(null);
  const [isPlaying, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const wave = useRef<HTMLDivElement>(null);
  const [bars, setBars] = useState(80);
  const duration = media.durationSeconds;
  // One bar per ~3.5 px: 160 bars on a phone blur into a grey block.
  const peaks = contrast(shrinkPeaks(media.peaks?.length ? media.peaks : [0.3], bars));
  const played = duration ? time / duration : 0;
  const volume = useVolume();

  useEffect(() => {
    if (audio.current) audio.current.volume = volume;
  }, [volume]);

  useEffect(() => {
    const el = wave.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setBars(Math.max(20, Math.floor(entry.contentRect.width / 3.5))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const toggle = () => {
    const el = audio.current!;
    if (el.paused) {
      if (playing && playing !== el) playing.pause();
      playing = el;
      void el.play().catch(() => toast.error(t("feed.playFailed")));
    } else el.pause();
  };

  useEffect(() => {
    const el = audio.current;
    if (!autoPlay || !el) return;
    if (playing && playing !== el) playing.pause();
    playing = el;
    // A browser may refuse to start without a fresh tap; the play button is right there, so no error.
    void el.play().catch(() => undefined);
  }, [autoPlay]);

  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = audio.current!;
    const rect = e.currentTarget.getBoundingClientRect();
    el.currentTime = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1) * duration;
    setTime(el.currentTime);
    if (el.paused) toggle();
  };

  return (
    <div className="flex items-center gap-3 rounded-xl border border-stone-200 p-2.5 pr-3.5 dark:border-neutral-800">
      <audio
        ref={audio}
        src={stableMediaUrl(media.id, media.url)}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => (setPlaying(false), setTime(0))}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
      />
      <button
        onClick={toggle}
        aria-label={isPlaying ? t("feed.pause") : t("feed.play")}
        className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-stone-900 text-white transition hover:bg-stone-700 dark:bg-white dark:text-stone-900 dark:hover:bg-neutral-300"
      >
        {isPlaying ? <Pause size={17} className="fill-current" /> : <Play size={17} className="ml-0.5 fill-current" />}
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-sm font-medium">{trackName(media.fileName)}</p>
          <span className="shrink-0 text-xs tabular-nums text-stone-500 dark:text-neutral-400">
            {time > 0 ? `${clock(time)} / ` : ""}
            {clock(duration)}
          </span>
          <VolumeControl className="-my-1.5 ml-1" />
        </div>
        <div
          ref={wave}
          onClick={seek}
          role="slider"
          aria-label={t("feed.seek")}
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(time)}
          tabIndex={0}
          onKeyDown={(e) => {
            const el = audio.current!;
            if (e.key === "ArrowRight") el.currentTime = Math.min(el.currentTime + 5, duration);
            if (e.key === "ArrowLeft") el.currentTime = Math.max(el.currentTime - 5, 0);
          }}
          className="focus-ring mt-1.5 h-8 w-full cursor-pointer rounded"
        >
          {/* Stretched SVG: the bars fit any width, a phone included, instead of pushing the card wider. */}
          <svg viewBox={`0 0 ${peaks.length * 3} 100`} preserveAspectRatio="none" className="h-full w-full" aria-hidden>
            {peaks.map((p, i) => {
              const h = Math.max(p, 0.06) * 100;
              return (
                <rect
                  key={i}
                  x={i * 3}
                  y={(100 - h) / 2}
                  width={2}
                  height={h}
                  className={i / peaks.length < played ? "fill-stone-800 dark:fill-neutral-100" : "fill-stone-300 dark:fill-neutral-700"}
                />
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
}

function Comments({ postId }: { postId: string }) {
  const me = useMeQuery().data;
  const comments = useFeedCommentsQuery(postId);
  const add = useAddFeedCommentMutation(postId);
  const remove = useDeleteFeedCommentMutation(postId);
  return <CommentThread comments={comments} add={add} remove={remove} canDelete={(c) => !!me && (me.id === c.authorId || me.isSiteAdmin)} />;
}

/** A flat discussion with a reply box: posts in the feed and beats in a project share it. */
export function CommentThread({ comments, add, remove, canDelete }: {
  comments: { isPending: boolean; data?: FeedComment[] };
  add: { isPending: boolean; mutate: (text: string, options: { onSuccess: () => void; onError: (err: unknown) => void }) => void };
  remove: { mutate: (commentId: string, options: { onError: (err: unknown) => void }) => void };
  canDelete: (comment: FeedComment) => boolean;
}) {
  const { t } = useTranslation();
  const me = useMeQuery().data;
  const [text, setText] = useState("");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    add.mutate(text.trim(), { onSuccess: () => setText(""), onError: (err) => toast.error(getApiErrorMessage(err)) });
  };

  return (
    <div className="mt-2 space-y-3">
      {comments.isPending ? (
        <Skeleton className="h-10" />
      ) : (
        comments.data?.map((c) => <CommentRow key={c.id} comment={c} canDelete={canDelete(c)} onDelete={() => remove.mutate(c.id, { onError: (err) => toast.error(getApiErrorMessage(err)) })} />)
      )}
      {me && (
        <form onSubmit={submit} className="flex items-center gap-2">
          <Avatar user={me} size="sm" className="ring-0" />
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={1000}
            placeholder={t("feed.commentPlaceholder")}
            aria-label={t("feed.commentPlaceholder")}
            className="focus-ring h-9 min-w-0 flex-1 rounded-full border border-stone-200 bg-white px-3.5 text-sm placeholder:text-stone-400 dark:border-neutral-800 dark:bg-neutral-900"
          />
          <Button type="submit" className="h-9 rounded-full px-3" disabled={!text.trim() || add.isPending}>
            {t("feed.send")}
          </Button>
        </form>
      )}
    </div>
  );
}

function CommentRow({ comment, canDelete, onDelete }: { comment: FeedComment; canDelete: boolean; onDelete: () => void }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const del = async () => {
    if (await confirm({ title: t("feed.deleteCommentTitle"), confirmLabel: t("common.delete"), danger: true })) onDelete();
  };
  return (
    <div className="group/comment flex gap-2">
      <Avatar user={{ id: comment.authorId, username: comment.authorName, avatarVersion: comment.authorAvatarVersion }} size="sm" className="mt-0.5 ring-0" />
      <div className="min-w-0 flex-1 rounded-2xl bg-stone-100 px-3 py-2 dark:bg-neutral-800/70">
        <p className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-neutral-400">
          <span className="font-medium text-stone-700 dark:text-neutral-200">{comment.authorName || "—"}</span>
          <span>· {dueLabel(comment.createdAt)}</span>
          {canDelete && (
            <button
              onClick={del}
              aria-label={t("common.delete")}
              className="ml-auto rounded p-0.5 text-stone-400 opacity-0 transition hover:text-red-600 focus:opacity-100 group-hover/comment:opacity-100 max-md:opacity-100"
            >
              <Trash2 size={13} />
            </button>
          )}
        </p>
        <p className="mt-0.5 whitespace-pre-wrap break-words text-sm">{comment.text}</p>
      </div>
    </div>
  );
}
