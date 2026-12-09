import { type FormEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { NavLink, Navigate, Outlet, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import axios from "axios";
import {
  AlertCircle,
  AudioLines,
  Camera,
  Check,
  CheckCircle2,
  CircleDashed,
  Copy,
  Disc3,
  Crown,
  Inbox,
  LogOut,
  Plus,
  Settings,
  Timer,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { Avatar, AvatarGroup, Button, Card, EmptyState, Input, ProjectTile, Skeleton } from "./components";
import { useConfirm } from "./confirm";
import { getApiErrorMessage } from "./api/client";
import {
  rememberGroup,
  useCreateInviteMutation,
  useDeleteGroupMutation,
  useGroupId,
  useGroupsQuery,
  useInvitesQuery,
  useMeQuery,
  useMembersQuery,
  useRemoveMemberMutation,
  useRemoveGroupAvatarMutation,
  useRenameGroupMutation,
  useRevokeInviteMutation,
  useTasksQuery,
  useUploadGroupAvatarMutation,
  useUserStatsQuery,
} from "./api/hooks";
import { cn, formatDate, pageMotion, toAvatarBlob } from "./lib";
import type { Group, GroupMember, Invite, Task } from "./types";
import { TaskSection, useTaskDialogs } from "./task-list";

const newTask = () => window.dispatchEvent(new CustomEvent("open-new-task"));

function useProject() {
  const groupId = useGroupId();
  const groups = useGroupsQuery();
  return { groupId, groups, project: groups.data?.find((g) => g.id === groupId) };
}

// ---------- layout ----------

export function ProjectLayout() {
  const { t } = useTranslation();
  const { groupId } = useParams();
  const { groups, project } = useProject();
  const members = useMembersQuery();
  const [inviting, setInviting] = useState(false);

  useEffect(() => {
    if (project) rememberGroup(project.id);
  }, [project]);
  useEffect(() => {
    if (groups.isSuccess && !project) toast.error(t("groups.notFound"));
  }, [groups.isSuccess, project, t]);

  if (groups.isPending)
    return (
      <div className="space-y-4">
        <Skeleton className="h-16 w-72" />
        <Skeleton className="h-10 w-80" />
        <Skeleton className="h-20" />
      </div>
    );
  if (!project) return <Navigate to="/" replace />;
  const isOwner = project.role === "Owner";
  const people = (members.data ?? []).map((m) => ({ id: m.userId, username: m.username, avatarVersion: m.avatarVersion }));
  const tab = ({ isActive }: { isActive: boolean }) =>
    cn(
      "relative inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-1 pb-3 text-sm transition",
      isActive
        ? "border-stone-900 font-medium text-stone-950 dark:border-white dark:text-white"
        : "border-transparent text-stone-500 hover:text-stone-900 dark:text-neutral-400 dark:hover:text-neutral-100",
    );

  return (
    <motion.div {...pageMotion} key={groupId}>
      <div className="mb-6 flex flex-col gap-5 sm:flex-row sm:items-center">
        <ProjectTile id={project.id} name={project.name} avatarVersion={project.avatarVersion} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-semibold tracking-tight sm:text-3xl">{project.name}</h1>
          <p className="mt-1 flex items-center gap-2 text-sm text-stone-500 dark:text-neutral-400">
            {t("groups.members", { count: project.memberCount })}
            <span aria-hidden="true">·</span>
            {isOwner ? (
              <span className="inline-flex items-center gap-1">
                <Crown size={13} className="text-amber-500" /> {t("project.youOwn")}
              </span>
            ) : (
              t("project.youMember")
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <AvatarGroup users={people} max={5} />
          {isOwner && (
            <Button variant="secondary" onClick={() => setInviting(true)} icon={<UserPlus size={15} />}>
              {t("project.invite")}
            </Button>
          )}
          <Button onClick={newTask} icon={<Plus size={16} />}>
            <span className="hidden sm:inline">{t("task.new")}</span>
          </Button>
        </div>
      </div>

      <nav className="mb-7 flex gap-5 overflow-x-auto border-b border-stone-200 [scrollbar-width:none] dark:border-neutral-800 sm:gap-6" aria-label={t("project.sections")}>
        <NavLink to={`/p/${project.id}`} end className={tab}>
          <CheckCircle2 size={15} /> {t("project.tasks")}
        </NavLink>
        <NavLink to={`/p/${project.id}/releases`} className={tab}>
          <Disc3 size={15} /> {t("project.releases")}
        </NavLink>
        <NavLink to={`/p/${project.id}/beats`} className={tab}>
          <AudioLines size={15} /> {t("project.beats")}
        </NavLink>
        <NavLink to={`/p/${project.id}/members`} className={tab}>
          <Users size={15} /> {t("project.members")}
        </NavLink>
        <NavLink to={`/p/${project.id}/settings`} className={tab}>
          <Settings size={15} /> {t("project.settings")}
        </NavLink>
      </nav>

      <Outlet />
      <InviteDialog open={inviting} onClose={() => setInviting(false)} />
    </motion.div>
  );
}

// ---------- tasks ----------

type Filter = "active" | "overdue" | "done" | "all";

export function ProjectTasksPage() {
  const { t } = useTranslation();
  const query = useTasksQuery();
  const { open, recreate, dialogs } = useTaskDialogs();
  const [filter, setFilter] = useState<Filter>("active");
  const tasks = query.data ?? [];
  const byDue = (a: Task, b: Task) => Date.parse(a.dueDate) - Date.parse(b.dueDate);
  const overdue = tasks.filter((x) => x.isOverdue).sort(byDue);
  const inProgress = tasks.filter((x) => !x.isOverdue && x.status === "InProgress").sort(byDue);
  const todo = tasks.filter((x) => !x.isOverdue && x.status === "ToDo").sort(byDue);
  const done = tasks.filter((x) => x.status === "Done").sort((a, b) => byDue(b, a));
  const counts: Record<Filter, number> = {
    active: inProgress.length + todo.length + overdue.length,
    overdue: overdue.length,
    done: done.length,
    all: tasks.length,
  };
  const row = { onOpen: open, onRecreate: recreate, releaseBlocks: true };

  return (
    <div>
      <div className="mb-5 flex flex-wrap gap-1.5">
        {(["active", "overdue", "done", "all"] as const).map((key) => (
          <button
            key={key}
            onClick={() => setFilter(key)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm transition",
              filter === key
                ? "bg-stone-900 text-white shadow-sm dark:bg-white dark:text-stone-900"
                : "text-stone-600 hover:bg-stone-200/60 dark:text-neutral-400 dark:hover:bg-neutral-800",
            )}
          >
            {t(`tasks.${key}`)}
            <span className={cn("text-xs", filter === key ? "opacity-70" : "text-stone-400")}>{counts[key]}</span>
          </button>
        ))}
      </div>

      {query.isPending ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[74px] rounded-2xl" />
          ))}
        </div>
      ) : !tasks.length ? (
        <EmptyState
          icon={<Inbox size={24} />}
          title={t("project.emptyTitle")}
          text={t("project.emptyText")}
          action={
            <Button onClick={newTask} icon={<Plus size={16} />}>
              {t("task.new")}
            </Button>
          }
        />
      ) : (
        <div className="space-y-7">
          {(filter === "active" || filter === "overdue") && (
            <TaskSection title={t("today.overdue")} icon={<AlertCircle size={15} className="text-red-500" />} tone="red" tasks={overdue} {...row} />
          )}
          {filter === "active" && (
            <>
              <TaskSection title={t("today.inProgress")} icon={<Timer size={15} className="text-amber-500" />} tasks={inProgress} {...row} />
              <TaskSection title={t("today.toWork")} icon={<CircleDashed size={15} className="text-stone-400" />} tasks={todo} {...row} />
            </>
          )}
          {filter === "done" && <TaskSection title={t("tasks.done")} icon={<CheckCircle2 size={15} className="text-emerald-500" />} tasks={done} {...row} />}
          {filter === "all" && <TaskSection title={t("tasks.all")} tasks={[...tasks].sort(byDue)} {...row} />}
          {counts[filter] === 0 && (
            <p className="py-10 text-center text-sm text-stone-500 dark:text-neutral-400">{t(`tasks.empty_${filter}`)}</p>
          )}
        </div>
      )}
      {dialogs}
    </div>
  );
}

