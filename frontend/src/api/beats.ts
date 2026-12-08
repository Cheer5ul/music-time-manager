import axios from "axios";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "./client";
import { useGroupId } from "./hooks";
import { UploadError, type UploadStage, analyse, audioType, encodeMp3, keepAsIs, md5Base64, mp3Name } from "./tracks";
import type { Beat, BeatComment, Playback } from "../types";

const beatsKey = (g: string) => ["groups", g, "beats"] as const;
const base = (g: string) => `/groups/${g}/beats`;

export const NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;
export const MIN_BPM = 40;
export const MAX_BPM = 300;
/** The original may be a big WAV; it goes up compressed, within the feed's 60 MB so it can be shared as is. */
const MAX_SOURCE_MB = 150;
const MAX_UPLOAD_MB = 60;

export const useBeatsQuery = () => {
  const g = useGroupId();
  return useQuery({ queryKey: beatsKey(g), queryFn: async () => (await apiClient.get<Beat[]>(base(g))).data });
};

/** Kept outside the ["groups", …] keys: live events refresh those, and a fresh URL would restart the player. */
const playbackOptions = (g: string, beatId: string | undefined) => ({
  queryKey: ["beat-playback", beatId],
  queryFn: async () => (await apiClient.get<Playback>(`${base(g)}/${beatId}/playback`)).data,
  staleTime: 90 * 60_000,
  gcTime: 90 * 60_000,
});

export const useBeatPlaybackQuery = (beatId: string | undefined) => {
  const g = useGroupId();
  return useQuery({ ...playbackOptions(g, beatId), enabled: !!beatId, refetchOnWindowFocus: false });
};

/** For "download": the same cached URLs the player uses, fetched on demand. */
export function useFetchBeatPlayback() {
  const g = useGroupId();
  const queryClient = useQueryClient();
  return (beatId: string) => queryClient.fetchQuery(playbackOptions(g, beatId));
}

function useBeatMutation<T, R>(fn: (url: string, body: T) => Promise<R>) {
  const g = useGroupId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: T) => fn(base(g), body),
    onSettled: () => queryClient.invalidateQueries({ queryKey: beatsKey(g) }),
  });
}

export type BeatDetails = { title: string; bpm: number | null; key: string | null; comment: string | null; rework: boolean };

export const useUpdateBeatMutation = () =>
  useBeatMutation((url, { id, ...body }: BeatDetails & { id: string }) => apiClient.patch(`${url}/${id}`, body));

export const useDeleteBeatMutation = () => useBeatMutation((url, id: string) => apiClient.delete(`${url}/${id}`));

export const useTakeBeatMutation = () =>
  useBeatMutation((url, { id, take }: { id: string; take: boolean }) =>
    take ? apiClient.put(`${url}/${id}/take`) : apiClient.delete(`${url}/${id}/take`));

export function useShareBeatMutation() {
  const g = useGroupId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, text }: { id: string; text: string }) =>
      (await apiClient.post<{ id: string }>(`${base(g)}/${id}/share`, { text })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["feed"] }),
  });
}

/** Under the beats key: posting refreshes the list's counters, and live project events refresh the thread. */
const commentsKey = (g: string, beatId: string) => [...beatsKey(g), beatId, "comments"] as const;

export const useBeatCommentsQuery = (beatId: string) => {
  const g = useGroupId();
  return useQuery({
    queryKey: commentsKey(g, beatId),
    queryFn: async () => (await apiClient.get<BeatComment[]>(`${base(g)}/${beatId}/comments`)).data,
  });
};

export const useAddBeatCommentMutation = (beatId: string) =>
  useBeatMutation((url, text: string) => apiClient.post(`${url}/${beatId}/comments`, { text }));

export const useDeleteBeatCommentMutation = (beatId: string) =>
  useBeatMutation((url, commentId: string) => apiClient.delete(`${url}/${beatId}/comments/${commentId}`));

/** Reads the file, compresses it unless it already is a sane MP3/M4A, uploads it straight to storage, confirms it. */
export function useUploadBeatMutation() {
  const g = useGroupId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ file, details, onProgress }: {
      file: File;
      details: BeatDetails;
      onProgress: (stage: UploadStage, part: number) => void;
    }) => {
      const type = audioType(file);
      if (!type) throw new UploadError("type");
      if (file.size > MAX_SOURCE_MB * 1024 * 1024) throw new UploadError("size");

      onProgress("reading", 0);
      const wave = await analyse(file).catch(() => {
        throw new UploadError("decode");
      });
      // audio/mp3 is a non-standard name some systems give MP3s; storage and the feed know audio/mpeg.
      let body: Blob = file, fileName = file.name, contentType = type === "audio/mp3" ? "audio/mpeg" : type;
      if (!keepAsIs(type, file.size, wave.duration)) {
        onProgress("converting", 0);
        body = await encodeMp3(wave.channels, wave.sampleRate, (part) => onProgress("converting", part)).catch(() => {
          throw new UploadError("decode");
        });
        fileName = mp3Name(file.name);
        contentType = "audio/mpeg";
      }
      if (body.size > MAX_UPLOAD_MB * 1024 * 1024) throw new UploadError("size");

      const contentMd5 = await md5Base64(body);
      const ticket = (
        await apiClient.post<{ beatId: string; uploadUrl: string; contentType: string }>(base(g), {
          ...details,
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
          throw new UploadError("upload");
        });
      onProgress("saving", 1);
      await apiClient.post(`${base(g)}/${ticket.beatId}/complete`, { durationSeconds: wave.duration, peaks: wave.peaks });
      return ticket.beatId;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: beatsKey(g) }),
  });
}
