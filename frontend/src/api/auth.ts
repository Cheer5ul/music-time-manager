import { apiClient } from "./client";
import type { Me } from "../types";

export interface Credentials {
  username: string;
  password: string;
}
export interface Registration extends Credentials {
  email: string;
  emailCode: string;
}
export const register = (body: Registration) =>
  apiClient.post<void>("/auth/register", body);
export const login = (body: Credentials) =>
  apiClient.post<void>("/auth/login", body);
export const sendEmailCode = (email: string) =>
  apiClient.post<void>("/auth/email/code", { email });
export const forgotPassword = (email: string) =>
  apiClient.post<void>("/auth/password/forgot", { email });
export const resetPassword = (email: string, code: string, newPassword: string) =>
  apiClient.post<void>("/auth/password/reset", { email, code, newPassword });
export const logout = () => apiClient.post<void>("/auth/logout");
export const getMe = async () => (await apiClient.get<Me>("/auth/me")).data;
