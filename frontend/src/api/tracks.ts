import axios from "axios";
import SparkMD5 from "spark-md5";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "./client";
import { useGroupId } from "./hooks";
import type { CommentKind, Playback, Track, TrackComment } from "../types";

const tracksKey = (g: string, r: string) => ["groups", g, "releases", r, "tracks"] as const;
const commentsKey = (g: string, r: string, t: string) => [...tracksKey(g, r), t, "comments"] as const;
const base = (g: string, r: string) => `/groups/${g}/releases/${r}/tracks`;

export const useTracksQuery = (releaseId: string) => {
  const g = useGroupId();
  return useQuery({
    queryKey: tracksKey(g, releaseId),
    queryFn: async () => (await apiClient.get<Track[]>(base(g, releaseId))).data,
  });
};

export const useTrackCommentsQuery = (releaseId: string, trackId: string) => {
  const g = useGroupId();
  return useQuery({
    queryKey: commentsKey(g, releaseId, trackId),
    queryFn: async () => (await apiClient.get<TrackComment[]>(`${base(g, releaseId)}/${trackId}/comments`)).data,
  });
};

/**
 * Signed URLs live 2 hours. Kept outside the ["groups", …] keys on purpose: live events refresh those,
 * and a fresh URL would restart the player mid-listen.
 */
export const usePlaybackQuery = (releaseId: string, trackId: string, versionId: string | undefined) => {
  const g = useGroupId();
  return useQuery({
    queryKey: ["track-playback", versionId],
    queryFn: async () =>
      (await apiClient.get<Playback>(`${base(g, releaseId)}/${trackId}/versions/${versionId}/playback`)).data,
    enabled: !!versionId,
    staleTime: 90 * 60_000,
    gcTime: 90 * 60_000,
    refetchOnWindowFocus: false,
  });
};

function useTrackMutation<T, R>(releaseId: string, fn: (url: string, body: T) => Promise<R>) {
  const g = useGroupId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: T) => fn(base(g, releaseId), body),
    // Comments live under the tracks key, so one invalidation refreshes both. ["me", "releases"] shows the counts.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: tracksKey(g, releaseId) }),
        queryClient.invalidateQueries({ queryKey: ["me", "releases"] }),
      ]),
  });
}

export const useCreateTrackMutation = (releaseId: string) =>
  useTrackMutation(releaseId, async (url, title: string) => (await apiClient.post<{ id: string }>(url, { title })).data);

export const useRenameTrackMutation = (releaseId: string) =>
  useTrackMutation(releaseId, (url, { trackId, title }: { trackId: string; title: string }) =>
    apiClient.patch(`${url}/${trackId}`, { title }));

export function useDeleteTrackMutation(releaseId: string) {
  const g = useGroupId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (trackId: string) => apiClient.delete(`${base(g, releaseId)}/${trackId}`),
    // Gone from the list at once: its player unmounts, so the live-event refresh does not refetch its comments (404).
    onMutate: (trackId) =>
      queryClient.setQueryData<Track[]>(tracksKey(g, releaseId), (old) => old?.filter((t) => t.id !== trackId)),
    // Skip the deleted track's own comments: refetching them only 404s.
    onSettled: (_, __, trackId) =>
      queryClient.invalidateQueries({ queryKey: tracksKey(g, releaseId), predicate: (q) => q.queryKey[5] !== trackId }),
  });
}

export const useDeleteVersionMutation = (releaseId: string) =>
  useTrackMutation(releaseId, (url, { trackId, versionId }: { trackId: string; versionId: string }) =>
    apiClient.delete(`${url}/${trackId}/versions/${versionId}`));

export const useAddCommentMutation = (releaseId: string, trackId: string) =>
  useTrackMutation(
    releaseId,
    async (url, body: { versionId: string; parentId?: string; kind?: CommentKind; startSeconds: number; endSeconds?: number | null; text: string }) =>
      (await apiClient.post<{ id: string }>(`${url}/${trackId}/comments`, body)).data,
  );

export const useUpdateCommentMutation = (releaseId: string, trackId: string) =>
  useTrackMutation(releaseId, (url, { id, ...body }: { id: string; text?: string; resolved?: boolean }) =>
    apiClient.patch(`${url}/${trackId}/comments/${id}`, body));

export const useDeleteCommentMutation = (releaseId: string, trackId: string) =>
  useTrackMutation(releaseId, (url, id: string) => apiClient.delete(`${url}/${trackId}/comments/${id}`));

// ---------- upload ----------

const TYPES: Record<string, string> = {
  wav: "audio/wav", mp3: "audio/mpeg", flac: "audio/flac", aif: "audio/aiff", aiff: "audio/aiff",
  m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg", opus: "audio/ogg",
};
export const ACCEPT = Object.keys(TYPES).map((e) => `.${e}`).join(",");
export const MAX_FILE_MB = 150;
const PEAK_COUNT = 2000;

/** Browsers leave the type empty for some formats (FLAC on Windows); the extension decides then. */
export const audioType = (file: File) =>
  file.type.startsWith("audio/") ? file.type : TYPES[file.name.split(".").pop()?.toLowerCase() ?? ""] ?? "";

