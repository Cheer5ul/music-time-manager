import { type FormEvent, Fragment, useEffect, useRef, useState } from "react";
import axios from "axios";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Camera, Check, ChevronDown, ExternalLink, GraduationCap, NotebookPen, Pencil, Play, Plus, Trash2, X } from "lucide-react";
import { Button, Card, EmptyState, Input, PageHeader, Segmented, Skeleton } from "./components";
import { Cheatsheets } from "./cheatsheets";
import { useConfirm } from "./confirm";
import { cn, isTouch, pageMotion, toAvatarBlob } from "./lib";
import { getApiErrorMessage } from "./api/client";
import {
  type LearningLevel,
  type LearningSection,
  type LearningStep,
  type LearningVideo,
  useAddLearningItemMutation,
  useDeleteLearningItemMutation,
  useLearningQuery,
  sectionAvatarUrl,
  useReorderLearningMutation,
  useSectionAvatarMutation,
  useUpdateLearningItemMutation,
} from "./api/learning";
import { parseVideoUrl } from "./video-links";

/** What the add/edit dialog works on. */
type Editing =
  | { level: "section"; item?: LearningSection }
  | { level: "step"; parentId: string; item?: LearningStep }
  | { level: "video"; parentId: string; item?: LearningVideo };

/** Only http(s) links become clickable: the server checks this too, but a page never trusts stored data. */
const safeHref = (url: string) => (/^https?:\/\//i.test(url.trim()) ? url.trim() : undefined);

/** The video playing now; only one at a time, so a new one stops the previous. */
type Playing = { id: string; backup: boolean } | null;

const reveal = {
  initial: { height: 0, opacity: 0 },
  animate: { height: "auto", opacity: 1 },
  exit: { height: 0, opacity: 0 },
  transition: { duration: 0.22, ease: [0.3, 0, 0.2, 1] },
} as const;

export function LearningPage() {
  const { t } = useTranslation();
  const query = useLearningQuery();
  const [params, setParams] = useSearchParams();
  const [editMode, setEditMode] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [playing, setPlaying] = useState<Playing>(null);
  // undefined until the user picks: then the section of the linked step, or the first one.
  // Derived, not set in an effect, so the first paint shows it open without the opening animation.
  const [picked, setPicked] = useState<string | null>();
  const sections = query.data?.sections ?? [];
  const canEdit = !!query.data?.canEdit;
  // The open step lives in the address: a link to "Mixing, step 3" opens right there.
  const openStep = params.get("step");
  const linked = sections.find((s) => s.steps.some((st) => st.id === openStep)) ?? sections[0];
  const openId = picked === undefined ? linked?.id : picked;
  // The tab lives in the address too, so "Learning → Cheat sheets" can be linked and survives a reload.
  const tab = params.get("tab") === "cheats" ? "cheats" : "lessons";
  const setTab = (next: "lessons" | "cheats") =>
    setParams(
      (p) => {
        if (next === "cheats") p.set("tab", next);
        else p.delete("tab");
        return p;
      },
      { replace: true },
    );

  const toggleStep = (id: string) =>
    setParams(
      (p) => {
        if (p.get("step") === id) p.delete("step");
        else p.set("step", id);
        return p;
      },
      { replace: true },
    );

  return (
    <motion.div {...pageMotion}>
      <PageHeader
        title={t("learning.title")}
        description={t("learning.description")}
        action={
          tab === "lessons" &&
          canEdit &&
          sections.length > 0 && (
            <Button variant={editMode ? "primary" : "secondary"} onClick={() => setEditMode(!editMode)} icon={editMode ? <Check size={15} /> : <Pencil size={15} />}>
              {editMode ? t("learning.doneEditing") : t("common.edit")}
            </Button>
          )
        }
      />

      <div className="mb-6">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "lessons", label: t("learning.tabLessons"), icon: <GraduationCap size={14} /> },
            { value: "cheats", label: t("learning.tabCheats"), icon: <NotebookPen size={14} /> },
          ]}
        />
      </div>

      {tab === "cheats" ? (
        <Cheatsheets />
      ) : query.isPending ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : !sections.length ? (
        <EmptyState
          icon={<GraduationCap size={22} />}
          title={t("learning.emptyTitle")}
          text={canEdit ? t("learning.emptyEditor") : t("learning.emptyReader")}
          action={
            canEdit && (
              <Button icon={<Plus size={15} />} onClick={() => { setEditMode(true); setEditing({ level: "section" }); }}>
                {t("learning.addSection")}
              </Button>
            )
          }
        />
      ) : (
        // Two tiles a row on wide screens, one on phones. The open section spans the whole row right under
        // its tile; "dense" lets the next tile fill the gap beside the open one instead of dropping below.
        <div className="grid grid-flow-row-dense gap-3 sm:grid-cols-2">
          {sections.map((section, index) => (
            <Fragment key={section.id}>
              <SectionTile
                section={section}
                siblings={sections}
                index={index}
                open={openId === section.id}
                onToggle={() => setPicked(openId === section.id ? null : section.id)}
                editMode={editMode}
                onEdit={setEditing}
              />
              <AnimatePresence initial={false}>
                {openId === section.id && (
                  <motion.div key="open" {...reveal} className="overflow-hidden sm:col-span-2">
                    <SectionSteps
                      section={section}
                      column={index % 2 === 0 ? "left" : "right"}
                      openStep={openStep}
                      onToggleStep={toggleStep}
                      editMode={editMode}
                      onEdit={setEditing}
                      playing={playing}
                      onPlay={setPlaying}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </Fragment>
          ))}
          {editMode && (
            <button
              onClick={() => setEditing({ level: "section" })}
              className="focus-ring flex min-h-24 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-stone-300 text-sm font-medium text-stone-500 transition hover:border-stone-400 hover:text-stone-800 dark:border-neutral-700 dark:hover:border-neutral-500 dark:hover:text-neutral-200"
            >
              <Plus size={16} /> {t("learning.addSection")}
            </button>
          )}
          {sections.some((section) => section.steps.length > 0) && (
            <p className="mt-3 text-xs text-stone-500 dark:text-neutral-400 sm:col-span-2">{t("learning.videoCookies")}</p>
          )}
        </div>
      )}

      <ItemModal editing={editing} onClose={() => setEditing(null)} />
    </motion.div>
  );
}

