import axios from "axios";
import { type InfiniteData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "./client";
import { MAX_FILE_MB, analyse, audioType, encodeMp3, keepAsIs, md5Base64, mp3Name } from "./tracks";
import type { FeedComment, FeedPage, FeedPost, MediaKind } from "../types";

const feedKey = ["feed"] as const;
const commentsKey = (postId: string) => ["feed", "comments", postId] as const;

export const useFeedQuery = () =>
  useInfiniteQuery({
    queryKey: feedKey,
    queryFn: async ({ pageParam }) =>
      (await apiClient.get<FeedPage>("/feed", { params: pageParam ? { before: pageParam } : undefined })).data,
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextBefore ?? null,
  });

/** Changes one post in every loaded page, so a like or a comment shows at once. */
function patchPost(data: InfiniteData<FeedPage> | undefined, id: string, patch: (p: FeedPost) => FeedPost | null) {
  if (!data) return data;
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      posts: page.posts.flatMap((p) => (p.id === id ? (patch(p) ?? []) : [p])),
    })),
  };
}

export function useLikeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, liked }: { id: string; liked: boolean }) =>
      liked ? apiClient.put(`/feed/posts/${id}/like`) : apiClient.delete(`/feed/posts/${id}/like`),
    onMutate: async ({ id, liked }) => {
      await queryClient.cancelQueries({ queryKey: feedKey });
      queryClient.setQueryData<InfiniteData<FeedPage>>(feedKey, (data) =>
        patchPost(data, id, (p) =>
          p.likedByMe === liked ? p : { ...p, likedByMe: liked, likes: p.likes + (liked ? 1 : -1) },
        ),
      );
    },
    onError: () => queryClient.invalidateQueries({ queryKey: feedKey }),
  });
}

export function useDeletePostMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.delete(`/feed/posts/${id}`),
    onSuccess: (_, id) =>
      queryClient.setQueryData<InfiniteData<FeedPage>>(feedKey, (data) => patchPost(data, id, () => null)),
  });
}

export const useFeedCommentsQuery = (postId: string) =>
  useQuery({
    queryKey: commentsKey(postId),
    queryFn: async () => (await apiClient.get<FeedComment[]>(`/feed/posts/${postId}/comments`)).data,
  });

export function useAddFeedCommentMutation(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (text: string) => apiClient.post(`/feed/posts/${postId}/comments`, { text }),
    onSuccess: () => {
      queryClient.setQueryData<InfiniteData<FeedPage>>(feedKey, (data) =>
        patchPost(data, postId, (p) => ({ ...p, comments: p.comments + 1 })),
      );
      return queryClient.invalidateQueries({ queryKey: commentsKey(postId) });
    },
  });
}

export function useDeleteFeedCommentMutation(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (commentId: string) => apiClient.delete(`/feed/posts/${postId}/comments/${commentId}`),
    onSuccess: () => {
      queryClient.setQueryData<InfiniteData<FeedPage>>(feedKey, (data) =>
        patchPost(data, postId, (p) => ({ ...p, comments: Math.max(0, p.comments - 1) })),
      );
      return queryClient.invalidateQueries({ queryKey: commentsKey(postId) });
    },
  });
}

// ---------- attachments ----------

export const MAX_MEDIA = 4;
const MAX_SIDE = 1600;
const MAX_VIDEO_MB = 200;
const MAX_VIDEO_SECONDS = 10 * 60;
const MAX_AUDIO_MB = 60;
const FEED_PEAKS = 160;
export const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];

export interface PreparedMedia {
  kind: MediaKind;
  blob: Blob;
  width: number;
  height: number;
  durationSeconds: number;
  peaks?: number[];
  fileName?: string;
  /** Object URL for the preview; revoke when the file is dropped. */
  preview: string;
}

/** What went wrong, for a message the user understands. */
export class MediaError extends Error {
  constructor(public readonly reason: "type" | "videoSize" | "videoLength" | "audioSize" | "unreadable") {
    super(reason);
  }
}

/** Shrinks a photo to 1600 px on the long side as WebP (JPEG where the browser cannot encode WebP). */
async function prepareImage(file: File): Promise<PreparedMedia> {
  // from-image: phone photos keep their EXIF rotation.
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw new MediaError("unreadable");
  });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const encode = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85));
  // Safari before 17 silently returns PNG for WebP: fall back to JPEG, which is smaller than PNG for photos.
  let blob = await encode("image/webp");
  if (blob?.type !== "image/webp") blob = await encode("image/jpeg");
  if (!blob) throw new MediaError("unreadable");
  return { kind: "Image", blob, width, height, durationSeconds: 0, preview: URL.createObjectURL(blob) };
}

