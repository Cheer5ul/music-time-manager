import { type FormEvent, type ReactNode, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import {
  ArrowLeft,
  Ban,
  Check,
  Copy,
  Crown,
  GraduationCap,
  Hourglass,
  KeyRound,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShieldX,
  WifiOff,
  Trash2,
  UserMinus,
  Users,
  X,
} from "lucide-react";
import { Avatar, Button, Card, Input, LogoMark, PageHeader, useConfirmedLogout } from "./components";
import { useConfirm } from "./confirm";
import { getApiErrorMessage } from "./api/client";
import {
  useAdminUsersQuery,
  useCreateGroupMutation,
  useCreateInviteMutation,
  useDeleteGroupMutation,
  useGroupId,
  useGroupsQuery,
  useInvitesQuery,
  useJoinGroupMutation,
  useMeQuery,
  useMembersQuery,
  useRemoveMemberMutation,
  useRenameGroupMutation,
  useRevokeInviteMutation,
  useSetUserStatusMutation,
  useTasksQuery,
  useUserStatsQuery,
} from "./api/hooks";
import { useLearningEditorsQuery, useSetLearningEditorMutation } from "./api/learning";
import { cn, formatDate, pageMotion, isTouch } from "./lib";
import type { AccountStatus, GroupMember, Invite, Task } from "./types";

// ---------- full-screen states ----------

function CenteredScreen({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <main className="grid min-h-screen place-items-center bg-stone-50 px-4 dark:bg-neutral-950">
      <motion.section {...pageMotion} className="w-full max-w-md text-center">
        <div className="mx-auto mb-6 grid h-14 w-14 place-items-center rounded-2xl bg-stone-100 text-stone-900 dark:bg-neutral-800 dark:text-neutral-100">
          {icon}
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-stone-950 dark:text-neutral-100">{title}</h1>
        <div className="mt-3 text-sm leading-relaxed text-stone-600 dark:text-neutral-400">{children}</div>
      </motion.section>
    </main>
  );
}

function LogoutButton() {
  const { t } = useTranslation();
  const logout = useConfirmedLogout();
  return (
    <Button variant="ghost" icon={<LogOut size={15} />} onClick={logout}>
      {t("auth.logout")}
    </Button>
  );
}

export function PendingScreen() {
  const { t } = useTranslation();
  const me = useMeQuery();
  return (
    <CenteredScreen icon={<Hourglass size={26} />} title={t("pending.title", { name: me.data?.username })}>
      <p>{t("pending.text")}</p>
      <p className="mt-2 text-stone-500 dark:text-neutral-500">{t("pending.auto")}</p>
      <div className="mt-8 flex justify-center gap-2">
        <Button
          variant="secondary"
          icon={<RefreshCw size={15} className={cn(me.isFetching && "animate-spin")} />}
          onClick={() => me.refetch()}
        >
          {t("pending.check")}
        </Button>
        <LogoutButton />
      </div>
    </CenteredScreen>
  );
}

export function OfflineScreen({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <CenteredScreen icon={<WifiOff size={26} />} title={t("offline.title")}>
      <p>{t("offline.text")}</p>
      <div className="mt-8 flex justify-center">
        <Button variant="secondary" icon={<RefreshCw size={15} />} onClick={onRetry}>
          {t("common.retry")}
        </Button>
      </div>
    </CenteredScreen>
  );
}

export function BlockedScreen() {
  const { t } = useTranslation();
  return (
    <CenteredScreen icon={<ShieldX size={26} />} title={t("blocked.title")}>
      <p>{t("blocked.text")}</p>
      <div className="mt-8 flex justify-center">
        <LogoutButton />
      </div>
    </CenteredScreen>
  );
}

// ---------- onboarding: create or join ----------

/** Shows a typed code as XXXX-XXXX while keeping only valid characters. */
const formatCode = (raw: string) => {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  return clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
};

export function WelcomePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const me = useMeQuery();
  const groups = useGroupsQuery();
  const create = useCreateGroupMutation();
  const join = useJoinGroupMutation();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const mode = params.get("mode");
  const hasGroups = Boolean(groups.data?.length);

  const submitCreate = async (event: FormEvent) => {
    event.preventDefault();
    try {
      const group = await create.mutateAsync(name.trim());
      toast.success(t("welcome.created", { name: group.name }));
      navigate(`/p/${group.id}/members`, { replace: true });
    } catch {}
  };
  const submitJoin = async (event: FormEvent) => {
    event.preventDefault();
    try {
      const group = await join.mutateAsync(code);
      toast.success(t("welcome.joined", { name: group.name }));
      navigate(`/p/${group.id}`, { replace: true });
    } catch {}
  };

  const card = (active: boolean) =>
    cn("p-6 transition", active && "ring-2 ring-stone-900 dark:ring-white/60");

  return (
    <main className="min-h-screen bg-stone-50 px-4 py-10 dark:bg-neutral-950 sm:py-16">
      <motion.div {...pageMotion} className="mx-auto max-w-3xl">
        <div className="mb-10 flex items-center justify-between">
          <div className="flex items-center gap-2.5 font-semibold tracking-tight">
            <div className="grid h-8 w-8 place-items-center rounded-lg bg-stone-900 text-white dark:bg-neutral-100 dark:text-neutral-900">
              <LogoMark size={19} />
            </div>
            {t("appName")}
          </div>
          {me.data?.isSiteAdmin && (
            <Link
              to="/admin"
              title={t("admin.title")}
              aria-label={t("admin.title")}
              className="ml-auto mr-4 inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium text-stone-900 hover:underline dark:text-neutral-100"
            >
              <ShieldCheck size={16} /> <span className="hidden sm:inline">{t("admin.title")}</span>
            </Link>
          )}
          {hasGroups ? (
            <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-stone-500 hover:text-stone-900 dark:hover:text-neutral-100">
              <ArrowLeft size={15} /> {t("welcome.back")}
            </Link>
          ) : (
            <LogoutButton />
          )}
        </div>

        <h1 className="text-3xl font-semibold tracking-tight text-stone-950 dark:text-neutral-100 sm:text-4xl">
          {hasGroups ? t("welcome.titleMore") : t("welcome.title", { name: me.data?.username })}
        </h1>
        <p className="mt-3 max-w-xl text-stone-600 dark:text-neutral-400">{t("welcome.subtitle")}</p>

        <div className="mt-10 grid gap-4 md:grid-cols-2">
          <Card className={card(mode === "create")}>
            <div className="mb-4 grid h-10 w-10 place-items-center rounded-xl bg-stone-100 text-stone-900 dark:bg-neutral-800 dark:text-neutral-100">
              <Plus size={20} />
            </div>
            <h2 className="font-semibold">{t("welcome.createTitle")}</h2>
            <p className="mt-1 text-sm text-stone-500 dark:text-neutral-400">{t("welcome.createText")}</p>
            <form onSubmit={submitCreate} className="mt-5 space-y-3">
              <Input
                autoFocus={!isTouch && mode !== "join"}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("welcome.namePlaceholder")}
                maxLength={100}
                aria-label={t("welcome.nameLabel")}
                required
              />
              {create.isError && <p className="text-sm text-red-700">{getApiErrorMessage(create.error)}</p>}
              <Button className="w-full" disabled={create.isPending || !name.trim()}>
                {create.isPending ? t("common.creating") : t("welcome.createButton")}
              </Button>
            </form>
          </Card>

          <Card className={card(mode === "join")}>
            <div className="mb-4 grid h-10 w-10 place-items-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
              <KeyRound size={20} />
            </div>
            <h2 className="font-semibold">{t("welcome.joinTitle")}</h2>
            <p className="mt-1 text-sm text-stone-500 dark:text-neutral-400">{t("welcome.joinText")}</p>
            <form onSubmit={submitJoin} className="mt-5 space-y-3">
              <Input
                autoFocus={!isTouch && mode === "join"}
                value={code}
                onChange={(e) => setCode(formatCode(e.target.value))}
                placeholder="K7M2-QXPA"
                aria-label={t("welcome.codeLabel")}
                className="font-mono text-base tracking-[0.2em]"
                autoComplete="off"
                spellCheck={false}
                required
              />
              {join.isError && <p className="text-sm text-red-700">{getApiErrorMessage(join.error)}</p>}
              <Button className="w-full" variant="secondary" disabled={join.isPending || code.length < 9}>
                {join.isPending ? t("auth.pleaseWait") : t("welcome.joinButton")}
              </Button>
            </form>
          </Card>
        </div>
        <p className="mt-6 text-sm text-stone-500 dark:text-neutral-500">{t("welcome.hint")}</p>
        {!hasGroups && (
          <Link
            to="/tasks"
            onClick={() => localStorage.setItem("welcome_skipped", "1")}
            className="mt-3 inline-block text-sm font-medium text-stone-700 underline underline-offset-4 hover:text-stone-950 dark:text-neutral-300"
          >
            {t("welcome.skip")}
          </Link>
        )}
      </motion.div>
    </main>
  );
}

