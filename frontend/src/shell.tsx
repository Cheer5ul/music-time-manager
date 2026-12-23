import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bell,
  CalendarDays,
  Disc3,
  KeyRound,
  ListChecks,
  LogOut,
  Menu,
  Moon,
  GraduationCap,
  Newspaper,
  Plus,
  Settings,
  ShieldCheck,
  Smartphone,
  X,
} from "lucide-react";
import { Avatar, LogoMark, ProjectTile, useConfirmedLogout, useDarkMode } from "./components";
import { CreateProjectDialog, JoinProjectDialog } from "./group-pages";
import { CreateTaskModal } from "./task-modals";
import { setAppLanguage } from "./i18n";
import { useAdminUsersQuery, useGroupsQuery, useMeQuery, useMyTasksQuery, usePersonalQuery } from "./api/hooks";
import { androidApkUrl, cn, offerAndroidApp } from "./lib";
import { useNotificationsQuery } from "./api/handoffs";
import { EmailPrompt } from "./email";
import { OnboardingTour } from "./tour";

const navItem = (active: boolean) =>
  cn(
    "group flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition",
    active
      ? "bg-white font-medium text-stone-950 shadow-[0_1px_3px_rgba(28,25,23,0.08)] dark:bg-neutral-800 dark:text-neutral-50"
      : "text-stone-600 hover:bg-white/70 hover:text-stone-950 dark:text-neutral-400 dark:hover:bg-neutral-800/60 dark:hover:text-neutral-100",
  );

function Badge({ count, tone = "violet" }: { count: number; tone?: "violet" | "red" }) {
  if (!count) return null;
  return (
    <span
      className={cn(
        "ml-auto grid h-[18px] min-w-[18px] shrink-0 place-items-center rounded-full px-1 text-[10px] font-semibold leading-none tabular-nums",
        tone === "red" ? "bg-red-500 text-white" : "bg-stone-900 text-white dark:bg-neutral-200 dark:text-stone-900",
      )}
    >
      {count > 9 ? "9+" : count}
    </span>
  );
}

function AccountMenu() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const me = useMeQuery();
  const logout = useConfirmedLogout();
  const [dark, setDark] = useDarkMode();
  const [open, setOpen] = useState(false);
  if (!me.data) return null;
  const go = (to: string) => {
    setOpen(false);
    navigate(to);
  };
  return (
    <div className="relative">
      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
            <motion.div
              role="menu"
              initial={{ opacity: 0, y: 6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.98 }}
              transition={{ duration: 0.14 }}
              className="absolute bottom-full left-0 right-0 z-40 mb-2 overflow-hidden rounded-2xl border border-stone-200 bg-white p-1.5 shadow-2xl dark:border-neutral-700 dark:bg-neutral-900"
            >
              <button role="menuitem" onClick={() => go("/settings")} className="menu-item">
                <Settings size={16} /> {t("account.settings")}
              </button>
              <button role="menuitemcheckbox" aria-checked={dark} onClick={() => setDark(!dark)} className="menu-item">
                <Moon size={16} /> {t("account.darkMode")}
                <span className={cn("ml-auto h-5 w-9 rounded-full p-0.5 transition", dark ? "bg-stone-900 dark:bg-neutral-200" : "bg-stone-300")}>
                  <span className={cn("block h-4 w-4 rounded-full bg-white shadow transition", dark && "translate-x-4")} />
                </span>
              </button>
              <div className="flex items-center gap-3 px-3 py-2 text-sm text-stone-700 dark:text-neutral-300">
                <span className="w-4 text-center text-xs font-semibold">Aa</span>
                {t("account.language")}
                <span className="ml-auto flex rounded-lg bg-stone-100 p-0.5 text-xs dark:bg-neutral-800">
                  {(["ru", "en"] as const).map((lng) => (
                    <button
                      key={lng}
                      onClick={() => setAppLanguage(lng)}
                      className={cn(
                        "rounded-md px-2 py-0.5 font-semibold uppercase",
                        i18n.language === lng ? "bg-white shadow-sm dark:bg-neutral-600" : "text-stone-500",
                      )}
                    >
                      {lng}
                    </button>
                  ))}
                </span>
              </div>
              {offerAndroidApp && (
                <a role="menuitem" href={androidApkUrl} onClick={() => setOpen(false)} className="menu-item">
                  <Smartphone size={16} /> {t("app.download")}
                </a>
              )}
              <div className="my-1 border-t border-stone-100 dark:border-neutral-800" />
              <button
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  logout();
                }}
                className="menu-item text-red-600 dark:text-red-400"
              >
                <LogOut size={16} /> {t("auth.logout")}
              </button>
            </motion.div>
          </>
        )}
      </AnimatePresence>
      <div className="flex items-center gap-1">
        <button
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={open}
          className="focus-ring flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-white/70 dark:hover:bg-neutral-800/60"
        >
          <Avatar user={me.data} size="md" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{me.data.username}</span>
            <span className="block text-xs text-stone-500 dark:text-neutral-400">
              {me.data.isSiteAdmin ? t("account.admin") : t("account.profile")}
            </span>
          </span>
        </button>
        <Link
          to="/settings"
          title={t("account.settings")}
          aria-label={t("account.settings")}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-stone-500 transition hover:bg-white hover:text-stone-900 dark:hover:bg-neutral-800 dark:hover:text-white"
        >
          <Settings size={17} />
        </Link>
      </div>
    </div>
  );
}