// ---------- invites ----------

function InvitesCard() {
  const { t } = useTranslation();
  const invites = useInvitesQuery(true);
  const create = useCreateInviteMutation();
  const revoke = useRevokeInviteMutation();

  const copy = async (invite: Invite) => {
    try {
      await navigator.clipboard.writeText(invite.code);
      toast.success(t("team.copied", { code: invite.code }));
    } catch {
      toast.info(t("team.copyFailed", { code: invite.code }));
    }
  };
  const make = async (body: { maxUses?: number }) => {
    try {
      await copy(await create.mutateAsync(body));
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    }
  };

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => make({})} disabled={create.isPending} icon={<Plus size={15} />}>
          {t("team.newCode")}
        </Button>
        <Button variant="secondary" onClick={() => make({ maxUses: 1 })} disabled={create.isPending}>
          {t("team.oneTime")}
        </Button>
      </div>
      {invites.data?.length ? (
        <ul className="mt-4 space-y-2">
          <AnimatePresence initial={false}>
            {invites.data.map((invite) => (
              <motion.li
                key={invite.id}
                layout
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-stone-200 bg-stone-50/60 px-3 py-2.5 dark:border-neutral-800 dark:bg-neutral-950/50"
              >
                <span className="font-mono text-lg font-semibold tracking-[0.18em]">{invite.code}</span>
                <span className="flex-1 text-xs text-stone-500 dark:text-neutral-400">
                  {t("team.validUntil", { date: formatDate(invite.expiresAt) })}
                  {" · "}
                  {invite.maxUses ? t("team.usesLeft", { count: invite.maxUses - invite.usedCount }) : t("team.used", { count: invite.usedCount })}
                </span>
                <Button variant="secondary" className="px-2.5 py-1.5" onClick={() => copy(invite)} icon={<Copy size={14} />}>
                  {t("team.copy")}
                </Button>
                <Button
                  variant="ghost"
                  className="px-2 py-1.5"
                  aria-label={t("team.revoke")}
                  title={t("team.revoke")}
                  disabled={revoke.isPending}
                  onClick={() => revoke.mutate(invite.id)}
                  icon={<Trash2 size={14} />}
                />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      ) : (
        !invites.isPending && <p className="mt-4 text-sm text-stone-500 dark:text-neutral-400">{t("team.noCodes")}</p>
      )}
    </div>
  );
}

function InviteDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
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
          className="fixed inset-0 z-50 grid place-items-center bg-stone-950/30 p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        >
          <motion.div initial={{ y: 12, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 12, scale: 0.98 }} className="w-full max-w-lg">
            <Card className="p-6 shadow-2xl">
              <div className="mb-1 flex items-center justify-between">
                <h2 className="text-lg font-semibold">{t("team.inviteTitle")}</h2>
                <button aria-label={t("common.close")} onClick={onClose} className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 dark:hover:bg-neutral-800">
                  <X size={18} />
                </button>
              </div>
              <p className="mb-5 text-sm text-stone-500 dark:text-neutral-400">{t("team.inviteText")}</p>
              <InvitesCard />
            </Card>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ---------- members ----------

function Stat({ label, value, warn }: { label: string; value?: number; warn?: boolean }) {
  return (
    <div className="min-w-14">
      <p className={cn("text-base font-semibold tabular-nums", warn && value ? "text-red-600" : "text-stone-900 dark:text-neutral-100")}>
        {value ?? "–"}
      </p>
      <p className="text-xs text-stone-500 dark:text-neutral-400">{label}</p>
    </div>
  );
}

function MemberRow({ member, tasks, isMe, canRemove, onRemove }: {
  member: GroupMember;
  tasks: Task[];
  isMe: boolean;
  canRemove: boolean;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const stats = useUserStatsQuery(member.userId);
  const active = tasks.filter((task) => task.status !== "Done").length;
  return (
    <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:gap-4">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar user={{ id: member.userId, username: member.username, avatarVersion: member.avatarVersion }} size="lg" />
        <div className="min-w-0">
          <p className="flex items-center gap-2 truncate font-medium">
            {member.username}
            {isMe && <span className="text-xs font-normal text-stone-400">({t("team.you")})</span>}
          </p>
          <p className="flex items-center gap-1 text-xs text-stone-500 dark:text-neutral-400">
            {member.role === "Owner" ? (
              <>
                <Crown size={12} className="text-amber-500" /> {t("team.owner")}
              </>
            ) : (
              t("team.member")
            )}
          </p>
        </div>
      </div>
      <div className="flex gap-5 text-sm">
        <Stat label={t("team.inWork")} value={active} />
        <Stat label={t("team.done")} value={stats.data?.completedTasks} />
        <Stat label={t("team.missed")} value={stats.data?.missedTasks} warn />
      </div>
      <div className="sm:w-28 sm:text-right">
        {canRemove && (
          <Button variant="ghost" className="px-2.5 py-1.5" onClick={onRemove} icon={isMe ? <LogOut size={14} /> : <UserMinus size={14} />}>
            {isMe ? t("team.leave") : t("team.remove")}
          </Button>
        )}
      </div>
    </div>
  );
}

export function ProjectMembersPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { project } = useProject();
  const me = useMeQuery();
  const members = useMembersQuery();
  const tasks = useTasksQuery();
  const remove = useRemoveMemberMutation();
  const confirm = useConfirm();
  const isOwner = project?.role === "Owner";

  const tasksByAssignee = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const task of tasks.data ?? [])
      for (const a of task.assignees ?? []) map.set(a.id, [...(map.get(a.id) ?? []), task]);
    return map;
  }, [tasks.data]);

  const onRemove = async (member: GroupMember) => {
    const isMe = member.userId === me.data?.id;
    const ok = await confirm({
      title: isMe ? t("team.leaveTitle", { group: project?.name }) : t("team.removeTitle", { name: member.username }),
      text: isMe ? t("team.leaveConfirm") : t("team.removeConfirm"),
      confirmLabel: isMe ? t("team.leave") : t("team.remove"),
      danger: true,
    });
    if (!ok) return;
    try {
      await remove.mutateAsync(member.userId);
      if (isMe) navigate("/", { replace: true });
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    }
  };

  if (!project) return null;
  return (
    <div className="space-y-6">
      {isOwner && (
        <Card className="p-5">
          <h2 className="font-semibold">{t("team.inviteTitle")}</h2>
          <p className="mb-4 mt-1 text-sm text-stone-500 dark:text-neutral-400">{t("team.inviteText")}</p>
          <InvitesCard />
        </Card>
      )}
      <Card className="divide-y divide-stone-100 dark:divide-neutral-800">
        {members.isPending
          ? [0, 1].map((i) => (
              <div key={i} className="flex items-center gap-3 px-5 py-4">
                <Skeleton className="h-11 w-11 rounded-full" />
                <Skeleton className="h-4 w-40" />
              </div>
            ))
          : members.data?.map((member) => {
              const isMe = member.userId === me.data?.id;
              return (
                <MemberRow
                  key={member.userId}
                  member={member}
                  tasks={tasksByAssignee.get(member.userId) ?? []}
                  isMe={isMe}
                  // The last owner cannot leave (server enforces it too).
                  canRemove={isMe ? member.role !== "Owner" : isOwner}
                  onRemove={() => onRemove(member)}
                />
              );
            })}
      </Card>
      {!isOwner && <p className="text-sm text-stone-500 dark:text-neutral-400">{t("team.askOwner")}</p>}
    </div>
  );
}