/** Telegram-like: 720p, ~2 Mbit/s H.264, AAC 128 kbit/s, at most 30 fps. A phone minute drops from ~100 MB to ~15 MB. */
const VIDEO_SIDE = 1280;
const VIDEO_BPS = 2_000_000;
const AUDIO_BPS = 128_000;
const MAX_FPS = 30;
/** Already this light and small: sent as is, re-encoding would only lose quality. */
const KEEP_VIDEO_BPS = 2_600_000;
/** Even phones handle this as a source; the result must still fit the server's 200 MB. */
const MAX_SOURCE_VIDEO_MB = 2048;

/**
 * Compresses in the browser with WebCodecs (hardware encoder where there is one), so storage keeps small files.
 * Null when this browser cannot encode H.264 + AAC: then the original goes up if it fits the limit.
 */
async function compressVideo(file: Blob, width: number, height: number, onProgress: (part: number) => void) {
  // Loaded on demand: most visits never compress a video.
  const mb = await import("mediabunny");
  if (!(await mb.canEncodeVideo("avc")) || !(await mb.canEncodeAudio("aac"))) return null;
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  const video = await input.getPrimaryVideoTrack();
  if (!video) return null;
  const fps = (await video.computePacketStats(120)).averagePacketRate;
  const scale = Math.min(1, VIDEO_SIDE / Math.max(width, height));
  // H.264 wants even sides.
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);
  const size = { width: even(width), height: even(height) };
  const target = new mb.BufferTarget();
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target });
  const conversion = await mb.Conversion.init({
    input,
    output,
    tracks: "primary",
    video: {
      ...size,
      fit: "fill",
      codec: "avc",
      quality: new mb.Quality({ bitrate: VIDEO_BPS }),
      frameRate: Number.isFinite(fps) && fps > MAX_FPS + 1 ? MAX_FPS : undefined,
      // Bake phone rotation into the frames: the stored width and height are then what viewers see.
      allowTransformationMetadata: false,
      forceTranscode: true,
    },
    audio: { codec: "aac", quality: new mb.Quality({ bitrate: AUDIO_BPS }) },
    showWarnings: false,
  });
  if (!conversion.isValid) return null;
  conversion.onProgress = (part) => onProgress(part);
  await conversion.execute();
  return { blob: new Blob([target.buffer!], { type: "video/mp4" }), ...size };
}

/** Reads the video's frame size and length, then compresses it unless it is already a small MP4. */
async function prepareVideo(file: File, onProgress: (part: number) => void): Promise<PreparedMedia> {
  // Some browsers leave .mov without a type.
  const type = file.type || (/\.mov$/i.test(file.name) ? "video/quicktime" : "");
  if (!VIDEO_TYPES.includes(type)) throw new MediaError("type");
  if (file.size > MAX_SOURCE_VIDEO_MB * 1024 * 1024) throw new MediaError("videoSize");

  const mb = await import("mediabunny");
  const meta = await (async () => {
    const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
    const track = await input.getPrimaryVideoTrack();
    if (!track) return null;
    // Display size: after rotation, as people see it (a portrait phone video is taller than wide).
    return { width: track.displayWidth, height: track.displayHeight, duration: await input.computeDuration() };
  })().catch(() => null);
  if (!meta || !meta.width || !meta.height || !(meta.duration > 0)) throw new MediaError("unreadable");
  if (meta.duration > MAX_VIDEO_SECONDS) throw new MediaError("videoLength");

  let result = { blob: file as Blob, width: meta.width, height: meta.height };
  const light = type === "video/mp4" && Math.max(meta.width, meta.height) <= VIDEO_SIDE
    && (file.size * 8) / meta.duration <= KEEP_VIDEO_BPS;
  if (!light) {
    const compressed = await compressVideo(file, meta.width, meta.height, onProgress).catch(() => null);
    // A rare file the encoder chokes on still goes up as recorded, if it fits.
    if (compressed && compressed.blob.size < file.size) result = compressed;
  }
  if (result.blob.size > MAX_VIDEO_MB * 1024 * 1024) throw new MediaError("videoSize");
  if (result.blob.type !== "video/mp4" && result.blob.type !== type) result.blob = new Blob([result.blob], { type });
  return {
    kind: "Video",
    ...result,
    durationSeconds: meta.duration,
    preview: URL.createObjectURL(result.blob),
  };
}

/** Fewer bars for the compact feed player: the loudest value of each slice. */
export const shrinkPeaks = (peaks: number[], count: number) =>
  Array.from({ length: Math.min(count, peaks.length) }, (_, i) => {
    const from = Math.floor((i * peaks.length) / count);
    const to = Math.max(from + 1, Math.floor(((i + 1) * peaks.length) / count));
    return Math.max(...peaks.slice(from, to));
  });

