import { type ReactNode, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { toast } from "sonner";
import { ArrowRightLeft, Bell, Check, Disc3, Flame, Hand, MessageSquare, Music, PenLine, UserRoundCheck, X } from "lucide-react";
import { Link } from "react-router-dom";
import { Avatar, Button, Card, EmptyState, PageHeader, Skeleton } from "./components";
import { getApiErrorMessage } from "./api/client";
import { GroupProvider, useGroupId, useMeQuery, useMembersQuery } from "./api/hooks";
import {
  type Activity,
  type Handoff,
  type HandoffAction,
  useHandoffHistoryQuery,
  useHandoffMutation,
  useMarkNotificationsSeen,
  useNotificationsQuery,
} from "./api/handoffs";
import { useConfirm } from "./confirm";
import { cn, dueLabel } from "./lib";
import { TaskDetailsModal } from "./task-details";
import { formatTime } from "./track-pages";
import type { Task } from "./types";

/** Who did the latest thing to a handoff: its author while open or withdrawn, else whoever answered or took it. */
export const handoffActor = (h: Handoff) =>
  h.state === "Open" || h.state === "Cancelled" ? h.fromUserId : h.toUserId;

/** The handoff as news for this viewer. */
export function handoffText(h: Handoff, myId: string | undefined, t: TFunction) {
  const v = { from: h.fromName, to: h.toName ?? "", task: h.taskTitle };
  if (h.kind === "Offer") {
    if (h.toUserId === myId)
      return t(
        {
          Open: "handoff.n.offerToMe",
          Accepted: "handoff.n.offerToMeAccepted",
          Declined: "handoff.n.offerToMeDeclined",
          Cancelled: "handoff.n.offerToMeCancelled",
        }[h.state],
        v,
      );
    return t(h.state === "Declined" ? "handoff.n.myOfferDeclined" : "handoff.n.myOfferAccepted", v);
  }
  if (h.state === "Open") return t("handoff.n.drop", v);
  if (h.fromUserId === myId) return t("handoff.n.myDropTaken", v);
  return t(h.toUserId === myId ? "handoff.n.dropTakenByMe" : "handoff.n.dropTaken", v);
}

/** The activity as news for the viewer: marks and beat messages are always on their own track or beat. */
export function activityText(a: Activity, t: TFunction) {
  const at = a.startSeconds == null ? "" : a.endSeconds == null
    ? formatTime(a.startSeconds)
    : `${formatTime(a.startSeconds)}–${formatTime(a.endSeconds)}`;
  return t(`handoff.a.${a.kind}`, { name: a.actorName, title: a.title, release: a.releaseTitle ?? "", at });
}

/** Where the activity lives: the release page, or the project's beats. */
export const activityLink = (a: Activity) =>
  a.kind === "BeatComment" || !a.releaseId ? `/p/${a.groupId}/beats` : `/p/${a.groupId}/releases/${a.releaseId}`;

const activityIcon = {
  Release: <Disc3 size={13} />,
  Track: <Music size={13} />,
  Note: <PenLine size={13} />,
  Praise: <Flame size={13} />,
  BeatComment: <MessageSquare size={13} />,
};

function ActivityCard({ a }: { a: Activity }) {
  const { t } = useTranslation();
  return (
    <Card className="flex gap-3 p-4">
      <Avatar user={{ id: a.actorId, username: a.actorName }} size="md" className="shrink-0" />
      <div className="min-w-0 flex-1">
        <Link to={activityLink(a)} className="text-[15px] leading-6 hover:underline">
          {activityText(a, t)}
        </Link>
        {a.text && (
          <p className="mt-1 line-clamp-3 whitespace-pre-line break-words border-l-2 border-stone-200 pl-2.5 text-sm text-stone-600 dark:border-neutral-700 dark:text-neutral-300">
            {a.text}
          </p>
        )}
        <p className="mt-0.5 flex items-center gap-1 text-xs text-stone-500 dark:text-neutral-400">
          <span className={a.kind === "Praise" ? "text-orange-500" : undefined}>{activityIcon[a.kind]}</span>
          {a.groupName} · {dueLabel(a.createdAt)}
        </p>
      </div>
    </Card>
  );
}

/** One line of the task's handoff history, the same for every viewer. */
function historyText(h: Handoff, t: TFunction) {
  const v = { from: h.fromName, to: h.toName ?? "" };
  if (h.kind === "Drop") return t(h.state === "Accepted" ? "handoff.h.dropTaken" : "handoff.h.drop", v);
  return t(`handoff.h.offer${h.state}`, v);
}

function useRunHandoff() {
  const mutation = useHandoffMutation();
  const run = async (action: HandoffAction, done?: string) => {
    try {
      await mutation.mutateAsync(action);
      if (done) toast.success(done);
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    }
  };
  return { run, busy: mutation.isPending };
}

/** Accept / decline an offer, or take a dropped task. */
function RespondButtons({ h }: { h: Handoff }) {
  const { t } = useTranslation();
  const { run, busy } = useRunHandoff();
  if (!h.canRespond) return null;
  const act = (type: "accept" | "decline" | "take", done: string) =>
    void run({ type, groupId: h.groupId, handoffId: h.id }, done);
  return (
    <div className="mt-2.5 flex flex-wrap gap-2">
      {h.kind === "Offer" ? (
        <>
          <Button className="py-1.5" disabled={busy} icon={<Check size={14} />} onClick={() => act("accept", t("handoff.acceptedToast"))}>
            {t("handoff.accept")}
          </Button>
          <Button className="py-1.5" variant="secondary" disabled={busy} icon={<X size={14} />} onClick={() => act("decline", t("handoff.declinedToast"))}>
            {t("handoff.decline")}
          </Button>
        </>
      ) : (
        <Button className="py-1.5" disabled={busy} icon={<Hand size={14} />} onClick={() => act("take", t("handoff.takenToast"))}>
          {t("handoff.take")}
        </Button>
      )}
    </div>
  );
}

/** The task's handoff state for this viewer: what the card's menu offers and what its assignee row shows. */
export function useTaskHandoff(task: Task, enabled: boolean) {
  const { t } = useTranslation();
  const g = useGroupId();
  const me = useMeQuery().data;
  const members = useMembersQuery();
  const history = useHandoffHistoryQuery(g, task.id, enabled);
  const confirm = useConfirm();
  const { run, busy } = useRunHandoff();

  const items = enabled ? (history.data ?? []) : [];
  const onTask = (id: string) => task.assignees?.some((a) => a.id === id) ?? false;
  const others = members.data?.filter((m) => m.userId !== me?.id) ?? [];
  const candidates = others.filter((m) => !onTask(m.userId));
  const myOffer = items.find((h) => h.kind === "Offer" && h.state === "Open" && h.fromUserId === me?.id);
  const pending = items.find((h) => h.kind === "Offer" && h.state === "Open");
  const toAnswer = items.filter((h) => h.canRespond);
  const canHandOff = enabled && !!me && onTask(me.id) && task.status !== "Done" && others.length > 0 && !myOffer;

  const drop = async () => {
    const ok = await confirm({
      title: t("handoff.dropConfirmTitle", { task: task.title ?? "" }),
      text: t("handoff.dropConfirmText"),
      confirmLabel: t("handoff.drop"),
      danger: true,
    });
    if (ok) await run({ type: "drop", groupId: g, taskId: task.id }, t("handoff.droppedToast"));
  };
  const offer = async (toUserId: string, name: string) => {
    const ok = await confirm({
      title: t("handoff.offerConfirmTitle", { name, task: task.title ?? "" }),
      text: t("handoff.offerConfirmText", { name }),
      confirmLabel: t("handoff.offer"),
    });
    if (ok) await run({ type: "offer", groupId: g, taskId: task.id, toUserId }, t("handoff.offerSentToast", { name }));
    return ok;
  };
  const cancel = () => myOffer && void run({ type: "cancel", groupId: g, handoffId: myOffer.id });
  return { items, myOffer, pending, toAnswer, canHandOff, candidates, drop, offer, cancel, busy };
}
export type TaskHandoff = ReturnType<typeof useTaskHandoff>;

/** Under the assignees: an offer or a free task waiting for this viewer, or this viewer's own offer in flight. */
export function HandoffStatus({ handoff, me }: { handoff: TaskHandoff; me: string | undefined }) {
  const { t } = useTranslation();
  const { toAnswer, myOffer, pending, cancel, busy } = handoff;
  return (
    <>
      {toAnswer.map((h) => (
        <div key={h.id} className="mt-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">
          {h.kind === "Offer" ? t("handoff.offerBanner", { from: h.fromName }) : t("handoff.dropBanner", { from: h.fromName })}
          <RespondButtons h={h} />
        </div>
      ))}
      {myOffer ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">
          <ArrowRightLeft size={14} className="shrink-0" />
          <span className="flex-1">{t("handoff.waitingShort", { name: myOffer.toName })}</span>
          <button disabled={busy} onClick={cancel} className="font-medium underline-offset-2 hover:underline">
            {t("handoff.cancelOffer")}
          </button>
        </div>
      ) : (
        pending && toAnswer.length === 0 && (
          <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-300">
            {t("handoff.waitingOther", { from: pending.fromName, to: pending.toName })}
          </p>
        )
      )}
    </>
  );
}

