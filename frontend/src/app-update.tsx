import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Download, X } from "lucide-react";
import { App as NativeApp } from "@capacitor/app";
import { registerPlugin } from "@capacitor/core";
import { isNativeApp } from "./reminders";

/**
 * "New version" card in the Android app. The web part is bundled in the APK, so a site deploy does not reach the
 * app: each push to main publishes a new APK (.github/workflows/android-apk.yml, tag android-v<versionCode>), and the
 * app compares that number with its own and offers to install it.
 */

const REPO = "Cheer5ul/music-time-manager";
const CHECK_EVERY = 60 * 60 * 1000;

/** Native side: frontend/android/app/src/main/java/app/trackflow/studio/AppUpdatePlugin.java. */
const AppUpdate = registerPlugin<{
  install(options: { url: string }): Promise<void>;
  addListener(event: "progress", listener: (event: { percent: number }) => void): Promise<{ remove(): Promise<void> }>;
}>("AppUpdate");

async function latestBuild() {
  const response = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`);
  if (!response.ok) return null;
  const match = /^android-v(\d+)$/.exec((await response.json()).tag_name ?? "");
  return match ? Number(match[1]) : null;
}

export function UpdateBanner() {
  const { t } = useTranslation();
  const [available, setAvailable] = useState<number | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [percent, setPercent] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!isNativeApp) return;
    let lastCheck = 0;
    const check = async () => {
      if (Date.now() - lastCheck < CHECK_EVERY) return;
      lastCheck = Date.now();
      try {
        const [info, latest] = await Promise.all([NativeApp.getInfo(), latestBuild()]);
        if (latest && latest > Number(info.build)) setAvailable(latest);
      } catch {
        // No network or GitHub limit: try again on the next resume after an hour.
      }
    };
    void check();
    const listener = NativeApp.addListener("resume", () => void check());
    return () => void listener.then((handle) => handle.remove());
  }, []);

  if (!available || dismissed) return null;

  const install = async () => {
    setFailed(false);
    setPercent(0);
    const listener = await AppUpdate.addListener("progress", (event) => setPercent(event.percent));
    try {
      await AppUpdate.install({ url: `https://github.com/${REPO}/releases/download/android-v${available}/trackflow.apk` });
    } catch {
      setFailed(true);
    } finally {
      await listener.remove();
      setPercent(null);
    }
  };

  const downloading = percent !== null;
  return (
    <div role="status" className="fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-50 flex justify-center px-4">
      <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-lg dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex items-center gap-3 px-4 py-3">
          <Download size={18} className="shrink-0 text-stone-500" />
          <p className="min-w-0 flex-1 text-sm font-medium text-stone-800">
            {downloading
              ? percent >= 0 ? t("app.updating", { percent }) : t("app.updatingNoSize")
              : failed ? t("app.updateFailed") : t("app.updateAvailable")}
          </p>
          {!downloading && (
            <>
              <button type="button" onClick={install} className="focus-ring rounded-lg bg-stone-900 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-stone-700 dark:bg-white dark:text-neutral-900">
                {failed ? t("app.retry") : t("app.update")}
              </button>
              <button type="button" onClick={() => setDismissed(true)} aria-label={t("app.later")} className="focus-ring -mr-1 rounded-lg p-1 text-stone-400 transition hover:text-stone-700">
                <X size={18} />
              </button>
            </>
          )}
        </div>
        {downloading && (
          <div className="h-1 bg-stone-100">
            <div className="h-full bg-stone-900 transition-all dark:bg-white" style={{ width: `${Math.max(percent, 3)}%` }} />
          </div>
        )}
      </div>
    </div>
  );
}
