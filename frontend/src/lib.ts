import { Capacitor } from "@capacitor/core";
import { apiBaseUrl } from "./api/client";
import i18n from "i18next";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** A phone or tablet: popups there open without the keyboard, which would resize the screen mid-animation. */
export const isTouch = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));
export const pageMotion = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0 },
  transition: { duration: 0.2 },
};
export const formatDate = (date: string) =>
  new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long" }).format(
    new Date(date),
  );
/** "Сегодня, 18:00", "Завтра, 10:00", "Пт, 12 дек., 22:04"; the year only when it is not this year. */
export const dueLabel = (date: string, lang = i18n.language) => {
  const d = new Date(date);
  const now = new Date();
  const time = new Intl.DateTimeFormat(lang, { hour: "2-digit", minute: "2-digit" }).format(d);
  const days = Math.round((startOfDay(d) - startOfDay(now)) / 86_400_000);
  if (Math.abs(days) <= 1) {
    const word = new Intl.RelativeTimeFormat(lang, { numeric: "auto" }).format(days, "day");
    return `${word.charAt(0).toUpperCase()}${word.slice(1)}, ${time}`;
  }
  const day = new Intl.DateTimeFormat(lang, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: d.getFullYear() === now.getFullYear() ? undefined : "numeric",
  }).format(d);
  return `${day.charAt(0).toUpperCase()}${day.slice(1)}, ${time}`;
};
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** Stable hue per id: projects and people keep their color everywhere. */
export const hueFor = (id: string) =>
  Array.from(id).reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 360, 7);
// Muted, solid colors: calm next to text, still easy to tell apart.
export const gradientFor = (id: string) => `hsl(${hueFor(id)} 32% 48%)`;
export const colorFor = (id: string) => `hsl(${hueFor(id)} 45% 52%)`;
export const initials = (name: string) => {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
};
export const isSameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** Latest signed APK (GitHub Release from .github/workflows/android-apk.yml), served by our API: a github.com link
 * is taken over by the GitHub app on phones that have it, and the download then hangs at 100%. */
export const androidApkUrl = `${apiBaseUrl}/app/android.apk`;
/** The APK is only useful in an Android browser: not inside the app itself, not on a computer or an iPhone. */
export const offerAndroidApp =
  typeof window !== "undefined" && !Capacitor.isNativePlatform() && /Android/.test(navigator.userAgent);

/** Square-crops and shrinks a photo in the browser: uploads stay ~30 KB. */
export async function toAvatarBlob(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  canvas.getContext("2d")!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 256, 256);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("encode"))), "image/webp", 0.86),
  );
}
