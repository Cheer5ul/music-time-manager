import { type FormEvent, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import { AuthShell, Button, Input, PasswordInput } from "./components";
import { CodeInput, isEmail } from "./email";
import { ConsentCheckbox, PrivacyNote } from "./legal";
import { CONSENT_VERSION } from "./legal-texts";
import { getApiErrorCode, getApiErrorMessage } from "./api/client";
import { sendEmailCode } from "./api/auth";
import { useLoginMutation, useRegisterMutation } from "./api/hooks";
import { cn } from "./lib";
import { BootLoader } from "./boot-loader";

function AuthPage({ register }: { register?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const registerMutation = useRegisterMutation();
  const loginMutation = useLoginMutation();
  const codeMutation = useMutation({ mutationFn: sendEmailCode });
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  // Where the last code went: going back to fix the username must not ask for another one.
  const [sentTo, setSentTo] = useState("");
  const [codeStep, setCodeStep] = useState(false);
  const mutation = !register || registerMutation.isSuccess ? loginMutation : codeStep ? registerMutation : codeMutation;
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [agreed, setAgreed] = useState(false);
  // Accounts made before consent existed: the server asks for it once, after the right password.
  const [consentNeeded, setConsentNeeded] = useState(false);
  const [touched, setTouched] = useState(false);
  // Same rules as the server, checked as you type so errors never come as a surprise.
  const usernameOk = /^[A-Za-z0-9_.-]{3,32}$/.test(username);
  const passwordOk = password.length >= 8 && password.length <= 128;
  const repeatOk = repeat === password;
  const formOk = !register ? !consentNeeded || agreed : (usernameOk && isEmail(email) && passwordOk && repeatOk && agreed && (!codeStep || code.length === 6));
  // Both requests count: between sign-up and the sign-in after it neither may flash the form back.
  const waiting = registerMutation.isPending || loginMutation.isPending;
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) return setSlow(false);
    // A quick sign-in stays on the form; only a sleeping server gets the full-screen wait.
    const id = setTimeout(() => setSlow(true), 1500);
    return () => clearTimeout(id);
  }, [waiting]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (!formOk) return;
    try {
      if (register && !codeStep) {
        if (sentTo !== email) {
          await codeMutation.mutateAsync(email);
          setSentTo(email);
          setCode("");
        }
        registerMutation.reset();
        setCodeStep(true);
        return;
      }
      // Registration signs in right away, so the user lands on the "waiting for approval" screen.
      if (register && !registerMutation.isSuccess) await registerMutation.mutateAsync({ username, password, email, emailCode: code, consentVersion: CONSENT_VERSION });
      await loginMutation.mutateAsync({ username, password, consentVersion: agreed ? CONSENT_VERSION : "" });
      // Drop whatever is cached from an earlier session (it is also saved on the device for offline use).
      queryClient.clear();
      navigate("/", { replace: true });
    } catch (error) {
      if (getApiErrorCode(error) === "User.ConsentRequired") {
        setConsentNeeded(true);
        loginMutation.reset();
      }
    }
  };
  if (slow) return <BootLoader />;
  return (
    <AuthShell
      title={t(register ? "auth.registerTitle" : "auth.loginTitle")}
      footer={
        <>
          {register ? (
            <>
              {t("auth.hasAccount")}{" "}
              <Link
                className="font-medium text-stone-900 underline underline-offset-4"
                to="/login"
              >
                {t("auth.signIn")}
              </Link>
            </>
          ) : (
            <>
              {t("auth.noAccount")}{" "}
              <Link
                className="font-medium text-stone-900 underline underline-offset-4"
                to="/register"
              >
                {t("auth.signUp")}
              </Link>
            </>
          )}
          <span className="mt-3 block">
            <PrivacyNote />
          </span>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        {codeStep ? (
          <CodeInput email={email} value={code} onChange={setCode} resend={() => sendEmailCode(email)} />
        ) : (
          <>
        <label className="block text-sm font-medium">
          {t("auth.username")}
          <Input
            value={username}
            onChange={(e) => setUsername(e.target.value.trim())}
            className="mt-1.5"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
          />
          {register && (
            <Hint ok={usernameOk} show={touched || username.length > 0}>
              {t("auth.usernameHint")}
            </Hint>
          )}
        </label>
        {register && (
          <label className="block text-sm font-medium">
            {t("email.address")}
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value.trim())}
              className="mt-1.5"
              autoComplete="email"
              required
            />
            <Hint ok={isEmail(email)} show={touched || email.length > 0}>
              {t("email.signUpHint")}
            </Hint>
          </label>
        )}
        <label className="block text-sm font-medium">
          {t("auth.password")}
          <PasswordInput
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1.5"
            autoComplete={register ? "new-password" : "current-password"}
            required
          />
          {register && (
            <Hint ok={passwordOk} show={touched || password.length > 0}>
              {t("auth.passwordHint")}
            </Hint>
          )}
        </label>
        {register && (
          <label className="block text-sm font-medium">
            {t("auth.repeatPassword")}
            <PasswordInput
              value={repeat}
              onChange={(e) => setRepeat(e.target.value)}
              className="mt-1.5"
              autoComplete="new-password"
              required
            />
            {(touched || repeat.length > 0) && !repeatOk && (
              <span className="mt-1.5 block text-xs font-normal text-red-600">{t("auth.passwordsDiffer")}</span>
            )}
          </label>
        )}
        {(register || consentNeeded) && <ConsentCheckbox checked={agreed} onChange={setAgreed} invalid={touched && !agreed} />}
          </>
        )}
        {mutation.isError && (
          <p className="text-sm text-red-700">
            {getApiErrorMessage(mutation.error)}
          </p>
        )}
        <Button className="w-full" disabled={mutation.isPending}>
          {mutation.isPending
            ? t("auth.pleaseWait")
            : t(!register ? "auth.login" : codeStep ? "auth.register" : "email.getCode")}
        </Button>
        {codeStep && (
          <Button type="button" variant="ghost" className="w-full" onClick={() => setCodeStep(false)}>
            {t("email.back")}
          </Button>
        )}
        {!register && (
          <Link to="/forgot-password" className="block text-center text-sm text-stone-500 underline-offset-4 hover:underline dark:text-neutral-400">
            {t("email.forgotLink")}
          </Link>
        )}
      </form>
    </AuthShell>
  );
}
function Hint({ ok, show, children }: { ok: boolean; show: boolean; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "mt-1.5 flex items-center gap-1.5 text-xs font-normal",
        !show ? "text-stone-500" : ok ? "text-emerald-700" : "text-red-600",
      )}
    >
      {show && ok && <Check size={12} />}
      {children}
    </span>
  );
}
export const LoginPage = () => <AuthPage />;
export const RegisterPage = () => <AuthPage register />;