// ---------- section: a tile with its picture; the open one shows a numbered path of steps ----------

function SectionPicture({ section, className }: { section: LearningSection; className?: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className={cn("grid shrink-0 place-items-center overflow-hidden rounded-2xl bg-stone-900 text-white dark:bg-neutral-100 dark:text-neutral-900", className)}>
      {section.avatarVersion && !broken ? (
        <img src={sectionAvatarUrl(section.id, section.avatarVersion)} alt="" className="h-full w-full object-cover" onError={() => setBroken(true)} />
      ) : (
        <GraduationCap size={24} />
      )}
    </span>
  );
}

function SectionTile({
  section,
  siblings,
  index,
  open,
  onToggle,
  editMode,
  onEdit,
}: {
  section: LearningSection;
  siblings: LearningSection[];
  index: number;
  open: boolean;
  onToggle: () => void;
  editMode: boolean;
  onEdit: (editing: Editing) => void;
}) {
  const { t } = useTranslation();
  const avatar = useSectionAvatarMutation();
  const fileInput = useRef<HTMLInputElement>(null);
  const videos = section.steps.reduce((sum, s) => sum + s.videos.length, 0);

  const pick = async (file: File | undefined) => {
    if (fileInput.current) fileInput.current.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error(t("account.notImage"));
    try {
      await avatar.mutateAsync({ id: section.id, image: await toAvatarBlob(file) });
    } catch (error) {
      toast.error(axios.isAxiosError(error) ? getApiErrorMessage(error) : t("account.notImage"));
    }
  };

  return (
    <Card
      className={cn(
        "flex flex-col transition-colors",
        // The open tile grows over the 12px gap and the panel's top border: tile and steps read as one folder tab.
        open && "relative z-10 -mb-[13px] rounded-b-none border-b-0 pb-[13px]",
      )}
    >
      <div className="flex items-center">
        {editMode && (
          <button
            onClick={() => fileInput.current?.click()}
            disabled={avatar.isPending}
            aria-label={t("learning.changePicture")}
            className="focus-ring group relative my-4 ml-4 shrink-0 rounded-2xl"
          >
            <SectionPicture section={section} className="h-14 w-14" />
            <span className="absolute -bottom-1.5 -right-1.5 grid h-7 w-7 place-items-center rounded-full bg-stone-900 text-white shadow-lg ring-4 ring-white transition group-hover:scale-105 dark:bg-white dark:text-black dark:ring-neutral-900">
              <Camera size={13} />
            </span>
            <input ref={fileInput} type="file" accept="image/*" hidden onChange={(e) => void pick(e.target.files?.[0])} />
          </button>
        )}
        <button onClick={onToggle} aria-expanded={open} className="focus-ring flex min-w-0 flex-1 items-center gap-4 rounded-xl p-4 text-left">
          {!editMode && <SectionPicture section={section} className="h-14 w-14" />}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-lg font-semibold tracking-tight">{section.title}</span>
            <span className="block truncate text-sm text-stone-500 dark:text-neutral-400">
              {t("learning.steps", { count: section.steps.length })} · {t("learning.videos", { count: videos })}
            </span>
          </span>
          <ChevronDown size={18} className={cn("shrink-0 text-stone-400 transition-transform duration-200", open && "rotate-180")} />
        </button>
      </div>
      {editMode && (
        <div className="flex justify-end border-t border-stone-100 px-3 py-1.5 dark:border-neutral-800">
          <ItemActions
            level="section"
            id={section.id}
            title={section.title}
            siblings={siblings.map((s) => s.id)}
            index={index}
            childCount={section.steps.length}
            onEdit={() => onEdit({ level: "section", item: section })}
          />
        </div>
      )}
    </Card>
  );
}

