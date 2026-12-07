import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarDays, ChevronLeft, ChevronRight, Clock3 } from "lucide-react";
import { cn, isSameDay } from "./lib";

const QUICK_TIMES = ["09:00", "12:00", "15:00", "18:00", "21:00"];
const pad = (n: number) => String(n).padStart(2, "0");

/** "1930", "19:30", "19.30", "9" -> "19:30" / "09:00"; null if not a time. */
export function parseTime(raw: string): string | null {
  const digits = raw.replace(/[^0-9]/g, "");
  if (!digits || digits.length > 4) return null;
  const [h, m] = digits.length <= 2 ? [Number(digits), 0] : [Number(digits.slice(0, -2)), Number(digits.slice(-2))];
  return h < 24 && m < 60 ? `${pad(h)}:${pad(m)}` : null;
}

const DURATIONS = [15, 30, 60, 120, 180];

/** Option buttons that fill the row edge to edge, sized by their text; shared by the date, duration and reminder rows. */
export const optionGrid = "flex flex-wrap gap-1.5";
export function optionClass(active: boolean) {
  return cn(
    "h-8 flex-auto whitespace-nowrap rounded-lg border px-2 text-xs font-medium tabular-nums transition",
    active
      ? "border-stone-900 bg-stone-900 text-white dark:border-white dark:bg-white dark:text-stone-900"
      : "border-stone-200 bg-white text-stone-600 hover:border-stone-300 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300",
  );
}
export const fieldLabel = "mb-1.5 block text-sm font-medium";

/** 15 -> "15 мин", 60 -> "1 ч", 75 -> "1 ч 15 мин". */
export function durationLabel(minutes: number, t: (key: string, o?: Record<string, unknown>) => string) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return t("date.durMin", { count: m });
  return m ? t("date.durHM", { h, m }) : t("date.durH", { count: h });
}

