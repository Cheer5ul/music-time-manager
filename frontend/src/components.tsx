import {
  useEffect,
  useState,
  type ComponentProps,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Check, Eye, EyeOff, Smartphone } from "lucide-react";
import { Toaster } from "sonner";
import { androidApkUrl, cn, gradientFor, initials, offerAndroidApp } from "./lib";
import { avatarUrl } from "./api/users";
import { groupAvatarUrl } from "./api/groups";
import type { User } from "./types";
import { setAppLanguage } from "./i18n";
import { useLogoutMutation } from "./api/hooks";
import { useConfirm } from "./confirm";

/** App logo: a note with a fading sound wave; same glyph as public/favicon.svg. */
export function LogoMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="2 2 20 20" fill="currentColor" aria-hidden>
      <g transform="translate(1 0)">
        <ellipse cx="6.3" cy="17.2" rx="2.3" ry="1.7" transform="rotate(-20 6.3 17.2)" />
        <rect x="6.6" y="4.5" width="1.8" height="12.8" rx="0.9" />
        <rect x="10.1" y="7" width="1.8" height="10" rx="0.9" opacity="0.75" />
        <rect x="13.6" y="8.5" width="1.8" height="7" rx="0.9" opacity="0.5" />
        <rect x="17.1" y="10" width="1.8" height="4" rx="0.9" opacity="0.3" />
      </g>
    </svg>
  );
}

export function Button({
  className,
  variant = "primary",
  icon,
  ...props
}: ComponentProps<"button"> & {
  variant?: "primary" | "secondary" | "ghost";
  icon?: ReactNode;
}) {
  return (
    <button
      className={cn(
        "focus-ring inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40",
        variant === "primary" &&
          "bg-stone-900 text-white hover:bg-stone-700 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-300",
        variant === "secondary" &&
          "border border-stone-300 bg-white text-stone-800 hover:bg-stone-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800",
        variant === "ghost" &&
          "text-stone-500 hover:bg-stone-100 hover:text-stone-950 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100",
        className,
      )}
      {...props}
    >
      {icon}
      {props.children}
    </button>
  );
}
export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "max-w-full rounded-xl border border-stone-200/90 bg-white dark:border-neutral-800 dark:bg-neutral-900",
        className,
      )}
      {...props}
    />
  );
}
export function Input({
  className,
  ...props
}: ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "focus-ring w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900 transition placeholder:text-stone-400 focus:border-stone-500 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:border-neutral-400",
        className,
      )}
      {...props}
    />
  );
}
/** Password field with a show/hide toggle. */
export function PasswordInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  return (
    <div className={cn("relative", className)}>
      <Input {...props} type={visible ? "text" : "password"} className="pr-10" />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? t("auth.hidePassword") : t("auth.showPassword")}
        title={visible ? t("auth.hidePassword") : t("auth.showPassword")}
        className="absolute inset-y-0 right-0 grid w-10 place-items-center text-stone-400 hover:text-stone-700 dark:hover:text-neutral-200"
      >
        {visible ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}

/** Logout behind a confirmation: one stray click should not end the session. */
export function useConfirmedLogout() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const logout = useLogoutMutation();
  return async () => {
    if (!(await confirm({ title: t("auth.logoutConfirm"), confirmLabel: t("auth.logout") }))) return;
    logout.mutate(undefined, { onSettled: () => navigate("/login", { replace: true }) });
  };
}

