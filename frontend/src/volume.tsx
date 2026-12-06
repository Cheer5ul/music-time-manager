import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Volume1, Volume2, VolumeX } from "lucide-react";
import { cn } from "./lib";

type VolumeState = { level: number; muted: boolean };

const clamp = (n: number) => Math.min(Math.max(n, 0), 1);

function read(): VolumeState {
  const saved = localStorage.getItem("volume");
  const level = saved === null ? 1 : Number(saved);
  return { level: Number.isFinite(level) ? clamp(level) : 1, muted: localStorage.getItem("volumeMuted") === "1" };
}

/** One volume for every player in the app, remembered between visits. */
let state = read();
const listeners = new Set<() => void>();

function setVolume(next: Partial<VolumeState>) {
  state = { ...state, ...next };
  localStorage.setItem("volume", String(state.level));
  localStorage.setItem("volumeMuted", state.muted ? "1" : "0");
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Effective volume 0..1 to put on an audio element. */
export function useVolume() {
  const s = useSyncExternalStore(subscribe, () => state);
  return s.muted ? 0 : s.level;
}

// iOS ignores volume on media elements (only the hardware buttons change it): a slider there would do nothing.
const canSetVolume = (() => {
  const probe = document.createElement("audio");
  probe.volume = 0.5;
  return probe.volume === 0.5;
})();

export function VolumeControl({ className }: { className?: string }) {
  const { t } = useTranslation();
  const s = useSyncExternalStore(subscribe, () => state);
  if (!canSetVolume) return null;

  const value = s.muted ? 0 : s.level;
  const Icon = value === 0 ? VolumeX : value < 0.5 ? Volume1 : Volume2;
  const toggle = () =>
    // Unmuting from a slider dragged to zero brings the sound back at a sane level instead of staying silent.
    s.muted || s.level === 0 ? setVolume({ muted: false, level: s.level || 0.7 }) : setVolume({ muted: true });

  return (
    // Desktop only: on a phone the hardware buttons set the level, and the waveform needs the width.
    <div className={cn("hidden shrink-0 items-center gap-1.5 sm:flex", className)}>
      <button
        type="button"
        onClick={toggle}
        aria-label={value === 0 ? t("common.unmute") : t("common.mute")}
        className="focus-ring grid h-7 w-7 place-items-center rounded-full text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
      >
        <Icon size={16} />
      </button>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={value}
        onChange={(e) => setVolume({ level: Number(e.target.value), muted: false })}
        aria-label={t("common.volume")}
        className="h-1 w-20 cursor-pointer accent-stone-900 dark:accent-neutral-100"
      />
    </div>
  );
}
