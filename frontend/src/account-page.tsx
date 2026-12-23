import { type FormEvent, type ReactNode, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { toast } from "sonner";
import axios from "axios";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlarmClock, Bell, BellOff, Camera, Check, KeyRound, Mail, Moon, Palette, Send, Sun, Trash2, UserRound } from "lucide-react";
import { Avatar, Button, Card, Input, PasswordInput, useDarkMode } from "./components";
import { PrivacyNote } from "./legal";
import { EmailForm } from "./email";
import { apiClient, getApiErrorMessage } from "./api/client";
import {
  useMeQuery,
  useRemoveAvatarMutation,
  useUpdatePasswordMutation,
  useUpdateUsernameMutation,
  useUploadAvatarMutation,
  useFinishTourMutation,
} from "./api/hooks";
import { setAppLanguage } from "./i18n";
import { cn, pageMotion, toAvatarBlob } from "./lib";
import { LocalNotifications } from "@capacitor/local-notifications";
import {
  REMINDER_CHOICES,
  exactAlarmsAllowed,
  isNativeApp,
  leadTimeLabel,
  openExactAlarmSettings,
  setReminderMinutes,
  useReminderMinutes,
} from "./reminders";

function Section({ icon, title, text, children }: { icon: ReactNode; title: string; text?: string; children: ReactNode }) {
  return (
    <Card className="p-6">
      <div className="mb-5 flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-stone-100 text-stone-600 dark:bg-neutral-800 dark:text-neutral-300">{icon}</span>
        <div>
          <h2 className="font-semibold">{title}</h2>
          {text && <p className="mt-0.5 text-sm text-stone-500 dark:text-neutral-400">{text}</p>}
        </div>
      </div>
      {children}
    </Card>
  );
}

function ProfileSection() {
  const { t } = useTranslation();
  const me = useMeQuery();
  const upload = useUploadAvatarMutation();
  const removeAvatar = useRemoveAvatarMutation();
  const rename = useUpdateUsernameMutation();
  const fileInput = useRef<HTMLInputElement>(null);
  const [username, setUsername] = useState<string | null>(null);
  if (!me.data) return null;
  const value = username ?? me.data.username;
  const valid = /^[A-Za-z0-9_.-]{3,32}$/.test(value);
  const changed = value !== me.data.username;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error(t("account.notImage"));
    try {
      await upload.mutateAsync(await toAvatarBlob(file));
      toast.success(t("account.avatarSaved"));
    } catch (error) {
      toast.error(axios.isAxiosError(error) ? getApiErrorMessage(error) : t("account.notImage"));
    }
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await rename.mutateAsync({ id: me.data!.id, username: value });
      setUsername(null);
      toast.success(t("settings.saved"));
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    }
  };

  return (
    <Section icon={<UserRound size={18} />} title={t("account.profileTitle")} text={t("account.profileText")}>
      <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
        <div className="relative w-fit">
          <Avatar user={me.data} size="xl" className="ring-4" />
          <button
            onClick={() => fileInput.current?.click()}
            disabled={upload.isPending}
            aria-label={t("account.changePhoto")}
            className="absolute -bottom-1 -right-1 grid h-9 w-9 place-items-center rounded-full bg-stone-900 text-white shadow-lg ring-4 ring-white transition hover:scale-105 dark:bg-white dark:text-stone-900 dark:ring-neutral-900"
          >
            <Camera size={16} />
          </button>
          <input ref={fileInput} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => fileInput.current?.click()} disabled={upload.isPending}>
            {upload.isPending ? t("common.saving") : t("account.changePhoto")}
          </Button>
          {me.data.avatarVersion && (
            <Button variant="ghost" onClick={() => removeAvatar.mutate()} disabled={removeAvatar.isPending} icon={<Trash2 size={15} />}>
              {t("account.removePhoto")}
            </Button>
          )}
        </div>
      </div>
      <form onSubmit={save} className="mt-6">
        <label className="block text-sm font-medium">
          {t("auth.username")}
          <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
            <Input value={value} onChange={(e) => setUsername(e.target.value.trim())} autoCapitalize="none" spellCheck={false} />
            <Button disabled={!changed || !valid || rename.isPending} className="shrink-0" icon={<Check size={15} />}>
              {t("common.save")}
            </Button>
          </div>
        </label>
        <p className={cn("mt-1.5 text-xs", changed && !valid ? "text-red-600" : "text-stone-500 dark:text-neutral-400")}>{t("auth.usernameHint")}</p>
      </form>
    </Section>
  );
}

