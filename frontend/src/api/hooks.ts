import { createContext, useContext } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import axios from "axios";
import { apiClient } from "./client";
import { clearReminders } from "../reminders";
import { getMe, login, logout, register, type Credentials, type Registration } from "./auth";
import {
  assignTaskUsers,
  createTask,
  deleteTask,
  getTask,
  getTasks,
  recreateTask,
  type CreateTaskRequest,
  type RecreateTaskRequest,
  type TaskFilters,
  updateTask,
  updateTaskStatus,
  type UpdateTaskRequest,
} from "./tasks";
import {
  assignSubtaskUsers,
  createSubtask,
  deleteSubtask,
  updateSubtaskStatus,
  updateSubtaskTitle,
} from "./subtasks";
import { finishTour, getMyTasks, restartTour, getUserStats, removeAvatar, updatePassword, updateUsername, uploadAvatar } from "./users";
import {
  createGroup,
  createInvite,
  deleteGroup,
  getAdminUsers,
  getGroups,
  getInvites,
  getMembers,
  joinGroup,
  removeMember,
  renameGroup,
  revokeInvite,
  setUserStatus,
  removeGroupAvatar,
  uploadGroupAvatar,
} from "./groups";
import type { AccountStatus, Me, TaskStatus, User } from "../types";
import i18n from "../i18n";

// Lets project-scoped hooks work outside a project route (my tasks, calendar).
const GroupContext = createContext<string | null>(null);
export const GroupProvider = GroupContext.Provider;

/** Current project: from a GroupProvider, else from the URL (/p/:groupId/...). */
export function useGroupId() {
  const fromContext = useContext(GroupContext);
  const fromRoute = useParams<{ groupId: string }>().groupId;
  return (fromContext ?? fromRoute)!;
}

const LAST_GROUP_KEY = "last_group";
export const rememberGroup = (id: string) => localStorage.setItem(LAST_GROUP_KEY, id);
export const lastGroup = () => localStorage.getItem(LAST_GROUP_KEY);

export const isUnauthorized = (error: unknown) =>
  axios.isAxiosError(error) && error.response?.status === 401;

export const meKey = ["auth", "me"] as const;
const groupsKey = ["groups"] as const;
const tasksKey = (g: string) => ["groups", g, "tasks"] as const;
const myTasksKey = ["me", "tasks"] as const;
// A task change shows up in the project list and in the cross-project views.
const invalidateTasks = (queryClient: QueryClient, g: string) =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: tasksKey(g) }),
    queryClient.invalidateQueries({ queryKey: myTasksKey }),
  ]);
const taskKey = (g: string, id: string) => ["groups", g, "tasks", "detail", id] as const;
const membersKey = (g: string) => ["groups", g, "members"] as const;
const invitesKey = (g: string) => ["groups", g, "invites"] as const;

export const useMeQuery = () =>
  useQuery({
    queryKey: meKey,
    queryFn: getMe,
    // 401 means signed out; anything else (server waking up, network) is worth retrying.
    retry: (count, error) => !isUnauthorized(error) && count < 5,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 10_000),
    staleTime: 60_000,
    // A pending account checks back on its own, so approval shows up without a reload.
    refetchInterval: (query) => (query.state.data?.status === "Pending" ? 15_000 : false),
  });

/** Finished/skipped (done=true) or "show again" (done=false); the flag lives on the server so it follows the account. */
export function useFinishTourMutation(done = true) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => (done ? finishTour() : restartTour()),
    onSuccess: () =>
      queryClient.setQueryData<Me>(meKey, (me) => me && { ...me, onboardingDoneAt: done ? new Date().toISOString() : null }),
  });
}

export const useLoginMutation = () =>
  useMutation({ mutationFn: (body: Credentials) => login(body) });
export const useRegisterMutation = () =>
  useMutation({ mutationFn: (body: Registration) => register(body) });
export function useLogoutMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: logout,
    onSettled: () => {
      queryClient.clear();
      void clearReminders().catch(() => undefined);
    },
  });
}

// ---------- groups ----------
export const useGroupsQuery = (enabled = true) =>
  useQuery({ queryKey: groupsKey, queryFn: getGroups, enabled });