/** "18:00" or "18:00–19:30" for a start and an optional length; with a locale, in that locale's clock (12 h in en). */
export function timeRange(start: Date, minutes?: number | null, locale?: string) {
  const hm = (d: Date) =>
    locale ? new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(d) : `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return minutes ? `${hm(start)}–${hm(new Date(start.getTime() + minutes * 60_000))}` : hm(start);
}

/**
 * Due date picker: quick presets, a small month view and hour | minute wheels; replaces the browser widget.
 * With onDurationChange it also offers a length, so the task fills a block in the day view.
 * Release screens pass their own presets, allow past days (work already done) and hide the time.
 */
export function DueDatePicker({
  value,
  onChange,
  duration,
  onDurationChange,
  presets: customPresets,
  allowPast = false,
  hideTime = false,
}: {
  value: Date;
  onChange: (d: Date) => void;
  duration?: number | null;
  onDurationChange?: (minutes: number | null) => void;
  presets?: { label: string; date: Date }[];
  allowPast?: boolean;
  hideTime?: boolean;
}) {
  const { t, i18n } = useTranslation();
  // Only one panel at a time keeps the dialog short.
  const [panel, setPanel] = useState<"date" | "time" | null>(null);
  const open = panel === "date";
  const [month, setMonth] = useState(() => new Date(value.getFullYear(), value.getMonth(), 1));
  const today = new Date();
  const time = `${pad(value.getHours())}:${pad(value.getMinutes())}`;

  const setDay = (day: Date) => {
    const d = new Date(day);
    d.setHours(value.getHours(), value.getMinutes(), 0, 0);
    onChange(d);
  };
  const preset = (d: Date) => {
    setDay(d);
    setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
  };
  const setTime = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    const d = new Date(value);
    d.setHours(h, m, 0, 0);
    onChange(d);
  };

  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  const cells = Math.ceil((offset + new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()) / 7) * 7;
  const days = Array.from({ length: cells }, (_, i) => new Date(month.getFullYear(), month.getMonth(), 1 - offset + i));
  const fmt = (o: Intl.DateTimeFormatOptions, d: Date) => new Intl.DateTimeFormat(i18n.language, o).format(d);
  const label = fmt({ weekday: "short", day: "numeric", month: "long" }, value);
  const presets =
    customPresets ??
    ([["date.today", 0], ["date.tomorrow", 1], ["date.in3days", 3], ["date.inWeek", 7]] as const).map(([key, n]) => {
      const date = new Date();
      date.setDate(date.getDate() + n);
      return { label: t(key), date };
    });

  return (
    <div>
      <div className={optionGrid}>
        {presets.map(({ label: text, date: d }) => (
          <button key={text} type="button" onClick={() => preset(d)} aria-pressed={isSameDay(d, value)} className={optionClass(isSameDay(d, value))}>
            {text}
          </button>
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={() => setPanel((p) => (p === "date" ? null : "date"))}
          aria-expanded={open}
          className="focus-ring flex flex-1 items-center gap-2 rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-left text-sm first-letter:uppercase hover:border-stone-400 dark:border-neutral-700 dark:bg-neutral-950"
        >
          <CalendarDays size={16} className="text-stone-400" />
          <span className="first-letter:uppercase">{label}</span>
        </button>
        {!hideTime && <button
          type="button"
          onClick={() => setPanel((p) => (p === "time" ? null : "time"))}
          aria-expanded={panel === "time"}
          aria-label={t("date.time")}
          className={cn(
            "focus-ring flex items-center gap-2 rounded-xl border bg-white px-3 py-2.5 text-sm tabular-nums transition dark:bg-neutral-950",
            panel === "time" ? "border-stone-900 dark:border-neutral-300" : "border-stone-300 hover:border-stone-400 dark:border-neutral-700",
          )}
        >
          <Clock3 size={16} className="text-stone-400" />
          {timeRange(value, duration)}
        </button>}
      </div>
      <AnimatePresence initial={false}>
        {panel === "time" && (
          <motion.div key="time" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <TimePanel value={time} onChange={setTime} onDone={() => setPanel(null)} />
          </motion.div>
        )}
        {open && (
          <motion.div key="date" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="mt-2 rounded-xl border border-stone-200 p-3 dark:border-neutral-800">
              <div className="mb-2 flex items-center justify-between">
                <button type="button" aria-label={t("calendar.prev")} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className="rounded-md p-1 hover:bg-stone-100 dark:hover:bg-neutral-800">
                  <ChevronLeft size={16} />
                </button>
                <span className="text-sm font-medium first-letter:uppercase">{fmt({ month: "long", year: "numeric" }, month)}</span>
                <button type="button" aria-label={t("calendar.next")} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className="rounded-md p-1 hover:bg-stone-100 dark:hover:bg-neutral-800">
                  <ChevronRight size={16} />
                </button>
              </div>
              <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
                {Array.from({ length: 7 }, (_, i) => (
                  <span key={i} className={cn("py-1 text-[10px] uppercase", i >= 5 ? "text-red-500/80" : "text-stone-400")}>
                    {fmt({ weekday: "short" }, new Date(2024, 0, 1 + i))}
                  </span>
                ))}
                {days.map((day) => {
                  const past = !allowPast && day < new Date(today.getFullYear(), today.getMonth(), today.getDate());
                  const selected = isSameDay(day, value);
                  return (
                    <button
                      key={day.toISOString()}
                      type="button"
                      disabled={past}
                      onClick={() => {
                        setDay(day);
                        setPanel(null);
                      }}
                      className={cn(
                        "h-8 rounded-lg tabular-nums transition disabled:opacity-25",
                        day.getMonth() !== month.getMonth() && "text-stone-400",
                        selected ? "bg-stone-900 font-semibold text-white dark:bg-white dark:text-stone-900" : "hover:bg-stone-100 dark:hover:bg-neutral-800",
                        !selected && isSameDay(day, today) && "font-semibold underline underline-offset-4",
                      )}
                    >
                      {day.getDate()}
                    </button>
                  );
                })}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {onDurationChange && (
        <div className="mt-4">
          <span className={fieldLabel}>{t("date.duration")}</span>
          <div className={optionGrid} role="group" aria-label={t("date.duration")}>
            {[null, ...DURATIONS, ...(duration && !DURATIONS.includes(duration) ? [duration] : [])].map((d) => (
              <button
                key={d ?? "none"}
                type="button"
                onClick={() => onDurationChange(d)}
                aria-pressed={(duration ?? null) === d}
                className={optionClass((duration ?? null) === d)}
              >
                {d === null ? t("date.noDuration") : durationLabel(d, t)}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);
const ROW = 36;

/** Quick times, a typed field ("1930" works) and two wheels, hours | minutes; every change applies at once. */
function TimePanel({ value, onChange, onDone }: { value: string; onChange: (hhmm: string) => void; onDone: () => void }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(value);
  const parsed = parseTime(draft);
  const [h, m] = value.split(":").map(Number);
  const set = (hh: number, mm: number) => {
    const v = `${pad(hh)}:${pad(mm)}`;
    setDraft(v);
    onChange(v);
  };
  return (
    <div className="mt-2 rounded-xl border border-stone-200 p-3 dark:border-neutral-800">
      <div className="flex items-center gap-2">
        <input
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            const v = parseTime(e.target.value);
            if (v) onChange(v);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (parsed) onDone();
            }
          }}
          onFocus={(e) => e.target.select()}
          inputMode="numeric"
          aria-label={t("date.typeTime")}
          placeholder={t("date.typeHint")}
          className={cn(
            "focus-ring w-28 rounded-lg border bg-white px-2.5 py-1.5 text-center text-sm tabular-nums dark:bg-neutral-950",
            draft && !parsed ? "border-red-400" : "border-stone-300 dark:border-neutral-700",
          )}
        />
        <button
          type="button"
          onClick={onDone}
          className="ml-auto rounded-lg px-2.5 py-1.5 text-sm font-medium text-stone-700 transition hover:bg-stone-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
        >
          {t("date.setTime")}
        </button>
      </div>
      <div className="mt-3 grid grid-cols-5 gap-1">
        {QUICK_TIMES.map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => {
              onChange(v);
              onDone();
            }}
            className={cn(
              "h-8 rounded-lg border text-sm tabular-nums transition",
              v === value ? "border-stone-900 bg-stone-900 font-semibold text-white dark:border-white dark:bg-white dark:text-stone-900" : "border-stone-200 hover:bg-stone-100 dark:border-neutral-700 dark:hover:bg-neutral-800",
            )}
          >
            {v}
          </button>
        ))}
      </div>
      <div className="relative mt-3 flex items-stretch justify-center gap-1">
        {/* Selection band behind the centre row of both wheels. */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 rounded-lg bg-stone-100 dark:bg-neutral-800" style={{ top: ROW * 2, height: ROW }} />
        <Wheel items={HOURS} value={h} onChange={(hh) => set(hh, m)} label={t("date.hours")} />
        <span aria-hidden className="relative z-10 self-center text-lg font-semibold text-stone-400">:</span>
        {/* Minutes step by 5; a typed odd minute (22:04) stays until this wheel is moved. */}
        <Wheel items={MINUTES} value={Math.round(m / 5) * 5 % 60} onChange={(mm) => set(h, mm)} label={t("date.minutes")} />
      </div>
    </div>
  );
}

/** Scroll-snapping column, five rows tall, with the value in the middle row; arrow keys step it. */
function Wheel({ items, value, onChange, label }: { items: number[]; value: number; onChange: (v: number) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef({ value, onChange });
  latest.current = { value, onChange };
  const mounted = useRef(false);
  const index = Math.max(0, items.indexOf(value));

  // Follow outside changes (typed time, quick chips); instant on open, smooth afterwards.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const top = index * ROW;
    if (Math.abs(el.scrollTop - top) > 2) el.scrollTo({ top, behavior: mounted.current ? "smooth" : "auto" });
    mounted.current = true;
  }, [index]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // A mouse notch scrolls ~100px (three rows); step one row per notch, trackpads by accumulated distance.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let acc = 0;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      // Mouse: ~100px per notch, one step each. Trackpad: small deltas, one step per row travelled.
      let steps = 0;
      if (Math.abs(dy) >= 50) steps = Math.sign(dy) * Math.max(1, Math.round(Math.abs(dy) / 100));
      else if (Math.abs((acc += dy)) >= ROW * 0.8) steps = Math.sign(acc);
      if (!steps) return;
      const { value: v, onChange: change } = latest.current;
      const next = items[(((Math.max(0, items.indexOf(v)) + steps) % items.length) + items.length) % items.length];
      // Fast notches arrive before React re-renders; step from the value just sent.
      latest.current = { ...latest.current, value: next };
      change(next);
      acc = 0;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [items]);

  const onScroll = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const el = ref.current;
      if (!el) return;
      const next = items[Math.min(items.length - 1, Math.max(0, Math.round(el.scrollTop / ROW)))];
      if (next !== latest.current.value) latest.current.onChange(next);
    }, 90);
  };
  const step = (by: number) => onChange(items[(index + by + items.length) % items.length]);

  return (
    <div
      ref={ref}
      role="spinbutton"
      tabIndex={0}
      aria-label={label}
      aria-valuenow={value}
      aria-valuetext={pad(value)}
      aria-valuemin={items[0]}
      aria-valuemax={items[items.length - 1]}
      onScroll={onScroll}
      onKeyDown={(e) => {
        const by = { ArrowUp: -1, ArrowDown: 1, PageUp: -3, PageDown: 3 }[e.key];
        if (by) {
          e.preventDefault();
          step(by);
        }
      }}
      className="focus-ring relative z-10 w-16 snap-y snap-mandatory overflow-y-auto overscroll-contain rounded-lg [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      style={{ height: ROW * 5, paddingBlock: ROW * 2 }}
    >
      {items.map((v) => (
        <div
          key={v}
          onClick={() => onChange(v)}
          className={cn(
            "flex cursor-pointer snap-center items-center justify-center tabular-nums transition-colors",
            v === value ? "text-xl font-semibold text-stone-900 dark:text-white" : "text-base text-stone-400 hover:text-stone-600 dark:text-neutral-500 dark:hover:text-neutral-300",
          )}
          style={{ height: ROW }}
        >
          {pad(v)}
        </div>
      ))}
    </div>
  );
}
