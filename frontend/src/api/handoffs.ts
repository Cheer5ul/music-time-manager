import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "./client";

/** Drop: the assignee cannot do the task, anyone in the project may take it. Offer: handed to one member. */
export interface Handoff {
  id: string;
  taskId: string;
  taskTitle: string;
  groupId: string;
  groupName: string;
  kind: "Drop" | "Offer";
  /** Accepted: an offer accepted, or a dropped task taken. Declined and Cancelled happen to offers only. */
  state: "Open" | "Accepted" | "Declined" | "Cancelled";
  fromUserId: string;
  fromName: string;
  /** Target of an offer; for a drop, who took it. */
  toUserId: string | null;
  toName: string | null;
  createdAt: string;
  resolvedAt: string | null;
  /** The viewer can accept or decline this offer, or take this dropped task. */
  canRespond: boolean;
}
/** What another member did: a new release or track in my project, a mark on my track, a message under my beat. */
export interface Activity {
  id: string;
  kind: "Release" | "Track" | "Note" | "Praise" | "BeatComment";
  groupId: string;
  groupName: string;
  releaseId: string | null;
  releaseTitle: string | null;
  /** The release, track or beat it is about. */
  title: string;
  /** The comment, for marks and beat messages. */
  text: string | null;
  startSeconds: number | null;
  endSeconds: number | null;
  actorId: string;
  actorName: string;
  createdAt: string;
}
export interface Notifications {
  items: Handoff[];
  activity: Activity[];
  unread: number;
}

export const notificationsKey = ["me", "notifications"] as const;
// Under the task's detail key, so the live "tasks" event refreshes it with the task.
const historyKey = (g: string, taskId: string) => ["groups", g, "tasks", "detail", taskId, "handoffs"] as const;

// A server older than the activity list sends none: the app may update before the backend does.
export const getNotifications = async () => {
  const data = (await apiClient.get<Notifications>("/me/notifications")).data;
  return { ...data, activity: data.activity ?? [] };
};

export const useNotificationsQuery = () => useQuery({ queryKey: notificationsKey, queryFn: getNotifications });

export const useHandoffHistoryQuery = (g: string, taskId: string, enabled = true) =>
  useQuery({
    enabled,
    queryKey: historyKey(g, taskId),
    queryFn: async () => (await apiClient.get<Handoff[]>(`/groups/${g}/tasks/${taskId}/handoffs`)).data,
  });

export const useMarkNotificationsSeen = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiClient.post<void>("/me/notifications/seen"),
    onSuccess: () => queryClient.setQueryData<Notifications>(notificationsKey, (n) => n && { ...n, unread: 0 }),
  });
};

export type HandoffAction =
  | { type: "drop"; groupId: string; taskId: string }
  | { type: "offer"; groupId: string; taskId: string; toUserId: string }
  | { type: "accept" | "decline" | "cancel" | "take"; groupId: string; handoffId: string };

/** Every handoff action changes assignees, so it refreshes tasks and notifications alike. */
export const useHandoffMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (a: HandoffAction) =>
      a.type === "drop"
        ? apiClient.post<void>(`/groups/${a.groupId}/tasks/${a.taskId}/handoffs/drop`)
        : a.type === "offer"
          ? apiClient.post<void>(`/groups/${a.groupId}/tasks/${a.taskId}/handoffs`, { toUserId: a.toUserId })
          : apiClient.post<void>(`/groups/${a.groupId}/handoffs/${a.handoffId}/${a.type}`),
    onSettled: (_data, _error, a) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["groups", a.groupId] }),
        queryClient.invalidateQueries({ queryKey: ["me", "tasks"] }),
        queryClient.invalidateQueries({ queryKey: notificationsKey }),
      ]),
  });
};