export function useCreateGroupMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => createGroup(name),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: groupsKey }),
  });
}
export function useJoinGroupMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => joinGroup(code),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: groupsKey }),
  });
}
export function useRenameGroupMutation() {
  const queryClient = useQueryClient();
  const g = useGroupId();
  return useMutation({
    mutationFn: (name: string) => renameGroup(g, name),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: groupsKey }),
  });
}
export function useUploadGroupAvatarMutation() {
  const queryClient = useQueryClient();
  const g = useGroupId();
  return useMutation({
    mutationFn: (image: Blob) => uploadGroupAvatar(g, image),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: groupsKey }),
  });
}
export function useRemoveGroupAvatarMutation() {
  const queryClient = useQueryClient();
  const g = useGroupId();
  return useMutation({
    mutationFn: () => removeGroupAvatar(g),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: groupsKey }),
  });
}
export function useDeleteGroupMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (groupId: string) => deleteGroup(groupId),
    onSuccess: (_, groupId) => {
      queryClient.removeQueries({ queryKey: ["groups", groupId] });
      // Not awaited: the caller leaves the project page first, or ProjectLayout sees it gone and toasts "not found".
      void queryClient.invalidateQueries({ queryKey: groupsKey });
    },
  });
}
export const useMembersQuery = () => {
  const g = useGroupId();
  return useQuery({ queryKey: membersKey(g), queryFn: () => getMembers(g), enabled: !!g });
};
/** Group members as plain users: what assignee pickers need. */
export const useUsersQuery = () => {
  const g = useGroupId();
  return useQuery({
    queryKey: membersKey(g),
    queryFn: () => getMembers(g),
    select: (members): User[] =>
      members.map((m) => ({ id: m.userId, username: m.username, avatarVersion: m.avatarVersion })),
  });
};
export function useRemoveMemberMutation() {
  const queryClient = useQueryClient();
  const g = useGroupId();
  return useMutation({
    mutationFn: (userId: string) => removeMember(g, userId),
    // Not awaited: after leaving, the caller navigates away before the groups refetch drops the project (same as delete).
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: membersKey(g) });
      void queryClient.invalidateQueries({ queryKey: groupsKey });
      void queryClient.invalidateQueries({ queryKey: tasksKey(g) });
    },
  });
}
export const useInvitesQuery = (enabled: boolean) => {
  const g = useGroupId();
  return useQuery({ queryKey: invitesKey(g), queryFn: () => getInvites(g), enabled });
};
export function useCreateInviteMutation() {
  const queryClient = useQueryClient();
  const g = useGroupId();
  return useMutation({
    mutationFn: (body: { expiresInDays?: number; maxUses?: number }) => createInvite(g, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: invitesKey(g) }),
  });
}
export function useRevokeInviteMutation() {
  const queryClient = useQueryClient();
  const g = useGroupId();
  return useMutation({
    mutationFn: (inviteId: string) => revokeInvite(g, inviteId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: invitesKey(g) }),
  });
}
export const useUserStatsQuery = (userId: string) => {
  const g = useGroupId();
  return useQuery({
    queryKey: ["groups", g, "members", userId, "stats"],
    queryFn: () => getUserStats(g, userId),
    staleTime: 60_000,
  });
};

// ---------- account ----------
export function useUploadAvatarMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (image: Blob) => uploadAvatar(image),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["groups"] }).then(() =>
      queryClient.invalidateQueries({ queryKey: meKey })),
  });
}
export function useRemoveAvatarMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: removeAvatar,
    onSuccess: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: meKey }),
      queryClient.invalidateQueries({ queryKey: ["groups"] }),
    ]),
  });
}
export function useUpdateUsernameMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, username }: { id: string; username: string }) => updateUsername(id, username),
    onSuccess: () => queryClient.invalidateQueries(),
  });
}
export const useUpdatePasswordMutation = () =>
  useMutation({
    mutationFn: ({ id, current, next }: { id: string; current: string; next: string }) =>
      updatePassword(id, current, next),
  });
/** The private task list; created by the server on first request, never changes. */
export const usePersonalQuery = () =>
  useQuery({
    queryKey: ["me", "personal"],
    queryFn: async () => (await apiClient.get<{ groupId: string }>("/me/personal")).data,
    staleTime: Infinity,
  });
export const useMyTasksQuery = (assignedOnly: boolean, enabled = true) =>
  useQuery({ queryKey: [...myTasksKey, assignedOnly], queryFn: () => getMyTasks(assignedOnly), enabled });

// ---------- admin ----------
// Only site admins may call it; for everyone else it is a 403 on every refetch.
export const useAdminUsersQuery = (status?: AccountStatus, enabled = true) =>
  useQuery({ queryKey: ["admin", "users", status ?? "all"], queryFn: () => getAdminUsers(status), enabled });
export function useSetUserStatusMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: "approve" | "reject" | "ban" }) =>
      setUserStatus(id, action),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "users"] }),
  });
}