function SectionSteps({
  section,
  column,
  openStep,
  onToggleStep,
  editMode,
  onEdit,
  playing,
  onPlay,
}: {
  section: LearningSection;
  /** Where its tile sits on wide screens: that top corner stays square to join the tile. */
  column: "left" | "right";
  openStep: string | null;
  onToggleStep: (id: string) => void;
  editMode: boolean;
  onEdit: (editing: Editing) => void;
  playing: Playing;
  onPlay: (playing: Playing) => void;
}) {
  const { t } = useTranslation();
  return (
    <Card className={cn("rounded-t-none px-3 pb-5 pt-4 sm:rounded-t-xl sm:px-5", column === "left" ? "sm:rounded-tl-none" : "sm:rounded-tr-none")}>
      {!section.steps.length && !editMode && <p className="py-3 text-center text-sm text-stone-500">{t("learning.noSteps")}</p>}
      <ol>
        {section.steps.map((step, i) => (
          <StepRow
            key={step.id}
            step={step}
            number={i + 1}
            last={i === section.steps.length - 1 && !editMode}
            sectionId={section.id}
            siblings={section.steps.map((s) => s.id)}
            open={openStep === step.id}
            onToggle={() => onToggleStep(step.id)}
            editMode={editMode}
            onEdit={onEdit}
            playing={playing}
            onPlay={onPlay}
          />
        ))}
      </ol>
      {editMode && (
        <button
          onClick={() => onEdit({ level: "step", parentId: section.id })}
          className="focus-ring ml-1 flex items-center gap-3 rounded-xl py-1.5 pr-3 text-sm font-medium text-stone-500 hover:text-stone-900 dark:hover:text-neutral-100"
        >
          <span className="grid h-8 w-8 place-items-center rounded-full border border-dashed border-stone-300 dark:border-neutral-600">
            <Plus size={15} />
          </span>
          {t("learning.addStep")}
        </button>
      )}
    </Card>
  );
}

// ---------- step: a numbered circle on a line, opens into its videos ----------

