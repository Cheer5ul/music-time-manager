import { apiClient } from "./client";
import type { Me } from "../types";

export interface Credentials {
  username: string;
  password: string;
}
/** Empty version: the user has not agreed, the server says if it is needed. */
export interface Login extends Credentials {
  consentVersion: string;
}
export interface Registration extends Credentials {
  email: string;
  emailCode: string;
  consentVersion: string;
}
export const register = (body: Registration) =>
  apiClient.post<void>("/auth/register", body);
export const login = (body: Login) =>
  apiClient.post<void>("/auth/login", body);
export const sendEmailCode = (email: string) =>
  apiClient.post<void>("/auth/email/code", { email });
export const forgotPassword = (email: string) =>
  apiClient.post<void>("/auth/password/forgot", { email });
export const resetPassword = (email: string, code: string, newPassword: string) =>
  apiClient.post<void>("/auth/password/reset", { email, code, newPassword });
export const logout = () => apiClient.post<void>("/auth/logout");
export const getMe = async () => (await apiClient.get<Me>("/auth/me")).data;
