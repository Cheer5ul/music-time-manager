import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { WifiOff } from "lucide-react";
import { Navigate, Outlet, Route, Routes, useParams } from "react-router-dom";
import { UpdateBanner } from "./app-update";
import { BootLoader } from "./boot-loader";
import { ThemeInitializer, ThemeToaster } from "./components";
import { AppShell } from "./shell";
import { LoginPage, RegisterPage } from "./pages";
import { ForgotPasswordPage } from "./email";
import { DataRequestPage, LegalPage } from "./legal";
import { LearningPage } from "./learning-page";
import { AdminPage, BlockedScreen, OfflineScreen, PendingScreen, WelcomePage } from "./group-pages";
import { ProjectLayout, ProjectMembersPage, ProjectSettingsPage, ProjectTasksPage } from "./project-pages";
import { CalendarPage, MyTasksPage } from "./home-pages";
import { MyReleasesPage, ReleasePage, ReleasesPage } from "./release-pages";
import { AccountPage } from "./account-page";
import { FeedPage } from "./feed-page";
import { BeatsPage } from "./beats-page";
import { NotificationsPage } from "./handoffs";
import { useLiveEvents } from "./live-events";
import { useTaskReminders } from "./reminders";
import { isUnauthorized, useGroupsQuery, useMeQuery } from "./api/hooks";

const BOOT_TIME = Date.now();

/** The server stayed out of reach, so the screen shows data saved on the device. */
function OfflineBanner() {
  const { t } = useTranslation();
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 flex justify-center px-4">
      <div className="flex items-center gap-2 rounded-full border border-stone-200 bg-white/95 px-3.5 py-1.5 text-xs font-medium text-stone-600 shadow-sm backdrop-blur dark:border-neutral-800 dark:bg-neutral-900/95 dark:text-neutral-300">
        <WifiOff size={13} />
        {t("cache.offline")}
      </div>
    </div>
  );
}

/** Signed in and approved, otherwise the matching screen. */
function SessionGate() {
  const session = useMeQuery();
  useLiveEvents(session.data?.status === "Approved" ? session.data.id : undefined);
  useTaskReminders(
    session.data?.status === "Approved" && !isUnauthorized(session.error),
    isUnauthorized(session.error) || (!!session.data && session.data.status !== "Approved"),
  );
  // A 401 is a real logout even with data saved on the device; the refresh token has already been tried.
  const signedOut = isUnauthorized(session.error);
  const queryClient = useQueryClient();
  // The saved copy belongs to the ended session: drop it, it must not show up offline or for the next account.
  useEffect(() => {
    if (signedOut) queryClient.clear();
  }, [signedOut, queryClient]);
  if (signedOut) return <Navigate to="/login" replace />;
  const fresh = session.dataUpdatedAt >= BOOT_TIME;
  // The saved copy would look alive but every click waits on the sleeping server: hold the loader until it answers.
  if (session.data && !fresh && session.isFetching) return <BootLoader />;
  // Keep showing the app while a background refetch fails; a server restart is not a logout.
  if (session.data) {
    if (session.data.status === "Pending") return <PendingScreen />;
    if (session.data.status !== "Approved") return <BlockedScreen />;
    return (
      <>
        {!fresh && session.isError && <OfflineBanner />}
        <Outlet />
      </>
    );
  }
  if (session.isPending) return <BootLoader />;
  return <OfflineScreen onRetry={() => session.refetch()} />;
}

function PublicRoute({ children }: { children: React.ReactNode }) {
  const session = useMeQuery();
  // The session saved on the device is no proof: trusting it bounced a dead session between /login and /tasks in a reload loop.
  const confirmed = !!session.data && session.dataUpdatedAt >= BOOT_TIME && !isUnauthorized(session.error);
  if (session.isPending || (session.isFetching && !confirmed)) return <BootLoader />;
  return confirmed ? <Navigate to="/" replace /> : <>{children}</>;
}

/** Home is "my tasks"; without any project, onboarding comes first. */
function HomeRedirect() {
  const groups = useGroupsQuery();
  if (groups.isPending) return <BootLoader />;
  // New users see onboarding once; after "skip" they start with personal tasks.
  const skipped = localStorage.getItem("welcome_skipped") === "1";
  return <Navigate to={groups.data?.length || skipped ? "/tasks" : "/welcome"} replace />;
}

/** Old /g/:id/... links keep working. */
function LegacyGroupRedirect() {
  const { groupId } = useParams();
  return <Navigate to={`/p/${groupId}`} replace />;
}

export function App() {
  return (
    <>
      <ThemeInitializer />
      <ThemeToaster />
      <UpdateBanner />
      <Routes>
        <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
        <Route path="/register" element={<PublicRoute><RegisterPage /></PublicRoute>} />
        <Route path="/forgot-password" element={<PublicRoute><ForgotPasswordPage /></PublicRoute>} />
        <Route path="/privacy" element={<LegalPage page="privacy" />} />
        <Route path="/consent" element={<LegalPage page="consent" />} />
        <Route path="/data-request" element={<DataRequestPage />} />
        <Route element={<SessionGate />}>
          <Route index element={<HomeRedirect />} />
          <Route path="/welcome" element={<WelcomePage />} />
          <Route path="/g/:groupId/*" element={<LegacyGroupRedirect />} />
          <Route element={<AppShell />}>
            <Route path="/tasks" element={<MyTasksPage />} />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/releases" element={<MyReleasesPage />} />
            <Route path="/releases/:groupId/:releaseId" element={<ReleasePage />} />
            <Route path="/feed" element={<FeedPage />} />
            <Route path="/learning" element={<LearningPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/settings" element={<AccountPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/p/:groupId" element={<ProjectLayout />}>
              <Route index element={<ProjectTasksPage />} />
              <Route path="releases" element={<ReleasesPage />} />
              <Route path="releases/:releaseId" element={<ReleasePage />} />
              <Route path="beats" element={<BeatsPage />} />
              <Route path="members" element={<ProjectMembersPage />} />
              <Route path="settings" element={<ProjectSettingsPage />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
