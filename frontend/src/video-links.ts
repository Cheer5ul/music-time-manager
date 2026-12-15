/** What the page can do with a lesson link: embed it, show a thumbnail, name the site. */
export interface VideoEmbed {
  host: "YouTube" | "Rutube" | "VK";
  /** Player address; autoplay because the player loads only after a click on the preview. */
  embedUrl: string;
  thumbnail: string | null;
}

/** null: not a link the page can embed (the server accepts only these sites, so this is rare). */
export function parseVideoUrl(raw: string): VideoEmbed | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, "");

  if (host === "youtu.be" || host === "youtube.com" || host === "youtube-nocookie.com") {
    const id =
      host === "youtu.be"
        ? url.pathname.slice(1).split("/")[0]
        : url.searchParams.get("v") ?? url.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/)?.[1];
    if (!id || !/^[\w-]{6,20}$/.test(id)) return null;
    const start = parseStart(url.searchParams.get("t") ?? url.searchParams.get("start"));
    return {
      host: "YouTube",
      // nocookie: no tracking cookies until the viewer presses play.
      embedUrl: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0${start ? `&start=${start}` : ""}`,
      thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    };
  }

  if (host === "rutube.ru") {
    const id = url.pathname.match(/^\/(?:video|play\/embed|shorts)\/(?:private\/)?([\da-f]{32})/i)?.[1];
    if (!id) return null;
    const key = url.searchParams.get("p");
    const start = parseStart(url.searchParams.get("t"));
    const query = new URLSearchParams({ autoplay: "1", ...(key && { p: key }), ...(start && { t: String(start) }) });
    return { host: "Rutube", embedUrl: `https://rutube.ru/play/embed/${id}?${query}`, thumbnail: null };
  }

  if (host === "vk.com" || host === "vkvideo.ru" || host.endsWith(".vk.com")) {
    // vk.com/video-1_2, vkvideo.ru/video-1_2, vk.com/wall?z=video-1_2, video_ext.php?oid=-1&id=2
    const match = `${url.pathname}${url.search}`.match(/video(-?\d+)_(\d+)/);
    const oid = match?.[1] ?? url.searchParams.get("oid");
    const id = match?.[2] ?? url.searchParams.get("id");
    if (!oid || !id || !/^-?\d+$/.test(oid) || !/^\d+$/.test(id)) return null;
    const hash = url.searchParams.get("hash");
    return {
      host: "VK",
      embedUrl: `https://vkvideo.ru/video_ext.php?oid=${oid}&id=${id}&hd=2&autoplay=1${hash ? `&hash=${encodeURIComponent(hash)}` : ""}`,
      thumbnail: null,
    };
  }
  return null;
}

/** "90", "90s", "1m30s", "1h2m3s" into seconds. */
function parseStart(value: string | null): number {
  if (!value) return 0;
  if (/^\d+$/.test(value)) return Number(value);
  const parts = value.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  return parts ? Number(parts[1] ?? 0) * 3600 + Number(parts[2] ?? 0) * 60 + Number(parts[3] ?? 0) : 0;
}
