import { type FormEvent, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { AuthShell, Button, Input, PasswordInput } from "./components";
import { Panel } from "./handoffs";
import { getApiErrorMessage } from "./api/client";
import { forgotPassword, resetPassword, sendEmailCode } from "./api/auth";
import { setEmail } from "./api/users";
import { meKey, useMeQuery } from "./api/hooks";

export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

/** Six-digit code from the email, with "send again". */
export function CodeInput({ email, value, onChange, resend }: { email: string; value: string; onChange: (v: string) => void; resend: () => Promise<unknown> }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const again = async () => {
    setBusy(true);
    try {
      await resend();
      toast.success(t("email.sentAgain"));
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <label className="block text-sm font-medium">
        {t("email.code")}
        <Input
          autoFocus
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
          className="mt-1.5 text-center text-lg tracking-[0.4em] tabular-nums"
          inputMode="numeric"
          autoComplete="one-time-code"
          required
        />
      </label>
      <p className="mt-1.5 text-xs text-stone-500 dark:text-neutral-400">
        {t("email.codeHint", { email })}{" "}
        <button type="button" onClick={again} disabled={busy} className="font-medium text-stone-900 underline underline-offset-4 disabled:opacity-40 dark:text-neutral-100">
          {t("email.resend")}
        </button>
      </p>
    </div>
  );
}

/** Attach or replace the email: address, then the code sent to it. */
export function EmailForm({ onDone, onLater }: { onDone?: () => void; onLater?: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const current = useMeQuery().data?.email;
  const [email, setEmailValue] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const ok = sent ? code.length === 6 && (!current || password.length > 0) : isEmail(email) && email.toLowerCase() !== current;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ok) return;
    setBusy(true);
    try {
      if (!sent) {
        await sendEmailCode(email);
        setSent(true);
      } else {
        await setEmail(email, code, current ? password : undefined);
        await queryClient.invalidateQueries({ queryKey: meKey });
        setSent(false);
        setEmailValue("");
        setPassword("");
        setCode("");
        toast.success(t("email.saved"));
        onDone?.();
      }
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-3 sm:max-w-sm">
      {!sent ? (
        <Input
          type="email"
          aria-label={t(current ? "email.newAddress" : "email.address")}
          placeholder={t(current ? "email.newAddress" : "email.address")}
          value={email}
          onChange={(e) => setEmailValue(e.target.value.trim())}
          autoComplete="email"
          required
        />
      ) : (
        <>
          <CodeInput email={email} value={code} onChange={setCode} resend={() => sendEmailCode(email)} />
          {current && (
            <PasswordInput
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t("account.currentPassword")}
              aria-label={t("account.currentPassword")}
              autoComplete="current-password"
            />
          )}
        </>
      )}
      <div className="flex gap-2">
        <Button disabled={!ok || busy}>{busy ? t("auth.pleaseWait") : t(sent ? "email.confirm" : "email.getCode")}</Button>
        {sent ? (
          <Button type="button" variant="ghost" onClick={() => { setSent(false); setCode(""); }}>
            {t("email.changeAddress")}
          </Button>
        ) : (
          onLater && (
            <Button type="button" variant="ghost" onClick={onLater}>
              {t("app.later")}
            </Button>
          )
        )}
      </div>
    </form>
  );
}

const LATER_KEY = "email_prompt_later";
const REMIND_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

/** Asks accounts made before emails existed to attach one; "Later" hides it for a week. */
export function EmailPrompt() {
  const { t } = useTranslation();
  const me = useMeQuery();
  const { pathname } = useLocation();
  const [hidden, setHidden] = useState(() => Date.now() - Number(localStorage.getItem(LATER_KEY)) < REMIND_AFTER_MS);
  const later = () => {
    localStorage.setItem(LATER_KEY, String(Date.now()));
    setHidden(true);
  };
  // Strictly null: a copy saved by an older version has no field at all. Settings show the same form.
  const show = !hidden && me.data?.email === null && me.data.onboardingDoneAt !== null && pathname !== "/settings";
  return (
    <AnimatePresence>
      {show && (
        <Panel title={t("email.promptTitle")} onClose={later}>
          <p className="-mt-2 mb-4 text-sm text-stone-500 dark:text-neutral-400">{t("email.promptText")}</p>
          <EmailForm onLater={later} />
        </Panel>
      )}
    </AnimatePresence>
  );
}

export function ForgotPasswordPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [email, setEmailValue] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ok = sent ? code.length === 6 && password.length >= 8 && password.length <= 128 : isEmail(email);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      if (!sent) {
        await forgotPassword(email);
        setSent(true);
      } else {
        await resetPassword(email, code, password);
        toast.success(t("email.passwordReset"));
        navigate("/login", { replace: true });
      }
    } catch (e) {
      setError(getApiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title={t("email.forgotTitle")}
      footer={
        <Link className="font-medium text-stone-900 underline underline-offset-4 dark:text-neutral-100" to="/login">
          {t("email.backToLogin")}
        </Link>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        {!sent ? (
          <label className="block text-sm font-medium">
            {t("email.address")}
            <Input type="email" value={email} onChange={(e) => setEmailValue(e.target.value.trim())} className="mt-1.5" autoComplete="email" required />
            <span className="mt-1.5 block text-xs font-normal text-stone-500 dark:text-neutral-400">{t("email.forgotHint")}</span>
          </label>
        ) : (
          <>
            <p className="text-sm text-stone-500 dark:text-neutral-400">{t("email.forgotSent")}</p>
            <CodeInput email={email} value={code} onChange={setCode} resend={() => forgotPassword(email)} />
            <label className="block text-sm font-medium">
              {t("account.newPassword")}
              <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1.5" autoComplete="new-password" required />
              <span className="mt-1.5 block text-xs font-normal text-stone-500 dark:text-neutral-400">{t("auth.passwordHint")}</span>
            </label>
          </>
        )}
        {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
        <Button className="w-full" disabled={!ok || busy}>
          {busy ? t("auth.pleaseWait") : t(sent ? "email.setPassword" : "email.getCode")}
        </Button>
      </form>
    </AuthShell>
  );
}