// ---------- site admin ----------

const statusStyle: Record<AccountStatus, string> = {
  Pending: "bg-amber-50 text-amber-700",
  Approved: "bg-emerald-50 text-emerald-700",
  Rejected: "bg-stone-100 text-stone-600",
  Banned: "bg-red-50 text-red-700",
};

export function AdminPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<"Pending" | "all">("Pending");
  const me = useMeQuery();
  const users = useAdminUsersQuery(tab === "all" ? undefined : tab);
  const setStatus = useSetUserStatusMutation();
  const confirm = useConfirm();
  const editors = useLearningEditorsQuery(!!me.data?.isSiteAdmin);
  const setEditor = useSetLearningEditorMutation();

  if (me.data && !me.data.isSiteAdmin) return null;

  const act = async (id: string, action: "approve" | "reject" | "ban", username: string) => {
    if (
      action === "ban" &&
      !(await confirm({ title: t("admin.banTitle", { name: username }), text: t("admin.banConfirm"), confirmLabel: t("admin.ban"), danger: true }))
    )
      return;
    setStatus.mutate(
      { id, action },
      {
        onSuccess: () => toast.success(t(`admin.done.${action}`, { name: username })),
        onError: (error) => toast.error(getApiErrorMessage(error)),
      },
    );
  };

  return (
    <motion.div {...pageMotion}>
      <PageHeader title={t("admin.title")} description={t("admin.description")} />
      <div className="mb-5 flex gap-5 border-b border-stone-200 dark:border-neutral-800">
        {(["Pending", "all"] as const).map((key) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={cn(
              "border-b-2 px-1 pb-2 text-sm",
              tab === key ? "border-stone-900 font-medium dark:border-neutral-100" : "border-transparent text-stone-500",
            )}
          >
            {t(key === "Pending" ? "admin.pending" : "admin.all")}
          </button>
        ))}
      </div>
      {users.isPending ? (
        <p className="text-sm text-stone-500">{t("common.loading")}</p>
      ) : !users.data?.length ? (
        <Card className="p-10 text-center text-sm text-stone-500">
          {tab === "Pending" ? t("admin.noPending") : t("admin.empty")}
        </Card>
      ) : (
        <Card className="divide-y divide-stone-100 dark:divide-neutral-800">
          {users.data.map((user) => {
            const self = user.id === me.data?.id;
            return (
              <div key={user.id} className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar user={user} />
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {user.username}
                      {user.isSiteAdmin && <ShieldBadge />}
                    </p>
                    <p className="text-xs text-stone-500">{t("admin.registered", { date: formatDate(user.createdAt) })}</p>
                  </div>
                </div>
                <span className={cn("w-fit rounded px-2 py-0.5 text-xs font-medium", statusStyle[user.status])}>
                  {t(`admin.status.${user.status}`)}
                </span>
                {!self && (
                  <div className="flex gap-1.5">
                    {user.status !== "Approved" && (
                      <Button className="px-3 py-1.5" disabled={setStatus.isPending} onClick={() => act(user.id, "approve", user.username)} icon={<Check size={14} />}>
                        {t("admin.approve")}
                      </Button>
                    )}
                    {user.status === "Pending" && (
                      <Button variant="secondary" className="px-3 py-1.5" disabled={setStatus.isPending} onClick={() => act(user.id, "reject", user.username)} icon={<X size={14} />}>
                        {t("admin.reject")}
                      </Button>
                    )}
                    {user.status === "Approved" && !user.isSiteAdmin && editors.data && (
                      <LearningEditorToggle
                        on={editors.data.includes(user.id)}
                        disabled={setEditor.isPending}
                        onChange={(canEdit) =>
                          setEditor.mutate(
                            { userId: user.id, canEdit },
                            {
                              onSuccess: () => toast.success(t(canEdit ? "admin.learningOn" : "admin.learningOff", { name: user.username })),
                              onError: (error) => toast.error(getApiErrorMessage(error)),
                            },
                          )
                        }
                      />
                    )}
                    {user.status === "Approved" && !user.isSiteAdmin && (
                      <Button variant="ghost" className="px-3 py-1.5" disabled={setStatus.isPending} onClick={() => act(user.id, "ban", user.username)} icon={<Ban size={14} />}>
                        {t("admin.ban")}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </Card>
      )}
    </motion.div>
  );
}

/** Lets an approved user edit the site-wide "Learning" catalog; pressed = allowed. */
function LearningEditorToggle({ on, disabled, onChange }: { on: boolean; disabled: boolean; onChange: (on: boolean) => void }) {
  const { t } = useTranslation();
  return (
    <Button
      variant="secondary"
      aria-pressed={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
      icon={on ? <Check size={14} /> : <GraduationCap size={14} />}
      className={cn(
        "px-3 py-1.5",
        on && "border-stone-900 bg-stone-900 text-white hover:bg-stone-700 dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-300",
      )}
    >
      {t(on ? "admin.learningEditor" : "admin.learningGrant")}
    </Button>
  );
}

function ShieldBadge() {
  const { t } = useTranslation();
  return <span className="ml-2 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold text-stone-900 dark:bg-neutral-800 dark:text-neutral-100">{t("admin.badge")}</span>;
}

// ---------- create / join dialogs (sidebar) ----------

function SmallDialog({ open, onClose, title, text, children }: { open: boolean; onClose: () => void; title: string; text: string; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 grid place-items-center bg-stone-950/30 p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}
          onKeyDown={(e) => e.key === "Escape" && onClose()}
        >
          <motion.div initial={{ y: 12, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 12, scale: 0.98 }} className="w-full max-w-sm">
            <Card className="p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-lg font-semibold">{title}</h2>
                <button aria-label={t("common.close")} onClick={onClose} className="-mr-1.5 -mt-1 rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 dark:hover:bg-neutral-800">
                  <X size={18} />
                </button>
              </div>
              <p className="mb-5 mt-1 text-sm text-stone-500 dark:text-neutral-400">{text}</p>
              {children}
            </Card>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function CreateProjectDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const create = useCreateGroupMutation();
  const [name, setName] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      const group = await create.mutateAsync(name.trim());
      toast.success(t("welcome.created", { name: group.name }));
      setName("");
      onClose();
      navigate(`/p/${group.id}/members`);
    } catch {}
  };
  return (
    <SmallDialog open={open} onClose={onClose} title={t("welcome.createTitle")} text={t("welcome.createText")}>
      <form onSubmit={submit} className="space-y-3">
        <Input autoFocus={!isTouch} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("welcome.namePlaceholder")} maxLength={100} aria-label={t("welcome.nameLabel")} />
        {create.isError && <p className="text-sm text-red-700">{getApiErrorMessage(create.error)}</p>}
        <Button className="w-full" disabled={create.isPending || !name.trim()}>
          {create.isPending ? t("common.creating") : t("welcome.createButton")}
        </Button>
      </form>
    </SmallDialog>
  );
}

export function JoinProjectDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const join = useJoinGroupMutation();
  const [code, setCode] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      const group = await join.mutateAsync(code);
      toast.success(t("welcome.joined", { name: group.name }));
      setCode("");
      onClose();
      navigate(`/p/${group.id}`);
    } catch {}
  };
  return (
    <SmallDialog open={open} onClose={onClose} title={t("welcome.joinTitle")} text={t("welcome.joinText")}>
      <form onSubmit={submit} className="space-y-3">
        <Input
          autoFocus={!isTouch}
          value={code}
          onChange={(e) => setCode(formatCode(e.target.value))}
          placeholder="K7M2-QXPA"
          aria-label={t("welcome.codeLabel")}
          className="text-center font-mono text-lg tracking-[0.25em]"
          autoComplete="off"
          spellCheck={false}
        />
        {join.isError && <p className="text-sm text-red-700">{getApiErrorMessage(join.error)}</p>}
        <Button className="w-full" disabled={join.isPending || code.length < 9}>
          {join.isPending ? t("auth.pleaseWait") : t("welcome.joinButton")}
        </Button>
      </form>
    </SmallDialog>
  );
}