function Sidebar() {
  const { t } = useTranslation();
  const location = useLocation();
  const me = useMeQuery();
  const groups = useGroupsQuery();
  const myTasks = useMyTasksQuery(false);
  const personalId = usePersonalQuery().data?.groupId;
  const isAdmin = Boolean(me.data?.isSiteAdmin);
  const pending = useAdminUsersQuery("Pending", isAdmin);
  const notifications = useNotificationsQuery();
  // Same rule as the "My tasks" page: personal list plus project tasks assigned to me.
  const openMine = (myTasks.data ?? []).filter(
    (task) => task.status !== "Done" && (task.groupId === personalId || task.assignees?.some((a) => a.id === me.data?.id)),
  );
  const activeMine = openMine.length;
  // Per project: open tasks assigned to me there.
  const mineByProject = new Map<string, number>();
  for (const task of openMine)
    if (task.groupId && task.groupId !== personalId) mineByProject.set(task.groupId, (mineByProject.get(task.groupId) ?? 0) + 1);
  const [dialog, setDialog] = useState<"create" | "join" | null>(null);

  return (
    <div className="flex h-full w-full flex-col bg-stone-100/80 px-3 py-4 dark:bg-neutral-900/80">
      <Link to="/tasks" className="mb-6 flex items-center gap-2.5 px-2 font-semibold tracking-tight">
        <span className="grid h-8 w-8 place-items-center rounded-xl bg-stone-900 text-white dark:bg-white dark:text-stone-900">
          <LogoMark size={19} />
        </span>
        TrackFlow
      </Link>

      <nav className="space-y-0.5">
        <NavLink to="/tasks" data-tour="myTasks" className={({ isActive }) => navItem(isActive)}>
          <ListChecks size={17} /> {t("nav.myTasks")}
          <Badge count={activeMine} />
        </NavLink>
        <NavLink to="/releases" className={({ isActive }) => navItem(isActive)}>
          <Disc3 size={17} /> {t("nav.releases")}
        </NavLink>
        <NavLink to="/calendar" data-tour="calendar" className={({ isActive }) => navItem(isActive)}>
          <CalendarDays size={17} /> {t("nav.calendar")}
        </NavLink>
        <NavLink to="/feed" className={({ isActive }) => navItem(isActive)}>
          <Newspaper size={17} /> {t("nav.feed")}
        </NavLink>
        <NavLink to="/learning" className={({ isActive }) => navItem(isActive)}>
          <GraduationCap size={17} /> {t("nav.learning")}
        </NavLink>
        <NavLink to="/notifications" className={({ isActive }) => navItem(isActive)}>
          <Bell size={17} /> {t("nav.notifications")}
          <Badge count={notifications.data?.unread ?? 0} tone="red" />
        </NavLink>
        {isAdmin && (
          <NavLink to="/admin" className={({ isActive }) => navItem(isActive)}>
            <ShieldCheck size={17} /> {t("nav.admin")}
            <Badge count={pending.data?.length ?? 0} tone="red" />
          </NavLink>
        )}
      </nav>

      <div className="mt-7 mb-1.5 flex items-center justify-between px-3">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 dark:text-neutral-500">
          {t("nav.projects")}
        </span>
        <button
          onClick={() => setDialog("create")}
          title={t("groups.create")}
          aria-label={t("groups.create")}
          className="rounded-md p-1 text-stone-400 transition hover:bg-white hover:text-stone-900 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
        >
          <Plus size={15} />
        </button>
      </div>
      <nav className="-mx-1 flex-1 space-y-0.5 overflow-y-auto px-1">
        {groups.data?.map((g) => {
          const active = location.pathname.startsWith(`/p/${g.id}`);
          return (
            <Link key={g.id} to={`/p/${g.id}`} className={navItem(active)} aria-current={active ? "page" : undefined}>
              <ProjectTile id={g.id} name={g.name} avatarVersion={g.avatarVersion} size="sm" />
              <span className="min-w-0 flex-1 truncate">{g.name}</span>
              <Badge count={mineByProject.get(g.id) ?? 0} />
            </Link>
          );
        })}
        <div data-tour="projects" className="pt-1">
          <button onClick={() => setDialog("create")} className={cn(navItem(false), "w-full text-stone-500")}>
            <span className="grid h-6 w-6 place-items-center rounded-md border border-dashed border-stone-300 dark:border-neutral-600">
              <Plus size={12} />
            </span>
            {t("groups.create")}
          </button>
          <button onClick={() => setDialog("join")} className={cn(navItem(false), "w-full text-stone-500")}>
            <span className="grid h-6 w-6 place-items-center rounded-md border border-dashed border-stone-300 dark:border-neutral-600">
              <KeyRound size={12} />
            </span>
            {t("groups.joinByCode")}
          </button>
        </div>
      </nav>
      {/* Portal: the phone menu is a transformed layer, which would trap fixed-position dialogs inside it. */}
      {createPortal(
        <>
          <CreateProjectDialog open={dialog === "create"} onClose={() => setDialog(null)} />
          <JoinProjectDialog open={dialog === "join"} onClose={() => setDialog(null)} />
        </>,
        document.body,
      )}

      <div data-tour="account" className="mt-3 border-t border-stone-200/80 pt-3 dark:border-neutral-800">
        <AccountMenu />
      </div>
    </div>
  );
}