function EmailSection() {
  const { t } = useTranslation();
  const me = useMeQuery();
  if (!me.data) return null;
  return (
    <Section icon={<Mail size={18} />} title={t("email.title")} text={t("email.text")}>
      {me.data.email && (
        <p className="mb-4 flex items-center gap-2 break-all text-sm font-medium">
          <Check size={15} className="shrink-0 text-emerald-600" /> {me.data.email}
        </p>
      )}
      <EmailForm />
    </Section>
  );
}

function PasswordSection() {
  const { t } = useTranslation();
  const me = useMeQuery();
  const update = useUpdatePasswordMutation();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const ok = current.length > 0 && next.length >= 8 && next.length <= 128 && next === repeat;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await update.mutateAsync({ id: me.data!.id, current, next });
      setCurrent("");
      setNext("");
      setRepeat("");
      toast.success(t("account.passwordChanged"));
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    }
  };
  return (
    <Section icon={<KeyRound size={18} />} title={t("account.passwordTitle")} text={t("account.passwordText")}>
      <form onSubmit={submit} className="grid gap-3 sm:max-w-sm">
        <PasswordInput value={current} onChange={(e) => setCurrent(e.target.value)} placeholder={t("account.currentPassword")} autoComplete="current-password" />
        <PasswordInput value={next} onChange={(e) => setNext(e.target.value)} placeholder={t("account.newPassword")} autoComplete="new-password" />
        <PasswordInput value={repeat} onChange={(e) => setRepeat(e.target.value)} placeholder={t("auth.repeatPassword")} autoComplete="new-password" />
        {repeat.length > 0 && next !== repeat && <p className="text-xs text-red-600">{t("auth.passwordsDiffer")}</p>}
        <Button disabled={!ok || update.isPending} className="w-fit">
          {update.isPending ? t("common.saving") : t("account.changePassword")}
        </Button>
      </form>
    </Section>
  );
}

function AppearanceSection() {
  const { t, i18n } = useTranslation();
  const [dark, setDark] = useDarkMode();
  const restartTour = useFinishTourMutation(false);
  const option = (active: boolean) =>
    cn(
      "flex flex-1 items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium transition",
      active ? "border-stone-900 bg-stone-100 text-stone-900 dark:bg-neutral-800 dark:text-neutral-100" : "border-stone-200 hover:border-stone-300 dark:border-neutral-700",
    );
  return (
    <Section icon={<Palette size={18} />} title={t("account.appearanceTitle")}>
      <p className="mb-2 text-sm font-medium">{t("account.theme")}</p>
      <div className="flex gap-2 sm:max-w-sm">
        <button className={option(!dark)} onClick={() => setDark(false)}>
          <Sun size={16} /> {t("account.light")}
        </button>
        <button className={option(dark)} onClick={() => setDark(true)}>
          <Moon size={16} /> {t("account.dark")}
        </button>
      </div>
      <p className="mb-2 mt-5 text-sm font-medium">{t("account.language")}</p>
      <div className="flex gap-2 sm:max-w-sm">
        <button className={option(i18n.language === "ru")} onClick={() => setAppLanguage("ru")}>
          Русский
        </button>
        <button className={option(i18n.language === "en")} onClick={() => setAppLanguage("en")}>
          English
        </button>
      </div>
      <p className="mb-2 mt-5 text-sm font-medium">{t("tour.againTitle")}</p>
      <Button variant="secondary" onClick={() => restartTour.mutate()} disabled={restartTour.isPending}>
        {t("tour.again")}
      </Button>
    </Section>
  );
}

/** Only in the mobile app: the phone schedules the reminders itself. */
function RemindersSection() {
  const { t } = useTranslation();
  const minutes = useReminderMinutes();
  // Rechecked on every visit: the user may have changed these in phone settings meanwhile.
  const status = useQuery({
    queryKey: ["reminders", "permissions"],
    queryFn: async () => ({
      blocked: (await LocalNotifications.checkPermissions()).display === "denied",
      exact: await exactAlarmsAllowed(),
    }),
    staleTime: 0,
  });
  const chip = (active: boolean) =>
    cn(
      "rounded-xl border px-3 py-2 text-sm font-medium transition",
      active ? "border-stone-900 bg-stone-100 text-stone-900 dark:bg-neutral-800 dark:text-neutral-100" : "border-stone-200 hover:border-stone-300 dark:border-neutral-700",
    );
  return (
    <Section icon={<AlarmClock size={18} />} title={t("reminders.title")} text={t("reminders.text")}>
      <p className="mb-2 text-sm font-medium">{t("reminders.leadTime")}</p>
      <div className="flex flex-wrap gap-2">
        {REMINDER_CHOICES.map((choice) => (
          <button key={choice} className={chip(minutes === choice)} onClick={() => void setReminderMinutes(choice)}>
            {choice === 0 ? t("reminders.off") : leadTimeLabel(choice)}
          </button>
        ))}
      </div>
      {status.data?.blocked && <p className="mt-4 text-sm text-red-600 dark:text-red-400">{t("reminders.blocked")}</p>}
      {status.data && !status.data.blocked && !status.data.exact && (
        <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-700/60 dark:bg-amber-950/30">
          <p className="font-medium">{t("reminders.exactTitle")}</p>
          <p className="mt-1 text-stone-600 dark:text-neutral-400">{t("reminders.exactText")}</p>
          <Button variant="secondary" className="mt-3" onClick={() => void openExactAlarmSettings().then(() => status.refetch())}>
            {t("reminders.exactAllow")}
          </Button>
        </div>
      )}
    </Section>
  );
}