// ---------- settings ----------

function Section({ title, text, children, danger }: { title: string; text?: string; children: ReactNode; danger?: boolean }) {
  return (
    <Card className={cn("p-5", danger && "border-red-200 dark:border-red-900/70")}>
      <h2 className={cn("font-semibold", danger && "text-red-700 dark:text-red-400")}>{title}</h2>
      {text && <p className="mt-1 text-sm text-stone-500 dark:text-neutral-400">{text}</p>}
      <div className="mt-4">{children}</div>
    </Card>
  );
}

/** Any member may change the project picture (the name stays owner-only). */
function ProjectPhoto({ project }: { project: Group }) {
  const { t } = useTranslation();
  const upload = useUploadGroupAvatarMutation();
  const removePhoto = useRemoveGroupAvatarMutation();
  const confirm = useConfirm();
  const fileInput = useRef<HTMLInputElement>(null);

  const pick = async (file: File | undefined) => {
    if (fileInput.current) fileInput.current.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error(t("account.notImage"));
    try {
      await upload.mutateAsync(await toAvatarBlob(file));
      toast.success(t("settings.photoSaved"));
    } catch (error) {
      toast.error(axios.isAxiosError(error) ? getApiErrorMessage(error) : t("account.notImage"));
    }
  };
  const remove = async () => {
    if (!(await confirm({ title: t("settings.photoRemoveConfirm"), confirmLabel: t("account.removePhoto") }))) return;
    try {
      await removePhoto.mutateAsync();
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    }
  };

  return (
    <Section title={t("settings.photoTitle")} text={t("settings.photoText")}>
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="relative w-fit">
          <ProjectTile id={project.id} name={project.name} avatarVersion={project.avatarVersion} size="lg" className="h-20 w-20 text-2xl" />
          <button
            onClick={() => fileInput.current?.click()}
            disabled={upload.isPending}
            aria-label={t("account.changePhoto")}
            className="absolute -bottom-1.5 -right-1.5 grid h-8 w-8 place-items-center rounded-full bg-stone-900 text-white shadow-lg ring-4 ring-white transition hover:scale-105 dark:bg-white dark:text-stone-900 dark:ring-neutral-900"
          >
            <Camera size={15} />
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => fileInput.current?.click()} disabled={upload.isPending}>
            {upload.isPending ? t("common.saving") : t("account.changePhoto")}
          </Button>
          {project.avatarVersion && (
            <Button variant="ghost" onClick={remove} disabled={removePhoto.isPending} icon={<Trash2 size={15} />}>
              {t("account.removePhoto")}
            </Button>
          )}
          <input ref={fileInput} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
        </div>
      </div>
    </Section>
  );
}

