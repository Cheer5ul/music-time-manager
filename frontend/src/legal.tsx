import { type FormEvent, type ReactNode, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Trans, useTranslation } from "react-i18next";
import { useMutation } from "@tanstack/react-query";
import { ArrowLeft, Check } from "lucide-react";
import { AuthShell, Button, Card } from "./components";
import { getApiErrorMessage } from "./api/client";
import { sendDataRequest } from "./api/users";
import { isUnauthorized, useMeQuery } from "./api/hooks";
import { useConfirm } from "./confirm";
import { setAppLanguage } from "./i18n";
import { cn } from "./lib";
import { isNativeApp } from "./reminders";
import { CONSENT_VERSION, legalTexts } from "./legal-texts";

/** Opens in a new tab, so a half-filled form survives. The phone app has no tabs: its own address would not open in a browser. */
function LegalLink({ to, children }: { to: "/privacy" | "/consent"; children?: ReactNode }) {
  return (
    <a
      href={isNativeApp ? `https://music-time-manager-1.onrender.com${to}` : to}
      target="_blank"
      rel="noopener"
      className="underline decoration-stone-300 underline-offset-2 transition hover:text-stone-900 dark:decoration-neutral-600 dark:hover:text-neutral-100"
    >
      {children}
    </a>
  );
}

/** Never ticked in advance: silence is not consent. */
export function ConsentCheckbox({ checked, onChange, invalid }: { checked: boolean; onChange: (v: boolean) => void; invalid?: boolean }) {
  const { t } = useTranslation();
  return (
    <div>
      <label className="flex cursor-pointer items-center gap-2 text-xs text-stone-500 dark:text-neutral-400">
        <input
          type="checkbox"
          className="peer sr-only"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-invalid={invalid}
          aria-describedby={invalid ? "consent-error" : undefined}
        />
        <span
          aria-hidden
          className={cn(
            "grid h-4 w-4 shrink-0 place-items-center rounded border transition peer-focus-visible:ring-2 peer-focus-visible:ring-stone-400 peer-focus-visible:ring-offset-2 dark:peer-focus-visible:ring-offset-neutral-900",
            checked
              ? "border-stone-900 bg-stone-900 text-white dark:border-white dark:bg-white dark:text-stone-900"
              : invalid
                ? "border-red-500"
                : "border-stone-300 dark:border-neutral-600",
          )}
        >
          {checked && <Check size={11} strokeWidth={3} />}
        </span>
        <span>
          <Trans i18nKey="legal.agree" components={{ a: <LegalLink to="/consent" /> }} />
        </span>
      </label>
      {invalid && (
        <p id="consent-error" className="mt-1.5 text-xs text-red-600">
          {t("legal.agreeRequired")}
        </p>
      )}
    </div>
  );
}

/** Information, not consent: the law wants these two kept apart. */
export function PrivacyNote() {
  const { t } = useTranslation();
  return (
    <span className="block text-xs text-stone-400 dark:text-neutral-500">
      <LegalLink to="/privacy">{t("legal.privacy")}</LegalLink>
    </span>
  );
}

const REQUEST_KINDS = ["copy", "delete", "other"] as const;

