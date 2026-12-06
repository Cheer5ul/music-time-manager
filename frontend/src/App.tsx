import { Navigate, Outlet, Route, Routes, useParams } from "react-router-dom";
import { BootLoader } from "./boot-loader";
import { ThemeInitializer, ThemeToaster } from "./components";
import { AppShell } from "./shell";
import { LoginPage, RegisterPage } from "./pages";
import { AdminPage, BlockedScreen, OfflineScreen, PendingScreen, WelcomePage } from "./group-pages";
import { ProjectLayout, ProjectMembersPage, ProjectSettingsPage, ProjectTasksPage } from "./project-pages";
import { CalendarPage, MyTasksPage } from "./home-pages";
import { MyReleasesPage, ReleasePage, ReleasesPage } from "./release-pages";
import { AccountPage } from "./account-page";
import { FeedPage } from "./feed-page";
import { useLiveEvents } from "./live-events";
import { useTaskReminders } from "./reminders";
import { isUnauthorized, useGroupsQuery, useMeQuery } from "./api/hooks";

/** Signed in and approved, otherwise the matching screen. */
function SessionGate() {
  const session = useMeQuery();
  useLiveEvents(session.data?.status === "Approved" ? session.data.id : undefined);
  useTaskReminders(
    session.data?.status === "Approved",
    isUnauthorized(session.error) || (!!session.data && session.data.status !== "Approved"),
  );
  // Keep showing the app while a background refetch fails; a server restart is not a logout.
  if (session.data) {
    if (session.data.status === "Pending") return <PendingScreen />;
    if (session.data.status !== "Approved") return <BlockedScreen />;
    return <Outlet />;
  }
  if (session.isPending) return <BootLoader />;
  if (isUnauthorized(session.error)) return <Navigate to="/login" replace />;
  return <OfflineScreen onRetry={() => session.refetch()} />;
}

function PublicRoute({ children }: { children: React.ReactNode }) {
  const session = useMeQuery();
  if (session.isPending) return <BootLoader />;
  return session.data ? <Navigate to="/" replace /> : <>{children}</>;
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
      <Routes>
        <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
        <Route path="/register" element={<PublicRoute><RegisterPage /></PublicRoute>} />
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
            <Route path="/settings" element={<AccountPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/p/:groupId" element={<ProjectLayout />}>
              <Route index element={<ProjectTasksPage />} />
              <Route path="releases" element={<ReleasesPage />} />
              <Route path="releases/:releaseId" element={<ReleasePage />} />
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