/** Decoded audio, its duration and a compact waveform (max level per slice, 0..1), so playback never decodes. */
export async function analyse(file: File) {
  // 44.1 kHz: what MP3 encoders and every player handle; the decoder resamples anything else to it.
  const context = new AudioContext({ sampleRate: 44100 });
  try {
    const audio = await context.decodeAudioData(await file.arrayBuffer());
    const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
    const size = Math.max(1, Math.floor(audio.length / PEAK_COUNT));
    const peaks: number[] = [];
    for (let start = 0; start < audio.length; start += size) {
      let max = 0;
      const end = Math.min(start + size, audio.length);
      for (const data of channels)
        for (let i = start; i < end; i++) {
          const v = Math.abs(data[i]);
          if (v > max) max = v;
        }
      peaks.push(Math.round(Math.min(max, 1) * 1000) / 1000);
    }
    return { duration: audio.duration, peaks: peaks.slice(0, PEAK_COUNT), channels, sampleRate: audio.sampleRate };
  } finally {
    void context.close();
  }
}

/** MP3 at this rate sounds like the mix for review and takes ~10 MB per 5 minutes instead of 50+ for WAV. */
const MP3_KBPS = 256;
const MP3_KBPS_MONO = 160;

/**
 * Already-compressed files that every browser plays (MP3, AAC/M4A) at a sane bitrate go up untouched:
 * encoding them again only loses quality. Everything else (WAV, FLAC, AIFF, OGG, huge MP3s) becomes MP3.
 */
/** Base64 MD5 of the exact bytes: signed into the upload URL, so storage takes only this file. */
export async function md5Base64(body: Blob) {
  const hex = SparkMD5.ArrayBuffer.hash(await body.arrayBuffer());
  return btoa(String.fromCharCode(...hex.match(/../g)!.map((h) => parseInt(h, 16))));
}

export const keepAsIs = (contentType: string, sizeBytes: number, duration: number) =>
  /^audio\/(mpeg|mp3|mp4|x-m4a|aac)$/i.test(contentType) && (sizeBytes * 8) / duration / 1000 <= 330;

export function encodeMp3(channels: Float32Array[], sampleRate: number, onProgress: (part: number) => void) {
  // Stereo is enough to judge a mix; extra channels (rare surround stems) are dropped.
  const used = channels.slice(0, 2);
  return new Promise<Blob>((resolve, reject) => {
    const worker = new Worker(new URL("../mp3-worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ progress?: number; mp3?: Blob }>) => {
      if (e.data.mp3) {
        worker.terminate();
        resolve(e.data.mp3);
      } else if (e.data.progress !== undefined) onProgress(e.data.progress);
    };
    worker.onerror = (e) => {
      worker.terminate();
      reject(e);
    };
    // Copies, not transfers: the decoded buffers belong to the AudioBuffer and may be reused for peaks.
    worker.postMessage({ channels: used, sampleRate, kbps: used.length === 1 ? MP3_KBPS_MONO : MP3_KBPS });
  });
}

export const mp3Name = (name: string) => `${name.replace(/\.[^./\\]+$/, "")}.mp3`;

export type UploadStage = "reading" | "converting" | "uploading" | "saving";

export class UploadError extends Error {
  constructor(public readonly reason: "type" | "size" | "decode" | "upload") {
    super(reason);
  }
}

/** Reads the file, compresses it if needed, sends it straight to storage through a signed URL, then confirms it. */
export function useUploadVersionMutation(releaseId: string, trackId: string) {
  const g = useGroupId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ file, onProgress }: { file: File; onProgress: (stage: UploadStage, part: number) => void }) => {
      const type = audioType(file);
      if (!type) throw new UploadError("type");
      if (file.size > MAX_FILE_MB * 1024 * 1024) throw new UploadError("size");

      onProgress("reading", 0);
      const wave = await analyse(file).catch(() => {
        throw new UploadError("decode");
      });

      let body: Blob = file, fileName = file.name, contentType = type;
      if (!keepAsIs(type, file.size, wave.duration)) {
        onProgress("converting", 0);
        body = await encodeMp3(wave.channels, wave.sampleRate, (part) => onProgress("converting", part)).catch(() => {
          throw new UploadError("decode");
        });
        fileName = mp3Name(file.name);
        contentType = "audio/mpeg";
      }

      const contentMd5 = await md5Base64(body);
      const url = `${base(g, releaseId)}/${trackId}/versions`;
      const ticket = (
        await apiClient.post<{ versionId: string; uploadUrl: string; contentType: string }>(`${url}/upload-url`, {
          fileName,
          contentType,
          sizeBytes: body.size,
          contentMd5,
        })
      ).data;
      onProgress("uploading", 0);
      // Plain axios: the signed URL is storage, not our API, and must not get our cookies or headers.
      await axios
        .put(ticket.uploadUrl, body, {
          headers: { "Content-Type": ticket.contentType, "Content-MD5": contentMd5 },
          onUploadProgress: (e) => onProgress("uploading", e.total ? e.loaded / e.total : 0),
        })
        .catch(() => {
          // Storage answers without our error format (or not at all on a network drop).
          throw new UploadError("upload");
        });
      onProgress("saving", 1);
      await apiClient.post(`${url}/${ticket.versionId}/complete`, { durationSeconds: wave.duration, peaks: wave.peaks });
      return ticket.versionId;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: tracksKey(g, releaseId) }),
  });
}
