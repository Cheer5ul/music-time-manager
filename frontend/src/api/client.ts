import axios from "axios";
import type { ProblemDetails } from "../types";
import errorMessagesRu from "../i18n/errors.ru.json";
import errorMessagesEn from "../i18n/errors.en.json";
import { toast } from "sonner";
import i18n from "../i18n";

export const apiBaseUrl =
  import.meta.env.VITE_API_URL?.replace(/\/$/, "") || "https://localhost:7075";

export const apiClient = axios.create({
  baseURL: apiBaseUrl,
  withCredentials: true,
  // The API rejects state-changing requests without it (CSRF guard).
  headers: { "X-Requested-With": "XMLHttpRequest" },
});

let refreshing: Promise<boolean> | null = null;

/** Trades the refresh cookie for a new session. Parallel callers share one request: each refresh token works once. */
export function refreshSession() {
  refreshing ??= apiClient
    .post("/auth/refresh")
    .then(() => true, () => false)
    .finally(() => (refreshing = null));
  return refreshing;
}

// These answer 401 for a reason a refresh cannot fix.
const noRefresh = ["/auth/login", "/auth/register", "/auth/refresh", "/auth/logout"];
const retried = new WeakSet<object>();

// The free-tier server sleeps: a save hanging for 20 seconds looks broken without a word.
// Reads are left out, the cache banner covers them. shortcut: drop it once the server stops sleeping.
const SLOW_SAVE_MS = 4000;
const pendingSaves = new Map<object, { timer: ReturnType<typeof setTimeout>; shown: boolean }>();

function endSave(config: object | undefined) {
  const save = config && pendingSaves.get(config);
  if (!save) return;
  clearTimeout(save.timer);
  pendingSaves.delete(config);
  if (save.shown && ![...pendingSaves.values()].some((s) => s.shown)) toast.dismiss("server-waking");
}

// Sign-in and sign-up show the full-screen loader instead.
const ownWaitScreen = ["/auth/login", "/auth/register"];

apiClient.interceptors.request.use((config) => {
  if ((config.method ?? "get").toLowerCase() !== "get" && !ownWaitScreen.includes(String(config.url))) {
    const save = {
      shown: false,
      timer: setTimeout(() => {
        save.shown = true;
        toast.loading(i18n.t("errors.serverWaking"), { id: "server-waking" });
      }, SLOW_SAVE_MS),
    };
    pendingSaves.set(config, save);
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => {
    endSave(response.config);
    return response;
  },
  async (error) => {
    endSave(error.config);
    const url = String(error.config?.url ?? "");
    // The access token lives for hours, the refresh token for weeks: renew quietly and repeat the request once.
    if (
      error.response?.status === 401 &&
      error.config &&
      !retried.has(error.config) &&
      !noRefresh.includes(url)
    ) {
      retried.add(error.config);
      if (await refreshSession()) return apiClient(error.config);
    }
    // The sign-up form shows its own 429 (too many accounts from one network): a "wait N seconds" toast would be wrong.
    if (error.response?.status === 429 && url !== "/auth/register") {
      const retryAfter = Number(error.response.headers?.["retry-after"]);
      toast.error(
        Number.isFinite(retryAfter) && retryAfter > 0
          ? i18n.t("errors.rateLimitRetry", { count: retryAfter })
          : i18n.t("errors.rateLimit"),
        { id: "rate-limit" },
      );
    }
    if (
      error.response?.status === 401 &&
      !url.startsWith("/auth/") &&
      window.location.pathname !== "/login"
    )
      window.location.assign("/login");
    return Promise.reject(error);
  },
);

export const getApiErrorCode = (error: unknown) =>
  axios.isAxiosError<ProblemDetails>(error) ? error.response?.data?.errors?.[0]?.code : undefined;

export function getApiErrorMessage(error: unknown) {
  if (axios.isAxiosError<ProblemDetails>(error)) {
    const data = error.response?.data;
    const code = data?.errors?.[0]?.code ?? data?.type;
    const messages = i18n.language.startsWith("ru")
      ? errorMessagesRu
      : errorMessagesEn;
    if (code && code in messages)
      return messages[code as keyof typeof messages];
    if (code && code in errorMessagesEn)
      return errorMessagesEn[code as keyof typeof errorMessagesEn];
    const serverMessage =
      data?.detail || data?.errors?.[0]?.description || data?.title;
    if (serverMessage) return serverMessage;
    return error.response ? i18n.t("errors.request") : i18n.t("errors.network");
  }
  if (error instanceof Error) return error.message;
  return i18n.t("errors.request");
}