/** A small panel over the task card (bottom sheet on phones); Esc closes only the panel. */
export function Panel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { t } = useTranslation();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      className="fixed inset-0 z-[55] grid items-end bg-stone-950/30 sm:place-items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        initial={{ y: 24 }}
        animate={{ y: 0 }}
        exit={{ y: 24 }}
        transition={{ duration: 0.18 }}
        className="w-full sm:max-w-sm"
      >
        <Card className="rounded-b-none p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:pb-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h3 className="font-semibold">{title}</h3>
            <button aria-label={t("common.close")} onClick={onClose} className="-mr-2 rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 dark:hover:bg-neutral-800">
              <X size={17} />
            </button>
          </div>
          {children}
        </Card>
      </motion.div>
    </motion.div>
  );
}

/** "Hand to a member": pick one person, then confirm. */
export function OfferPanel({ handoff, onClose }: { handoff: TaskHandoff; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Panel title={t("handoff.pickMember")} onClose={onClose}>
      <p className="-mt-2 mb-3 text-sm text-stone-500 dark:text-neutral-400">{t("handoff.offerHint")}</p>
      {handoff.candidates.length === 0 ? (
        <p className="text-sm text-stone-500">{t("handoff.noCandidates")}</p>
      ) : (
        <div className="space-y-1">
          {handoff.candidates.map((m) => (
            <button
              key={m.userId}
              disabled={handoff.busy}
              onClick={async () => (await handoff.offer(m.userId, m.username)) && onClose()}
              className="menu-item"
            >
              <Avatar user={{ id: m.userId, username: m.username, avatarVersion: m.avatarVersion }} size="sm" />
              {m.username}
            </button>
          ))}
        </div>
      )}
    </Panel>
  );
}