/** Photo if the user uploaded one, otherwise a colored initial. */
export function Avatar({
  user,
  size = "md",
  className,
}: {
  user: User;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  const { t } = useTranslation();
  const [broken, setBroken] = useState(false);
  const box = {
    xs: "h-5 w-5 text-[9px]",
    sm: "h-6 w-6 text-[10px]",
    md: "h-8 w-8 text-xs",
    lg: "h-11 w-11 text-sm",
    xl: "h-24 w-24 text-3xl",
  }[size];
  const showPhoto = user.avatarVersion && !broken;
  return (
    <div
      title={user.username ?? t("common.unassigned")}
      className={cn(
        "grid shrink-0 place-items-center overflow-hidden rounded-full font-semibold text-white ring-2 ring-white dark:ring-neutral-900",
        box,
        className,
      )}
      style={showPhoto ? undefined : { background: gradientFor(user.id) }}
    >
      {showPhoto ? (
        <img
          src={avatarUrl(user.id, user.avatarVersion!)}
          alt=""
          className="h-full w-full object-cover"
          onError={() => setBroken(true)}
        />
      ) : (
        user.username?.[0]?.toUpperCase() ?? "?"
      )}
    </div>
  );
}
export function AvatarGroup({ users, max = 4 }: { users: User[] | null | undefined; max?: number }) {
  if (!users?.length) return null;
  const extra = users.length - max;
  return (
    <div className="flex -space-x-1.5">
      {users.slice(0, max).map((user) => (
        <Avatar key={user.id} user={user} size="sm" />
      ))}
      {extra > 0 && (
        <span className="grid h-6 w-6 place-items-center rounded-full bg-stone-200 text-[10px] font-semibold text-stone-600 ring-2 ring-white dark:bg-neutral-700 dark:text-neutral-200 dark:ring-neutral-900">
          +{extra}
        </span>
      )}
    </div>
  );
}

/** Rounded tile with a project's initials on its own gradient. */
/** Project picture if the owner uploaded one, otherwise colored initials. */
export function ProjectTile({
  id,
  name,
  avatarVersion,
  size = "md",
  className,
}: {
  id: string;
  name: string;
  avatarVersion?: number | null;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const [broken, setBroken] = useState(false);
  const box = { sm: "h-6 w-6 rounded-md text-[10px]", md: "h-8 w-8 rounded-lg text-xs", lg: "h-16 w-16 rounded-2xl text-xl" }[size];
  const showPhoto = avatarVersion && !broken;
  return (
    <span
      className={cn("grid shrink-0 place-items-center overflow-hidden font-semibold text-white", box, className)}
      style={showPhoto ? undefined : { background: gradientFor(id) }}
      aria-hidden="true"
    >
      {showPhoto ? (
        <img src={groupAvatarUrl(id, avatarVersion!)} alt="" className="h-full w-full object-cover" onError={() => setBroken(true)} />
      ) : (
        initials(name)
      )}
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-stone-200/70 dark:bg-neutral-800", className)} />;
}

/** Calm empty state: icon, one line of why, one action. */
export function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <Card className="flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-4 grid h-12 w-12 place-items-center rounded-full bg-stone-100 text-stone-500 dark:bg-neutral-800 dark:text-neutral-400">
        {icon}
      </div>
      <p className="font-semibold">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-stone-500 dark:text-neutral-400">{text}</p>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </Card>
  );
}
export function PageHeader({
  title,
  description,
  action,
}: {
  title: ReactNode;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-stone-950 dark:text-neutral-100 sm:text-3xl">
          {title}
        </h1>
        {description && (
          <p className="mt-1.5 text-sm text-stone-500 dark:text-neutral-400">
            {description}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}

/** Pill switch between a few views of one page (tabs). */
export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string; icon?: ReactNode; badge?: number }[]; onChange: (v: T) => void }) {
  return (
    // Full width with equal parts on a phone, so labels never wrap onto two lines.
    <div className="flex w-full rounded-xl bg-stone-200/60 p-1 text-sm dark:bg-neutral-800 sm:inline-flex sm:w-auto">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 transition sm:flex-none sm:px-3",
            value === o.value ? "bg-white font-medium text-stone-900 shadow-sm dark:bg-neutral-700 dark:text-white" : "text-stone-600 hover:text-stone-900 dark:text-neutral-400 dark:hover:text-neutral-100",
          )}
        >
          {o.icon}
          {o.label}
          {!!o.badge && (
            <span className="rounded-full bg-stone-300/70 px-1.5 text-[11px] leading-[18px] font-medium tabular-nums text-stone-600 dark:bg-neutral-600 dark:text-neutral-200">
              {o.badge}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

const readTheme = () => {
  const saved = localStorage.getItem("theme");
  return saved
    ? saved === "dark"
    : window.matchMedia("(prefers-color-scheme: dark)").matches;
};
const applyTheme = (dark: boolean) =>
  document.documentElement.classList.toggle("dark", dark);

/** Shared dark-mode switch: menu, settings page and toaster stay in sync. */
export function useDarkMode() {
  const [dark, setDark] = useState(readTheme);
  useEffect(() => {
    const sync = () => setDark(readTheme());
    window.addEventListener("themechange", sync);
    return () => window.removeEventListener("themechange", sync);
  }, []);
  const set = (value: boolean) => {
    localStorage.setItem("theme", value ? "dark" : "light");
    applyTheme(value);
    window.dispatchEvent(new Event("themechange"));
  };
  return [dark, set] as const;
}
export function ThemeInitializer() {
  useEffect(() => {
    applyTheme(readTheme());
  }, []);
  return null;
}
export function ThemeToaster() {
  const [dark] = useDarkMode();
  // Inverted pill: dark glass on the light theme, light glass on the dark one; color only in the small icon.
  return (
    <Toaster
      theme={dark ? "dark" : "light"}
      position="bottom-center"
      gap={8}
      icons={{
        success: <Check className="size-4 text-emerald-400 dark:text-emerald-600" strokeWidth={2.5} />,
        error: <span className="block size-2 rounded-full bg-red-500" />,
        info: <span className="block size-2 rounded-full bg-stone-400" />,
        warning: <span className="block size-2 rounded-full bg-amber-400" />,
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-sm shadow-lg shadow-stone-900/10 backdrop-blur-md " +
            "bg-stone-900/85 text-stone-50 dark:bg-stone-100/90 dark:text-stone-900",
          icon: "flex size-4 shrink-0 items-center justify-center",
          content: "min-w-0 flex-1",
          title: "leading-snug",
          description: "mt-0.5 text-xs opacity-70",
          actionButton:
            "shrink-0 font-medium underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none",
          cancelButton: "shrink-0 opacity-70 hover:opacity-100",
        },
      }}
    />
  );
}
/** "Download for Android"; the Chrome workaround shows only after a tap on "Not downloading?". */
function AndroidDownload() {
  const { t } = useTranslation();
  const [stage, setStage] = useState<"idle" | "started" | "help">("idle");
  return (
    <div className="mt-4 flex flex-col items-center gap-1 text-center">
      {/* Shown only in Android browsers, which can hit the stuck-at-100% case: Chrome waits for "Download anyway", in-app browsers (Telegram) never ask. */}
      <a
        href={androidApkUrl}
        onClick={() => setStage((s) => (s === "idle" ? "started" : s))}
        className="focus-ring flex w-fit items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-stone-600 transition hover:bg-white hover:text-stone-900 dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white"
      >
        <Smartphone size={16} /> {t("app.download")}
      </a>
      {stage === "started" && (
        <button
          type="button"
          onClick={() => setStage("help")}
          className="text-xs text-stone-400 underline-offset-4 hover:underline dark:text-neutral-500"
        >
          {t("app.notDownloading")}
        </button>
      )}
      {stage === "help" && (
        <p className="max-w-xs text-xs text-stone-500 dark:text-neutral-400">{t("app.downloadHint")}</p>
      )}
    </div>
  );
}

export function AuthShell({
  title,
  children,
  footer,
}: {
  title: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  return (
    <main className="grid min-h-screen place-items-center bg-stone-50 px-4 dark:bg-neutral-950">
      <section className="w-full max-w-sm">
        <div className="mb-8 flex items-center justify-center gap-2.5">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-stone-900 text-white dark:bg-neutral-100 dark:text-neutral-900">
            <LogoMark size={20} />
          </div>
          <span className="font-semibold tracking-tight dark:text-neutral-100">
            {t("appName")}
          </span>
        </div>
        <Card className="p-6 sm:p-8">
          <div className="mb-4 flex justify-end">
            <button
              aria-label={t("language.switch")}
              onClick={() =>
                setAppLanguage(i18n.language === "ru" ? "en" : "ru")
              }
              className="text-xs font-semibold text-stone-500 dark:text-neutral-400"
            >
              {i18n.language === "ru" ? "EN" : "RU"}
            </button>
          </div>
          <h1 className="text-xl font-semibold text-stone-950 dark:text-neutral-100">
            {title}
          </h1>
          <div className="mt-6">{children}</div>
        </Card>
        <p className="mt-5 text-center text-sm text-stone-500 dark:text-neutral-400">
          {footer}
        </p>
        {offerAndroidApp && <AndroidDownload />}
      </section>
    </main>
  );
}