function TelegramSection() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [waiting, setWaiting] = useState(false);
  const status = useQuery({
    queryKey: ["telegram", "status"],
    queryFn: async () => (await apiClient.get<{ isLinked: boolean }>("/notifications/telegram/status")).data,
    // After "Connect" the user is in Telegram; poll so the status flips on its own when they return.
    refetchInterval: (q) => (waiting && !q.state.data?.isLinked ? 4000 : false),
  });
  const [busy, setBusy] = useState(false);
  const linked = status.data?.isLinked;

  const connect = async () => {
    setBusy(true);
    try {
      const { data } = await apiClient.post<string>("/notifications/telegram/link");
      window.open(String(data), "_blank", "noopener");
      setWaiting(true);
    } catch (error) {
      // A link created a few minutes ago is still valid: the server returns it in the error.
      const description = axios.isAxiosError(error) ? (error.response?.data as { errors?: { description?: string }[] })?.errors?.[0]?.description : "";
      const link = description?.match(/https:\/\/t\.me\/\S+/)?.[0]?.replace(/[),.;]+$/, "");
      if (link) {
        window.open(link, "_blank", "noopener");
        setWaiting(true);
      } else toast.error(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  const disconnect = async () => {
    setBusy(true);
    try {
      await apiClient.post("/notifications/telegram/unlink");
      await queryClient.invalidateQueries({ queryKey: ["telegram", "status"] });
      toast.success(t("notifications.disconnected"));
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section icon={<Bell size={18} />} title={t("notifications.title")} text={t("notifications.text")}>
      <div className="flex flex-wrap items-center gap-3">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
            linked ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : "bg-stone-100 text-stone-600 dark:bg-neutral-800 dark:text-neutral-300",
          )}
        >
          {linked ? <Bell size={12} /> : <BellOff size={12} />}
          {status.isPending ? t("common.loading") : linked ? t("notifications.on") : t("notifications.off")}
        </span>
        {linked ? (
          <Button variant="secondary" onClick={disconnect} disabled={busy}>
            {t("notifications.disconnect")}
          </Button>
        ) : (
          <Button onClick={connect} disabled={busy || status.isPending} icon={<Send size={15} />}>
            {t("notifications.connectButton")}
          </Button>
        )}
      </div>
      {!linked && (
        <ol className="mt-5 space-y-2 text-sm text-stone-600 dark:text-neutral-400">
          {[1, 2, 3].map((step) => (
            <li key={step} className="flex gap-3">
              <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-stone-100 text-xs font-semibold text-stone-700 dark:bg-neutral-800 dark:text-neutral-200">
                {step}
              </span>
              {t(`notifications.step${step}`)}
            </li>
          ))}
        </ol>
      )}
      {waiting && !linked && <p className="mt-4 text-xs text-stone-500">{t("notifications.waiting")}</p>}
    </Section>
  );
}

export function AccountPage() {
  const { t } = useTranslation();
  return (
    <motion.div {...pageMotion} className="max-w-2xl space-y-5">
      <div className="mb-8">
        <h1 className="text-3xl font-semibold tracking-tight">{t("account.title")}</h1>
        <p className="mt-1.5 text-sm text-stone-500 dark:text-neutral-400">{t("account.subtitle")}</p>
      </div>
      <ProfileSection />
      <EmailSection />
      <PasswordSection />
      <AppearanceSection />
      {isNativeApp && <RemindersSection />}
      <TelegramSection />
      <div className="flex gap-4 text-xs text-stone-400 dark:text-neutral-500">
        <PrivacyNote />
        <Link to="/data-request" className="underline decoration-stone-300 underline-offset-2 transition hover:text-stone-900 dark:decoration-neutral-600 dark:hover:text-neutral-100">
          {t("legal.requestLink")}
        </Link>
      </div>
    </motion.div>
  );
}