export function HistoryPanel({ items, onClose }: { items: Handoff[]; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Panel title={t("handoff.historyTitle")} onClose={onClose}>
      <ol className="space-y-3 border-l border-stone-200 pl-4 text-sm dark:border-neutral-700">
        {items.map((h) => (
          <li key={h.id}>
            <span className="text-stone-800 dark:text-neutral-200">{historyText(h, t)}</span>
            <span className="block text-xs text-stone-400">{dueLabel(h.resolvedAt ?? h.createdAt)}</span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

/** Handoffs and activity in one list, newest first, the way each list already orders itself. */
function feed(items: Handoff[], activity: Activity[]) {
  return [
    ...items.map((h) => ({ at: h.createdAt, h, a: undefined })),
    ...activity.map((a) => ({ at: a.createdAt, h: undefined, a })),
  ].sort((x, y) => Date.parse(y.at) - Date.parse(x.at));
}

export function NotificationsPage() {
  const { t } = useTranslation();
  const me = useMeQuery().data;
  const query = useNotificationsQuery();
  const seen = useMarkNotificationsSeen();
  const [open, setOpen] = useState<Handoff | null>(null);
  const unread = query.data?.unread ?? 0;
  // Opening the page reads everything; news arriving while it is open is read as well.
  useEffect(() => {
    if (unread > 0 && !seen.isPending) seen.mutate();
  }, [unread]);

  return (
    <div>
      <PageHeader title={t("handoff.title")} description={t("handoff.description")} />
      {query.isPending ? (
        <div className="space-y-3">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      ) : !query.data?.items.length && !query.data?.activity.length ? (
        <EmptyState icon={<Bell size={22} />} title={t("handoff.emptyTitle")} text={t("handoff.emptyText")} />
      ) : (
        <div className="space-y-2.5">
          {feed(query.data.items, query.data.activity).map(({ h, a }) => {
            if (a) return <ActivityCard key={`a${a.id}`} a={a} />;
            if (!h) return null;
            const actor = handoffActor(h);
            const name = actor === h.fromUserId ? h.fromName : (h.toName ?? "");
            return (
              <Card key={h.id} className={cn("flex gap-3 p-4", h.canRespond && "border-amber-300 dark:border-amber-800")}>
                <Avatar user={{ id: actor ?? h.fromUserId, username: name }} size="md" className="shrink-0" />
                <div className="min-w-0 flex-1">
                  <button onClick={() => setOpen(h)} className="text-left text-[15px] leading-6 hover:underline">
                    {handoffText(h, me?.id, t)}
                  </button>
                  <p className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">
                    {h.groupName} · {dueLabel(h.resolvedAt ?? h.createdAt)}
                  </p>
                  <RespondButtons h={h} />
                </div>
                {h.canRespond ? null : h.state === "Accepted" ? (
                  <UserRoundCheck size={16} className="mt-1 shrink-0 text-emerald-600" />
                ) : null}
              </Card>
            );
          })}
        </div>
      )}
      <GroupProvider value={open?.groupId ?? null}>
        <TaskDetailsModal taskId={open?.taskId ?? null} onClose={() => setOpen(null)} />
      </GroupProvider>
    </div>
  );
}
