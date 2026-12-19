import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Check, Minus, Plus, RotateCcw } from "lucide-react";
import { Card, Input } from "./components";
import { cn } from "./lib";

/** The "Cheat sheets" tab of Learning: calculators and reference cards, no server behind them. */
export function Cheatsheets() {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        <DelayCalculator />
        <LoudnessTargets />
      </div>
      <div className="space-y-4">
        <FrequencyGuide />
        <ExportChecklist />
      </div>
    </div>
  );
}

function Sheet({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <Card className="p-5">
      <h2 className="text-base font-semibold tracking-tight">{title}</h2>
      {hint && <p className="mt-1 text-sm text-stone-500 dark:text-neutral-400">{hint}</p>}
      <div className="mt-4">{children}</div>
    </Card>
  );
}

// ---------- BPM → delay and reverb times ----------

const MIN_BPM = 20;
const MAX_BPM = 300;
/** A whole note (4 beats) in ms at this tempo. */
const wholeNote = (bpm: number) => 240000 / bpm;
const notes = [1, 2, 4, 8, 16, 32];
/** 1 decimal under 100 ms, where it matters; whole ms above. */
const ms = (value: number) => (value < 100 ? value.toFixed(1).replace(/\.0$/, "") : Math.round(value).toString());

export function delayTimes(bpm: number) {
  return notes.map((n) => {
    const straight = wholeNote(bpm) / n;
    return { note: n, straight, dotted: straight * 1.5, triplet: (straight * 2) / 3 };
  });
}

/** Pre-delay of a 1/64 note, tail ends on the beat: decay = note length minus pre-delay. */
export function reverbTimes(bpm: number) {
  const preDelay = wholeNote(bpm) / 64;
  return (["small", "medium", "large"] as const).map((size, i) => ({ size, preDelay, decay: wholeNote(bpm) / [4, 2, 1][i] - preDelay }));
}