/** The contact channel the policy promises. Outside the session gate: pending accounts have the same rights. */
export function DataRequestPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const me = useMeQuery();
  const [kind, setKind] = useState<(typeof REQUEST_KINDS)[number]>("copy");
  const [text, setText] = useState("");
  const mutation = useMutation({ mutationFn: sendDataRequest });
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (kind === "delete" && !(await confirm({ title: t("legal.deleteTitle"), text: t("legal.deleteText"), confirmLabel: t("legal.send"), danger: true }))) return;
    mutation.mutate(`${t(`legal.kind.${kind}`)}\n${text}`);
  };
  const back = (
    <button onClick={() => navigate("/")} className="font-medium text-stone-900 underline underline-offset-4 dark:text-neutral-100">
      {t("legal.toApp")}
    </button>
  );
  return (
    <AuthShell title={t("legal.requestLink")} footer={back}>
      {isUnauthorized(me.error) ? (
        <p className="text-sm text-stone-600 dark:text-neutral-400">{t("legal.requestSignIn")}</p>
      ) : mutation.isSuccess ? (
        <p role="status" className="text-sm text-stone-600 dark:text-neutral-400">{t("legal.sent")}</p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {me.data && (
            <p className="text-sm text-stone-600 dark:text-neutral-400">
              {me.data.email ? t("legal.replyTo", { email: me.data.email }) : t("legal.replyNoEmail")}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {REQUEST_KINDS.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                onClick={() => setKind(k)}
                className={cn(
                  "rounded-xl border px-3 py-2 text-sm font-medium transition",
                  kind === k ? "border-stone-900 bg-stone-100 dark:border-neutral-300 dark:bg-neutral-800" : "border-stone-200 hover:border-stone-300 dark:border-neutral-700",
                )}
              >
                {t(`legal.kind.${k}`)}
              </button>
            ))}
          </div>
          <textarea
            value={text}
            maxLength={900}
            rows={4}
            required={kind === "other" || !me.data?.email}
            onChange={(e) => setText(e.target.value)}
            aria-label={t("legal.details")}
            placeholder={t("legal.details")}
            className="focus-ring w-full resize-none rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm dark:border-neutral-700 dark:bg-neutral-950"
          />
          {mutation.isError && <p className="text-sm text-red-700 dark:text-red-400">{getApiErrorMessage(mutation.error)}</p>}
          <Button className="w-full" disabled={mutation.isPending || !me.data}>
            {t(mutation.isPending ? "auth.pleaseWait" : "legal.send")}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}

export function LegalPage({ page }: { page: "privacy" | "consent" }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language === "ru" ? "ru" : "en";
  const { title, sections } = legalTexts[language][page];
  const other = page === "privacy" ? "consent" : "privacy";
  return (
    <main className="min-h-screen bg-stone-50 px-4 py-8 dark:bg-neutral-950 sm:py-12">
      <div className="mx-auto max-w-2xl">
        <div className="mb-4 flex items-center justify-between text-sm text-stone-500 dark:text-neutral-400">
          <Link to="/" className="inline-flex items-center gap-1.5 hover:text-stone-900 dark:hover:text-neutral-100">
            <ArrowLeft size={15} /> {t("appName")}
          </Link>
          <button aria-label={t("language.switch")} onClick={() => setAppLanguage(language === "ru" ? "en" : "ru")} className="text-xs font-semibold">
            {language === "ru" ? "EN" : "RU"}
          </button>
        </div>
        <Card className="p-6 sm:p-10">
          <h1 className="text-2xl font-semibold tracking-tight text-stone-950 dark:text-neutral-100">{title}</h1>
          <p className="mt-1.5 text-sm text-stone-500 dark:text-neutral-400">{t("legal.version", { version: CONSENT_VERSION })}</p>
          {sections.map((section) => (
            <section key={section.title} className="mt-7 text-sm leading-relaxed text-stone-700 dark:text-neutral-300">
              <h2 className="mb-2 text-base font-semibold text-stone-950 dark:text-neutral-100">{section.title}</h2>
              {section.text?.map((line) => (
                <p key={line} className="mt-2">
                  {line}
                </p>
              ))}
              {section.list && (
                <ul className="mt-2 list-disc space-y-1.5 pl-5">
                  {section.list.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}
          <Link to={`/${other}`} className="mt-8 inline-block text-sm font-medium text-stone-900 underline underline-offset-4 dark:text-neutral-100">
            {legalTexts[language][other].title}
          </Link>
          <br />
          <Link to="/data-request" className="mt-3 inline-block text-sm font-medium text-stone-900 underline underline-offset-4 dark:text-neutral-100">
            {t("legal.requestLink")}
          </Link>
        </Card>
      </div>
    </main>
  );
}