function StepRow({
  step,
  number,
  last,
  sectionId,
  siblings,
  open,
  onToggle,
  editMode,
  onEdit,
  playing,
  onPlay,
}: {
  step: LearningStep;
  number: number;
  last: boolean;
  sectionId: string;
  siblings: string[];
  open: boolean;
  onToggle: () => void;
  editMode: boolean;
  onEdit: (editing: Editing) => void;
  playing: Playing;
  onPlay: (playing: Playing) => void;
}) {
  const { t } = useTranslation();
  return (
    <li className="relative pb-1 pl-11 sm:pl-12">
      {/* The path that joins the steps, so the order reads at a glance. */}
      {!last && <span aria-hidden className="absolute bottom-0 left-[1.15rem] top-10 w-px bg-stone-200 dark:bg-neutral-700" />}
      <span
        aria-hidden
        className={cn(
          "absolute left-1 top-1.5 grid h-[2.3rem] w-[2.3rem] place-items-center rounded-full border text-sm font-semibold tabular-nums transition-colors",
          open
            ? "border-stone-900 bg-stone-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900"
            : "border-stone-300 bg-white text-stone-700 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-200",
        )}
      >
        {number}
      </span>
      <div className="flex items-center gap-1">
        <button
          onClick={onToggle}
          aria-expanded={open}
          className="focus-ring flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2.5 text-left transition hover:bg-stone-50 dark:hover:bg-neutral-800/60"
        >
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{step.title}</span>
            <span className="block text-xs text-stone-500 dark:text-neutral-400">{t("learning.videos", { count: step.videos.length })}</span>
          </span>
          <ChevronDown size={16} className={cn("shrink-0 text-stone-400 transition-transform duration-200", open && "rotate-180")} />
        </button>
        {editMode && (
          <ItemActions
            level="step"
            id={step.id}
            parentId={sectionId}
            title={step.title}
            siblings={siblings}
            index={number - 1}
            childCount={step.videos.length}
            onEdit={() => onEdit({ level: "step", parentId: sectionId, item: step })}
          />
        )}
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div {...reveal} className="overflow-hidden">
            <div className="space-y-4 pb-5 pt-1 sm:px-2">
              {step.description && (
                <p className="whitespace-pre-line text-sm leading-relaxed text-stone-600 dark:text-neutral-300">{step.description}</p>
              )}
              {!step.videos.length && !editMode && <p className="text-sm text-stone-500">{t("learning.noVideos")}</p>}
              <div className="grid gap-4 sm:grid-cols-2">
                {step.videos.map((video, i) => (
                  <VideoCard
                    key={video.id}
                    video={video}
                    stepId={step.id}
                    siblings={step.videos.map((v) => v.id)}
                    index={i}
                    editMode={editMode}
                    onEdit={() => onEdit({ level: "video", parentId: step.id, item: video })}
                    playing={playing?.id === video.id ? playing : null}
                    onPlay={onPlay}
                  />
                ))}
                {editMode && (
                  <button
                    onClick={() => onEdit({ level: "video", parentId: step.id })}
                    className="focus-ring flex min-h-24 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-stone-300 text-sm font-medium text-stone-500 transition hover:border-stone-400 hover:text-stone-800 dark:border-neutral-700 dark:hover:text-neutral-200"
                  >
                    <Plus size={18} />
                    {t("learning.addVideo")}
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

// ---------- video: a preview that turns into the player on a click ----------

function VideoCard({
  video,
  stepId,
  siblings,
  index,
  editMode,
  onEdit,
  playing,
  onPlay,
}: {
  video: LearningVideo;
  stepId: string;
  siblings: string[];
  index: number;
  editMode: boolean;
  onEdit: () => void;
  playing: Playing;
  onPlay: (playing: Playing) => void;
}) {
  const { t } = useTranslation();
  const main = parseVideoUrl(video.url);
  const backup = video.backupUrl ? parseVideoUrl(video.backupUrl) : null;
  const current = playing?.backup ? backup : main;
  const currentUrl = playing?.backup ? video.backupUrl! : video.url;

  return (
    <div className="min-w-0">
      <div className="relative aspect-video overflow-hidden rounded-xl bg-stone-900 dark:bg-neutral-800">
        {playing && current ? (
          <iframe
            key={current.embedUrl}
            src={current.embedUrl}
            title={video.title}
            className="absolute inset-0 h-full w-full"
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            // YouTube refuses to play without the page's origin ("Error 153"), the Android app included.
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : (
          <button
            onClick={() => (main ? onPlay({ id: video.id, backup: false }) : safeHref(video.url) && window.open(safeHref(video.url), "_blank", "noopener"))}
            aria-label={t("learning.play", { title: video.title })}
            className="focus-ring group absolute inset-0 grid place-items-center"
          >
            {main?.thumbnail && (
              <img src={main.thumbnail} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-90 transition group-hover:opacity-100" />
            )}
            {!main?.thumbnail && (
              <span className="absolute left-3 top-3 rounded-md bg-white/10 px-2 py-0.5 text-xs font-medium text-white/80">{main?.host ?? t("learning.link")}</span>
            )}
            <span className="relative grid h-14 w-14 place-items-center rounded-full bg-white/95 text-black shadow-lg transition group-hover:scale-105">
              <Play size={22} className="ml-0.5" fill="currentColor" />
            </span>
          </button>
        )}
      </div>
      <div className="mt-2 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-sm font-medium leading-snug">{video.title}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500 dark:text-neutral-400">
            <a href={safeHref(currentUrl)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-stone-900 dark:hover:text-neutral-100">
              <ExternalLink size={12} /> {t("learning.openOn", { host: (playing?.backup ? backup : main)?.host ?? t("learning.site") })}
            </a>
            {backup && (
              <button
                onClick={() => onPlay({ id: video.id, backup: !playing?.backup })}
                className="inline-flex items-center gap-1 underline-offset-2 hover:text-stone-900 hover:underline dark:hover:text-neutral-100"
              >
                {playing?.backup ? t("learning.watchOn", { host: main?.host ?? t("learning.site") }) : t("learning.notLoading", { host: backup.host })}
              </button>
            )}
          </div>
        </div>
        {editMode && (
          <ItemActions level="video" id={video.id} parentId={stepId} title={video.title} siblings={siblings} index={index} childCount={0} onEdit={onEdit} />
        )}
      </div>
    </div>
  );
}

// ---------- edit mode: move, edit, delete ----------

function ItemActions({
  level,
  id,
  parentId,
  title,
  siblings,
  index,
  childCount,
  onEdit,
}: {
  level: LearningLevel;
  id: string;
  parentId?: string;
  title: string;
  siblings: string[];
  index: number;
  childCount: number;
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const reorder = useReorderLearningMutation();
  const remove = useDeleteLearningItemMutation();

  const move = (by: -1 | 1) => {
    const ids = [...siblings];
    [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
    reorder.mutate({ level, parentId, ids }, { onError: (err) => toast.error(getApiErrorMessage(err)) });
  };
  const del = async () => {
    const ok = await confirm({
      title: t(`learning.delete.${level}`, { title }),
      text: childCount ? t(`learning.deleteInside.${level}`, { count: childCount }) : t("learning.deleteText"),
      confirmLabel: t("common.delete"),
      danger: true,
    });
    if (ok) remove.mutate({ level, id }, { onError: (err) => toast.error(getApiErrorMessage(err)) });
  };
  const icon = "rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-900 disabled:opacity-30 disabled:hover:bg-transparent dark:hover:bg-neutral-800 dark:hover:text-neutral-100";

  return (
    <div className="flex shrink-0 items-center">
      <button className={icon} disabled={index === 0} onClick={() => move(-1)} aria-label={t("learning.moveUp")}>
        <ArrowUp size={15} />
      </button>
      <button className={icon} disabled={index === siblings.length - 1} onClick={() => move(1)} aria-label={t("learning.moveDown")}>
        <ArrowDown size={15} />
      </button>
      <button className={icon} onClick={onEdit} aria-label={t("common.edit")}>
        <Pencil size={15} />
      </button>
      <button className={cn(icon, "hover:text-red-600 dark:hover:text-red-400")} onClick={() => void del()} aria-label={t("common.delete")}>
        <Trash2 size={15} />
      </button>
    </div>
  );
}

// ---------- add / edit dialog ----------

function ItemModal({ editing, onClose }: { editing: Editing | null; onClose: () => void }) {
  const { t } = useTranslation();
  const add = useAddLearningItemMutation();
  const update = useUpdateLearningItemMutation();
  const avatar = useSectionAvatarMutation();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [url, setUrl] = useState("");
  const [backupUrl, setBackupUrl] = useState("");
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!editing) return;
    const item = editing.item;
    setTitle(item?.title ?? "");
    setDescription(editing.level === "step" ? (editing.item?.description ?? "") : "");
    setUrl(editing.level === "video" ? (editing.item?.url ?? "") : "");
    setBackupUrl(editing.level === "video" ? (editing.item?.backupUrl ?? "") : "");
    setTouched(false);
  }, [editing]);
  useEffect(() => {
    if (!editing) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, onClose]);

  // Paste a YouTube link, get its title: YouTube's oEmbed answers browsers directly.
  const youtubeUrl = editing?.level === "video" && parseVideoUrl(url)?.host === "YouTube" ? url.trim() : null;
  useEffect(() => {
    if (!youtubeUrl) return;
    const abort = new AbortController();
    fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(youtubeUrl)}`, { signal: abort.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { title?: string } | null) => data?.title && setTitle((old) => old || data.title!.slice(0, 100)))
      .catch(() => undefined);
    return () => abort.abort();
  }, [youtubeUrl]);

  const level = editing?.level ?? "section";
  const isVideo = level === "video";
  const mainVideo = parseVideoUrl(url);
  const backupVideo = backupUrl.trim() ? parseVideoUrl(backupUrl) : null;
  const valid = !!title.trim() && (!isVideo || (!!mainVideo && (!backupUrl.trim() || !!backupVideo)));
  const busy = add.isPending || update.isPending;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!editing || !valid) return;
    const body =
      level === "section"
        ? { title: title.trim() }
        : level === "step"
          ? { title: title.trim(), description: description.trim() || null }
          : { title: title.trim(), url: url.trim(), backupUrl: backupUrl.trim() || null };
    const done = { onSuccess: onClose, onError: (err: unknown) => toast.error(getApiErrorMessage(err)) };
    if (editing.item) update.mutate({ level, id: editing.item.id, ...body }, done);
    else add.mutate({ level, parentId: "parentId" in editing ? editing.parentId : undefined, ...body }, done);
  };

  const urlField = (value: string, set: (v: string) => void, label: string, optional: boolean) => {
    const parsed = value.trim() ? parseVideoUrl(value) : null;
    const wrong = !!value.trim() && !parsed;
    return (
      <label className="block">
        <span className="mb-1.5 flex items-center justify-between text-sm text-stone-500 dark:text-neutral-400">
          <span>
            {label}
            {optional && <span className="text-stone-400"> · {t("common.optional")}</span>}
          </span>
          {parsed && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <Check size={13} /> {parsed.host}
            </span>
          )}
        </span>
        <Input
          autoFocus={!isTouch && !optional}
          value={value}
          inputMode="url"
          maxLength={500}
          onChange={(e) => set(e.target.value)}
          placeholder="https://youtu.be/…"
          className={cn((wrong || (touched && !optional && !parsed)) && "border-red-500 focus:border-red-500")}
        />
        {wrong && <span className="mt-1 block text-xs text-red-600 dark:text-red-400">{t("learning.badLink")}</span>}
      </label>
    );
  };

  return (
    <AnimatePresence>
      {editing && (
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
                <h2 className="text-lg font-semibold">{t(`learning.${editing.item ? "edit" : "new"}.${level}`)}</h2>
                <button type="button" aria-label={t("common.close")} onClick={onClose} className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 dark:hover:bg-neutral-800">
                  <X size={18} />
                </button>
              </div>
              {isVideo && urlField(url, setUrl, t("learning.link"), false)}
              <label className="block">
                <span className="mb-1.5 block text-sm text-stone-500 dark:text-neutral-400">{t("common.title")}</span>
                <Input
                  autoFocus={!isTouch && !isVideo}
                  value={title}
                  maxLength={100}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t(`learning.placeholder.${level}`)}
                  className={cn(touched && !title.trim() && "border-red-500 focus:border-red-500")}
                />
              </label>
              {level === "step" && (
                <label className="block">
                  <span className="mb-1.5 block text-sm text-stone-500 dark:text-neutral-400">
                    {t("common.description")}
                    <span className="text-stone-400"> · {t("common.optional")}</span>
                  </span>
                  <textarea
                    value={description}
                    maxLength={1000}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={t("learning.placeholder.description")}
                    className="focus-ring min-h-24 w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm placeholder:text-stone-400 focus:border-stone-500 dark:border-neutral-700 dark:bg-neutral-950 dark:placeholder:text-neutral-500"
                  />
                </label>
              )}
              {isVideo && (
                <>
                  {urlField(backupUrl, setBackupUrl, t("learning.backupLink"), true)}
                  <p className="rounded-xl bg-stone-100 px-3 py-2.5 text-sm text-stone-500 dark:bg-neutral-800 dark:text-neutral-400">
                    {t("learning.linkNote")}
                  </p>
                </>
              )}
              <div className="flex items-center gap-2">
                {editing.level === "section" && editing.item?.avatarVersion && (
                  <Button
                    type="button"
                    variant="ghost"
                    icon={<Trash2 size={15} />}
                    disabled={avatar.isPending}
                    onClick={() => avatar.mutate({ id: editing.item!.id, image: null }, { onSuccess: onClose, onError: (err) => toast.error(getApiErrorMessage(err)) })}
                  >
                    {t("learning.removePicture")}
                  </Button>
                )}
                <div className="flex-1" />
                <Button type="button" variant="secondary" onClick={onClose}>
                  {t("common.cancel")}
                </Button>
                <Button type="submit" disabled={busy}>
                  {editing.item ? t("common.save") : t("common.add")}
                </Button>
              </div>
            </Card>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