function DelayCalculator() {
  const { t } = useTranslation();
  const [text, setText] = useState("120");
  const parsed = Number(text.replace(",", "."));
  const valid = Number.isFinite(parsed) && parsed >= MIN_BPM && parsed <= MAX_BPM;
  // While typing an unfinished number the table keeps the last good tempo instead of jumping to nonsense.
  const [bpm, setBpm] = useState(120);
  const set = (value: string) => {
    setText(value);
    const n = Number(value.replace(",", "."));
    if (Number.isFinite(n) && n >= MIN_BPM && n <= MAX_BPM) setBpm(n);
  };
  const step = (by: number) => set(String(Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm) + by))));
  const stepButton = "grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-stone-300 text-stone-600 transition hover:bg-stone-100 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800";

  return (
    <Sheet title={t("cheats.delay.title")} hint={t("cheats.delay.hint")}>
      <div className="flex items-center gap-2">
        <button className={stepButton} onClick={() => step(-1)} aria-label={t("cheats.delay.slower")}>
          <Minus size={16} />
        </button>
        <label className="relative w-28">
          <Input
            value={text}
            inputMode="decimal"
            maxLength={6}
            aria-label="BPM"
            onChange={(e) => set(e.target.value)}
            onBlur={() => setText(String(bpm))}
            className={cn("pr-12 text-center text-lg font-semibold tabular-nums", !valid && text !== String(bpm) && "border-red-500 focus:border-red-500")}
          />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-stone-400">BPM</span>
        </label>
        <button className={stepButton} onClick={() => step(1)} aria-label={t("cheats.delay.faster")}>
          <Plus size={16} />
        </button>
      </div>

      <table className="mt-4 w-full text-sm tabular-nums">
        <thead>
          <tr className="text-left text-xs text-stone-500 dark:text-neutral-400">
            <th className="py-1.5 font-medium">{t("cheats.delay.note")}</th>
            <th className="py-1.5 text-right font-medium">{t("cheats.delay.straight")}</th>
            <th className="py-1.5 text-right font-medium">{t("cheats.delay.dotted")}</th>
            <th className="py-1.5 text-right font-medium">{t("cheats.delay.triplet")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100 dark:divide-neutral-800">
          {delayTimes(bpm).map((row) => (
            <tr key={row.note}>
              <td className="py-2 font-medium">1/{row.note}</td>
              <td className="py-2 text-right">{ms(row.straight)}</td>
              <td className="py-2 text-right text-stone-600 dark:text-neutral-300">{ms(row.dotted)}</td>
              <td className="py-2 text-right text-stone-600 dark:text-neutral-300">{ms(row.triplet)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-xs text-stone-400">{t("cheats.delay.unit")}</p>

      <h3 className="mt-5 text-sm font-semibold">{t("cheats.reverb.title")}</h3>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {reverbTimes(bpm).map((r) => (
          <div key={r.size} className="rounded-xl bg-stone-100 px-3 py-2.5 dark:bg-neutral-800">
            <p className="text-xs text-stone-500 dark:text-neutral-400">{t(`cheats.reverb.${r.size}`)}</p>
            <p className="mt-1 text-sm font-semibold tabular-nums">{ms(r.decay)} {t("cheats.ms")}</p>
            <p className="text-xs tabular-nums text-stone-500 dark:text-neutral-400">
              {t("cheats.reverb.preDelay")} {ms(r.preDelay)}
            </p>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-stone-400">{t("cheats.reverb.hint")}</p>
    </Sheet>
  );
}

// ---------- loudness targets ----------

/** Published normalization targets; a louder master is simply turned down by the platform. */
const platforms = [
  { name: "Spotify", lufs: -14, peak: -1 },
  { name: "Apple Music", lufs: -16, peak: -1 },
  { name: "YouTube", lufs: -14, peak: -1 },
  { name: "Tidal", lufs: -14, peak: -1 },
  { name: "Amazon Music", lufs: -14, peak: -2 },
  { name: "Deezer", lufs: -15, peak: -1 },
];

function LoudnessTargets() {
  const { t } = useTranslation();
  return (
    <Sheet title={t("cheats.loudness.title")} hint={t("cheats.loudness.hint")}>
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="text-left text-xs text-stone-500 dark:text-neutral-400">
            <th className="py-1.5 font-medium">{t("cheats.loudness.platform")}</th>
            <th className="py-1.5 text-right font-medium">LUFS</th>
            <th className="py-1.5 text-right font-medium">True peak</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100 dark:divide-neutral-800">
          {platforms.map((p) => (
            <tr key={p.name}>
              <td className="py-2 font-medium">{p.name}</td>
              <td className="py-2 text-right">{p.lufs}</td>
              <td className="py-2 text-right">{p.peak} dBTP</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 rounded-xl bg-stone-100 px-3 py-2.5 text-sm text-stone-600 dark:bg-neutral-800 dark:text-neutral-300">{t("cheats.loudness.note")}</p>
    </Sheet>
  );
}

// ---------- frequency guide ----------

const bands = [
  { id: "sub", from: 20, to: 60 },
  { id: "low", from: 60, to: 250 },
  { id: "mud", from: 200, to: 500 },
  { id: "mid", from: 500, to: 2000 },
  { id: "presence", from: 2000, to: 5000 },
  { id: "sibilance", from: 5000, to: 9000 },
  { id: "air", from: 10000, to: 20000 },
];
/** Where a frequency sits on a 20 Hz – 20 kHz log scale, in %: how an EQ draws it. */
const onScale = (hz: number) => (Math.log10(hz / 20) / 3) * 100;
const hz = (value: number) => (value >= 1000 ? `${value / 1000}k` : String(value));

function FrequencyGuide() {
  const { t } = useTranslation();
  return (
    <Sheet title={t("cheats.freq.title")} hint={t("cheats.freq.hint")}>
      <ul className="space-y-3.5">
        {bands.map((b) => (
          <li key={b.id}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium">{t(`cheats.freq.${b.id}.name`)}</span>
              <span className="shrink-0 text-xs tabular-nums text-stone-500 dark:text-neutral-400">
                {hz(b.from)}–{hz(b.to)} {t("cheats.hz")}
              </span>
            </div>
            <div className="relative mt-1.5 h-1.5 rounded-full bg-stone-100 dark:bg-neutral-800" aria-hidden>
              <span
                className="absolute inset-y-0 rounded-full bg-stone-800 dark:bg-neutral-200"
                style={{ left: `${onScale(b.from)}%`, width: `${onScale(b.to) - onScale(b.from)}%` }}
              />
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-stone-600 dark:text-neutral-300">{t(`cheats.freq.${b.id}.text`)}</p>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

// ---------- before-export checklist ----------

const checks = ["gain", "mono", "reference", "devices", "fresh", "edges", "export"];

function ExportChecklist() {
  const { t } = useTranslation();
  const [done, setDone] = useState<string[]>([]);
  const toggle = (id: string) => setDone((d) => (d.includes(id) ? d.filter((x) => x !== id) : [...d, id]));

  return (
    <Sheet title={t("cheats.check.title")} hint={t("cheats.check.hint")}>
      <ul className="space-y-1">
        {checks.map((id) => {
          const on = done.includes(id);
          return (
            <li key={id}>
              <button
                onClick={() => toggle(id)}
                aria-pressed={on}
                className="focus-ring flex w-full items-start gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-stone-50 dark:hover:bg-neutral-800/60"
              >
                <span
                  className={cn(
                    "mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border transition",
                    on ? "border-stone-900 bg-stone-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900" : "border-stone-300 dark:border-neutral-600",
                  )}
                >
                  {on && <Check size={13} strokeWidth={3} />}
                </span>
                <span className={cn("text-sm leading-relaxed", on && "text-stone-400 line-through dark:text-neutral-500")}>{t(`cheats.check.${id}`)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex items-center justify-between text-xs text-stone-500 dark:text-neutral-400">
        <span>{t("cheats.check.progress", { done: done.length, total: checks.length })}</span>
        {done.length > 0 && (
          <button onClick={() => setDone([])} className="inline-flex items-center gap-1 hover:text-stone-900 dark:hover:text-neutral-100">
            <RotateCcw size={12} /> {t("cheats.check.reset")}
          </button>
        )}
      </div>
    </Sheet>
  );
}
