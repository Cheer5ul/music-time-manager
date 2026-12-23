import { apiBaseUrl, apiClient } from "./client";
import type { Task, User, UserStats } from "../types";

export const getUser = async (id: string) =>
  (await apiClient.get<User>(`/users/${id}`)).data;
export const getUserStats = async (g: string, id: string) =>
  (await apiClient.get<UserStats>(`/groups/${g}/members/${id}/stats`)).data;
export const getMyTasks = async (assignedOnly: boolean) =>
  (await apiClient.get<Task[]>("/me/tasks", { params: { assignedOnly } })).data;
export const uploadAvatar = async (image: Blob) => {
  const form = new FormData();
  form.append("file", image, "avatar.webp");
  return (await apiClient.put<{ avatarVersion: number }>("/users/me/avatar", form)).data;
};
export const finishTour = () => apiClient.put<void>("/users/me/onboarding");
export const restartTour = () => apiClient.delete<void>("/users/me/onboarding");
export const sendDataRequest = (text: string) => apiClient.post<void>("/users/me/data-request", { text });
export const removeAvatar = () => apiClient.delete<void>("/users/me/avatar");
export const avatarUrl = (userId: string, version: number) =>
  `${apiBaseUrl}/users/${userId}/avatar?v=${version}`;
export const updateUsername = (id: string, newUsername: string) =>
  apiClient.patch<void>(`/users/${id}/username`, { newUsername });
export const setEmail = (email: string, code: string, currentPassword?: string) =>
  apiClient.put<void>("/users/me/email", { email, code, currentPassword });
export const updatePassword = (
  id: string,
  currentPassword: string,
  newPassword: string,
) =>
  apiClient.patch<void>(`/users/${id}/password`, {
    currentPassword,
    newPassword,
  });