// ---------- tasks ----------
export const useTasksQuery = (filters?: TaskFilters) => {
  const g = useGroupId();
  return useQuery({
    queryKey: [...tasksKey(g), filters ?? {}],
    queryFn: () => getTasks(g, filters),
  });
};
export const useTaskQuery = (id: string | null) => {
  const g = useGroupId();
  return useQuery({
    queryKey: taskKey(g, id ?? ""),
    queryFn: () => getTask(g, id!),
    enabled: Boolean(id),
  });
};
export function useCreateTaskMutation() {
  const queryClient = useQueryClient();
  const g = useGroupId();
  return useMutation({
    mutationFn: async ({
      task,
      assigneeIds,
    }: {
      task: CreateTaskRequest;
      assigneeIds: string[];
    }) => {
      const currentUser = queryClient.getQueryData<Me>(meKey);
      const beforeIds = new Set(
        (currentUser ? await getTasks(g, { createdBy: currentUser.id }) : []).map(
          (item) => item.id,
        ),
      );
      let created = await createTask(g, task);
      if (!created?.id && currentUser) {
        const createdByUser = await getTasks(g, { createdBy: currentUser.id });
        created = createdByUser
          .filter((item) => !beforeIds.has(item.id))
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
      }
      if (assigneeIds.length && !created?.id)
        throw new Error(i18n.t("task.taskCreateMissingId"));
      if (assigneeIds.length && created)
        await assignTaskUsers(g, created.id, assigneeIds);
      return created;
    },
    onSuccess: () => invalidateTasks(queryClient, g),
  });
}
export function useTaskStatusMutation() {
  const queryClient = useQueryClient();
  const g = useGroupId();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: TaskStatus }) =>
      updateTaskStatus(g, id, status),
    onSuccess: () => invalidateTasks(queryClient, g),
  });
}
export function useRecreateTaskMutation() {
  const queryClient = useQueryClient();
  const g = useGroupId();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: RecreateTaskRequest }) =>
      recreateTask(g, id, body),
    onSuccess: () => invalidateTasks(queryClient, g),
  });
}
// Detail keys sit under the list key, so invalidating the list refreshes both.
function useRefreshTasks() {
  const queryClient = useQueryClient();
  const g = useGroupId();
  return () => invalidateTasks(queryClient, g);
}
export function useUpdateTaskMutation() {
  const g = useGroupId();
  const refresh = useRefreshTasks();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateTaskRequest }) => updateTask(g, id, body),
    onSuccess: refresh,
  });
}
export function useDeleteTaskMutation() {
  const queryClient = useQueryClient();
  const g = useGroupId();
  return useMutation({
    mutationFn: (id: string) => deleteTask(g, id),
    onSuccess: (_, id) => {
      // Skip the deleted task's own detail: refetching it 404s with retries, which used to keep the dialog stuck open.
      void queryClient.invalidateQueries({ queryKey: tasksKey(g), predicate: (q) => q.queryKey[4] !== id });
      // Not awaited, so the caller closes the dialog at once.
      void queryClient.invalidateQueries({ queryKey: myTasksKey });
    },
  });
}
export function useAssignTaskUsersMutation() {
  const g = useGroupId();
  const refresh = useRefreshTasks();
  return useMutation({
    mutationFn: ({ id, userIds }: { id: string; userIds: string[] }) => assignTaskUsers(g, id, userIds),
    onSuccess: refresh,
  });
}
export function useCreateSubtaskMutation() {
  const g = useGroupId();
  const refresh = useRefreshTasks();
  return useMutation({
    mutationFn: ({ taskId, title }: { taskId: string; title: string }) => createSubtask(g, taskId, title),
    onSuccess: refresh,
  });
}
export function useSubtaskStatusMutation() {
  const g = useGroupId();
  const refresh = useRefreshTasks();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; taskId: string; status: TaskStatus }) =>
      updateSubtaskStatus(g, id, status),
    onSuccess: refresh,
  });
}
export function useUpdateSubtaskMutation() {
  const g = useGroupId();
  const refresh = useRefreshTasks();
  return useMutation({
    mutationFn: ({ id, title }: { id: string; taskId: string; title: string }) =>
      updateSubtaskTitle(g, id, title),
    onSuccess: refresh,
  });
}
export function useDeleteSubtaskMutation() {
  const g = useGroupId();
  const refresh = useRefreshTasks();
  return useMutation({
    mutationFn: ({ id }: { id: string; taskId: string }) => deleteSubtask(g, id),
    onSuccess: refresh,
  });
}
export function useAssignSubtaskUsersMutation() {
  const g = useGroupId();
  const refresh = useRefreshTasks();
  return useMutation({
    mutationFn: ({ id, userIds }: { id: string; taskId: string; userIds: string[] }) =>
      assignSubtaskUsers(g, id, userIds),
    onSuccess: refresh,
  });
}