export function ProjectSettingsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { project } = useProject();
  const me = useMeQuery();
  const rename = useRenameGroupMutation();
  const remove = useRemoveMemberMutation();
  const deleteGroup = useDeleteGroupMutation();
  const confirm = useConfirm();
  const [name, setName] = useState<string | null>(null);
  if (!project) return null;
  const isOwner = project.role === "Owner";
  const value = name ?? project.name;
  const changed = value.trim() !== project.name && value.trim().length > 0;

  const saveName = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await rename.mutateAsync(value.trim());
      setName(null);
      toast.success(t("settings.saved"));
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    }
  };
  const leave = async () => {
    const ok = await confirm({ title: t("team.leaveTitle", { group: project.name }), text: t("team.leaveConfirm"), confirmLabel: t("team.leave"), danger: true });
    if (!ok || !me.data) return;
    try {
      await remove.mutateAsync(me.data.id);
      navigate("/", { replace: true });
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    }
  };
  const destroy = async () => {
    const ok = await confirm({
      title: t("settings.deleteTitle", { group: project.name }),
      text: t("settings.deleteConfirm"),
      confirmLabel: t("settings.deleteButton"),
      danger: true,
      typeToConfirm: project.name,
    });
    if (!ok) return;
    try {
      await deleteGroup.mutateAsync(project.id);
      toast.success(t("settings.deleted", { group: project.name }));
      navigate("/", { replace: true });
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    }
  };

  return (
    <div className="max-w-2xl space-y-5">
      <ProjectPhoto project={project} />
      <Section title={t("settings.nameTitle")} text={isOwner ? t("settings.nameText") : t("settings.nameOwnerOnly")}>
        <form onSubmit={saveName} className="flex flex-col gap-2 sm:flex-row">
          <Input value={value} onChange={(e) => setName(e.target.value)} maxLength={100} disabled={!isOwner} aria-label={t("settings.nameTitle")} />
          {isOwner && (
            <Button disabled={!changed || rename.isPending} className="shrink-0" icon={<Check size={15} />}>
              {rename.isPending ? t("common.saving") : t("common.save")}
            </Button>
          )}
        </form>
      </Section>
      {isOwner ? (
        <Section title={t("settings.dangerTitle")} text={t("settings.deleteText")} danger>
          <Button
            variant="secondary"
            onClick={destroy}
            disabled={deleteGroup.isPending}
            icon={<Trash2 size={15} />}
            className="border-red-300 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950"
          >
            {t("settings.deleteButton")}
          </Button>
        </Section>
      ) : (
        <Section title={t("settings.leaveTitle")} text={t("settings.leaveText")} danger>
          <Button variant="secondary" onClick={leave} disabled={remove.isPending} icon={<LogOut size={15} />}>
            {t("team.leave")}
          </Button>
        </Section>
      )}
    </div>
  );
}