export function AppShell() {
  const { t } = useTranslation();
  const location = useLocation();
  const [drawer, setDrawer] = useState(false);
  useEffect(() => setDrawer(false), [location.pathname]);
  const unread = useNotificationsQuery().data?.unread ?? 0;

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 dark:bg-neutral-950 dark:text-neutral-100">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 border-r border-stone-200/70 dark:border-neutral-800 md:flex">
        <Sidebar />
      </aside>

      {/* The phone menu stays mounted off-screen, so opening it is a pure slide with nothing to build or lay out. */}
      <motion.div
        initial={false}
        animate={{ opacity: drawer ? 1 : 0 }}
        transition={{ duration: 0.15 }}
        className={cn("fixed inset-0 z-40 bg-stone-950/40 md:hidden", !drawer && "pointer-events-none")}
        onClick={() => setDrawer(false)}
      />
      {/* Opens on a spring, closes fast: after a tap on a page the new page should show at once. */}
      <motion.aside
        initial={false}
        animate={{ x: drawer ? 0 : "-110%" }}
        transition={drawer ? { type: "spring", stiffness: 380, damping: 36 } : { duration: 0.15, ease: "easeIn" }}
        inert={!drawer}
        aria-hidden={!drawer}
        className="fixed inset-y-0 left-0 z-50 flex w-72 bg-stone-50 shadow-2xl will-change-transform dark:bg-neutral-950 md:hidden"
      >
        <Sidebar />
        <button
          onClick={() => setDrawer(false)}
          aria-label={t("common.close")}
          className="absolute right-3 top-4 rounded-lg p-1.5 text-stone-500 hover:bg-white dark:hover:bg-neutral-800"
        >
          <X size={18} />
        </button>
      </motion.aside>

      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-stone-200/70 bg-stone-50 px-4 py-3 dark:border-neutral-800 dark:bg-neutral-950 md:hidden">
        <button onClick={() => setDrawer(true)} aria-label={t("nav.menu")} className="rounded-lg p-1.5 hover:bg-white dark:hover:bg-neutral-800">
          <Menu size={20} />
        </button>
        {/* Same as the sidebar logo: home is "my tasks". */}
        <Link to="/tasks" className="flex items-center gap-2 rounded-lg font-semibold tracking-tight">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-stone-900 text-white dark:bg-white dark:text-stone-900">
            <LogoMark size={17} />
          </span>
          TrackFlow
        </Link>
        <Link
          to="/notifications"
          aria-label={t("nav.notifications")}
          className="relative ml-auto grid h-9 w-9 place-items-center rounded-xl text-stone-600 hover:bg-white dark:text-neutral-300 dark:hover:bg-neutral-800"
        >
          <Bell size={19} />
          {unread > 0 && (
            <span className="absolute right-0.5 top-0.5 min-w-4 rounded-full bg-red-500 px-1 text-center text-[10px] font-semibold leading-4 text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Link>
        <button
          data-tour="newTask"
          onClick={() => window.dispatchEvent(new CustomEvent("open-new-task"))}
          aria-label={t("task.new")}
          className="grid h-9 w-9 place-items-center rounded-xl bg-stone-900 text-white dark:bg-white dark:text-stone-900"
        >
          <Plus size={18} />
        </button>
      </header>

      <main className="md:pl-64">
        <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 md:px-10 md:py-10">
          <Outlet />
        </div>
      </main>
      <CreateTaskModal />
      <OnboardingTour />
      <EmailPrompt />
    </div>
  );
}
