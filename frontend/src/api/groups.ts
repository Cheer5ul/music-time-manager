import { apiBaseUrl, apiClient } from "./client";
import type { AdminUser, AccountStatus, Group, GroupMember, Invite } from "../types";

export const getGroups = async () => (await apiClient.get<Group[]>("/groups")).data;
export const createGroup = async (name: string) =>
  (await apiClient.post<Group>("/groups", { name })).data;
export const deleteGroup = (g: string) => apiClient.delete<void>(`/groups/${g}`);
export const renameGroup = (g: string, name: string) =>
  apiClient.patch<void>(`/groups/${g}`, { name });
export const uploadGroupAvatar = async (g: string, image: Blob) => {
  const form = new FormData();
  form.append("file", image, "avatar.webp");
  return (await apiClient.put<{ avatarVersion: number }>(`/groups/${g}/avatar`, form)).data;
};
export const removeGroupAvatar = (g: string) => apiClient.delete<void>(`/groups/${g}/avatar`);
export const groupAvatarUrl = (g: string, version: number) => `${apiBaseUrl}/groups/${g}/avatar?v=${version}`;
export const joinGroup = async (code: string) =>
  (await apiClient.post<Group>("/groups/join", { code })).data;
export const getMembers = async (g: string) =>
  (await apiClient.get<GroupMember[]>(`/groups/${g}/members`)).data;
export const removeMember = (g: string, userId: string) =>
  apiClient.delete<void>(`/groups/${g}/members/${userId}`);
export const getInvites = async (g: string) =>
  (await apiClient.get<Invite[]>(`/groups/${g}/invites`)).data;
export const createInvite = async (g: string, body: { expiresInDays?: number; maxUses?: number } = {}) =>
  (await apiClient.post<Invite>(`/groups/${g}/invites`, body)).data;
export const revokeInvite = (g: string, inviteId: string) =>
  apiClient.delete<void>(`/groups/${g}/invites/${inviteId}`);

export const getAdminUsers = async (status?: AccountStatus) =>
  (await apiClient.get<AdminUser[]>("/admin/users", { params: { status } })).data;
export const setUserStatus = (id: string, action: "approve" | "reject" | "ban") =>
  apiClient.post<void>(`/admin/users/${id}/${action}`);
