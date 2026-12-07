import { apiClient } from "./client";
import type { Task, TaskStatus } from "../types";

export interface TaskFilters {
  status?: TaskStatus;
  isOverdue?: boolean;
  assigneeId?: string;
  createdBy?: string;
  dueBefore?: string;
  dueAfter?: string;
  hasAssignees?: boolean;
}
export interface CreateTaskRequest {
  title: string;
  description?: string;
  dueDate: string;
  durationMinutes?: number;
  reminderMinutes?: number[];
}
export interface UpdateTaskRequest {
  title?: string;
  description?: string;
  dueDate?: string;
  /** 0 removes the duration. */
  durationMinutes?: number;
  reminderMinutes?: number[];
}
export interface RecreateTaskRequest {
  dueDate: string;
  title?: string;
  description?: string;
  assigneeIds?: string[];
  /** false: the old task's subtasks are deleted instead of moving over. Default true. */
  keepSubtasks?: boolean;
}
export const getTasks = async (g: string, params?: TaskFilters) =>
  (await apiClient.get<Task[]>(`/groups/${g}/tasks`, { params })).data;
export const getTask = async (g: string, id: string) =>
  (await apiClient.get<Task>(`/groups/${g}/tasks/${id}`)).data;
// The server's runtime returns the newly-created task; this permits the documented follow-up assignment request.
export const createTask = async (g: string, body: CreateTaskRequest) =>
  (await apiClient.post<Task | undefined>(`/groups/${g}/tasks`, body)).data;
export const updateTask = (g: string, id: string, body: UpdateTaskRequest) =>
  apiClient.patch<void>(`/groups/${g}/tasks/${id}`, body);
export const deleteTask = (g: string, id: string) =>
  apiClient.delete<void>(`/groups/${g}/tasks/${id}`);
export const updateTaskStatus = (g: string, id: string, status: TaskStatus) =>
  apiClient.patch<void>(`/groups/${g}/tasks/${id}/status`, undefined, {
    params: { status },
  });
export const assignTaskUsers = (g: string, id: string, userIds: string[]) =>
  apiClient.put<void>(`/groups/${g}/tasks/${id}/assignees`, { userIds });
export const recreateTask = (g: string, id: string, body: RecreateTaskRequest) => {
  const params = new URLSearchParams();
  params.set("DueDate", body.dueDate);
  if (body.title !== undefined) params.set("Title", body.title);
  if (body.description !== undefined)
    params.set("Description", body.description);
  body.assigneeIds?.forEach((id) => params.append("AssigneeIds", id));
  if (body.keepSubtasks === false) params.set("KeepSubtasks", "false");
  return apiClient.post<void>(`/groups/${g}/tasks/${id}/recreate`, undefined, { params });
};