/**
 * Loudness (RMS) per slice, scaled so the loudest is 1. Peak levels sit at the top for almost any mastered track
 * and draw a solid block; loudness shows the song's shape.
 */
function loudness(channels: Float32Array[], count: number) {
  const length = channels[0]?.length ?? 0;
  const slice = Math.max(1, Math.floor(length / count));
  // Every 16th sample is plenty for a bar height and keeps a long track fast.
  const step = 16;
  const values = Array.from({ length: Math.min(count, length) }, (_, i) => {
    let sum = 0;
    let n = 0;
    for (const data of channels)
      for (let j = i * slice; j < Math.min((i + 1) * slice, length); j += step) {
        sum += data[j] * data[j];
        n++;
      }
    return n ? Math.sqrt(sum / n) : 0;
  });
  const max = Math.max(...values, 1e-6);
  return values.map((v) => Math.round((v / max) * 1000) / 1000);
}

/** Same pipeline as track versions: decode for the waveform, compress to MP3 unless it already is a sane MP3/M4A. */
async function prepareAudio(file: File, onProgress: (part: number) => void): Promise<PreparedMedia> {
  let type = audioType(file);
  if (!type) throw new MediaError("type");
  if (file.size > MAX_FILE_MB * 1024 * 1024) throw new MediaError("audioSize");
  const wave = await analyse(file).catch(() => {
    throw new MediaError("unreadable");
  });
  if (type === "audio/mp3") type = "audio/mpeg";
  let blob: Blob = file;
  let fileName = file.name;
  if (!keepAsIs(type, file.size, wave.duration) || !/^audio\/(mpeg|mp4|x-m4a|aac)$/i.test(type)) {
    blob = await encodeMp3(wave.channels, wave.sampleRate, onProgress).catch(() => {
      throw new MediaError("unreadable");
    });
    fileName = mp3Name(file.name);
    type = "audio/mpeg";
  }
  if (blob.type !== type) blob = new Blob([blob], { type });
  if (blob.size > MAX_AUDIO_MB * 1024 * 1024) throw new MediaError("audioSize");
  return {
    kind: "Audio",
    blob,
    width: 0,
    height: 0,
    durationSeconds: wave.duration,
    peaks: loudness(wave.channels, FEED_PEAKS),
    fileName,
    preview: URL.createObjectURL(blob),
  };
}

export function prepareMedia(file: File, onProgress: (part: number) => void): Promise<PreparedMedia> {
  if (file.type.startsWith("image/")) return prepareImage(file);
  if (file.type.startsWith("video/") || /\.mov$/i.test(file.name)) return prepareVideo(file, onProgress);
  return prepareAudio(file, onProgress);
}

interface Ticket {
  mediaId: string;
  uploadUrl: string;
  contentType: string;
}

/** Text-only posts appear at once; with files: ask for URLs, upload each straight to storage, then publish. */
export function useCreatePostMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ text, media, onProgress }: { text: string; media: PreparedMedia[]; onProgress: (part: number) => void }) => {
      const declared = await Promise.all(
        media.map(async (m) => ({
          kind: m.kind,
          contentType: m.blob.type,
          sizeBytes: m.blob.size,
          contentMd5: await md5Base64(m.blob),
          width: m.width,
          height: m.height,
          durationSeconds: m.durationSeconds,
          peaks: m.peaks,
          fileName: m.fileName,
        })),
      );
      const created = (await apiClient.post<{ id: string; uploads: Ticket[] }>("/feed/posts", { text, media: declared })).data;
      if (!created.uploads.length) return created.id;
      const total = media.reduce((sum, m) => sum + m.blob.size, 0);
      const loaded = media.map(() => 0);
      // Plain axios: the signed URLs are storage, not our API, and must not get our cookies or headers.
      await Promise.all(
        created.uploads.map((ticket, i) =>
          axios.put(ticket.uploadUrl, media[i].blob, {
            headers: { "Content-Type": ticket.contentType, "Content-MD5": declared[i].contentMd5 },
            onUploadProgress: (e) => {
              loaded[i] = e.loaded;
              onProgress(loaded.reduce((a, b) => a + b, 0) / total);
            },
          }),
        ),
      );
      await apiClient.post(`/feed/posts/${created.id}/publish`);
      return created.id;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: feedKey }),
  });
}

const seen = new Map<string, { url: string; at: number }>();

/**
 * Every feed refetch signs fresh URLs; reusing the first one (valid 2 h) keeps the browser cache, stops photos
 * from blinking and a playing video or song from restarting on each refresh.
 */
export function stableMediaUrl(mediaId: string, url: string) {
  const known = seen.get(mediaId);
  if (known && Date.now() - known.at < 90 * 60_000) return known.url;
  seen.set(mediaId, { url, at: Date.now() });
  return url;
}
