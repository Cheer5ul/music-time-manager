import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiBaseUrl, apiClient } from "./client";

export interface LearningVideo {
  id: string;
  title: string;
  url: string;
  /** Mirror (e.g. Rutube) for people who cannot open the main link. */
  backupUrl: string | null;
}
export interface LearningStep {
  id: string;
  title: string;
  description: string | null;
  videos: LearningVideo[];
}
export interface LearningSection {
  id: string;
  title: string;
  /** Picture version for a cache-busting URL; null: no picture. */
  avatarVersion: number | null;
  steps: LearningStep[];
}
export interface LearningCatalog {
  canEdit: boolean;
  sections: LearningSection[];
}
export type LearningLevel = "section" | "step" | "video";

const catalogKey = ["learning"] as const;
const editorsKey = ["learning", "editors"] as const;

export const useLearningQuery = () =>
  useQuery({
    queryKey: catalogKey,
    queryFn: async () => (await apiClient.get<LearningCatalog>("/learning")).data,
  });

function useLearningMutation<T>(fn: (body: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => queryClient.invalidateQueries({ queryKey: catalogKey }),
  });
}

/** parentId: the section for a new step, the step for a new video; none for a section. */
export const useAddLearningItemMutation = () =>
  useLearningMutation(({ level, parentId, ...body }: { level: LearningLevel; parentId?: string } & Record<string, unknown>) =>
    apiClient.post(
      level === "section" ? "/learning/sections" : level === "step" ? `/learning/sections/${parentId}/steps` : `/learning/steps/${parentId}/videos`,
      body,
    ),
  );

export const useUpdateLearningItemMutation = () =>
  useLearningMutation(({ level, id, ...body }: { level: LearningLevel; id: string } & Record<string, unknown>) =>
    apiClient.patch(`/learning/${level}s/${id}`, body),
  );

export const useDeleteLearningItemMutation = () =>
  useLearningMutation(({ level, id }: { level: LearningLevel; id: string }) => apiClient.delete(`/learning/${level}s/${id}`));

export function useReorderLearningMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ level, parentId, ids }: { level: LearningLevel; parentId?: string; ids: string[] }) =>
      apiClient.put(
        level === "section" ? "/learning/sections/order" : level === "step" ? `/learning/sections/${parentId}/steps/order` : `/learning/steps/${parentId}/videos/order`,
        { ids },
      ),
    // Move at once; the server answer only confirms it.
    onMutate: async ({ level, parentId, ids }) => {
      await queryClient.cancelQueries({ queryKey: catalogKey });
      const sort = <T extends { id: string }>(items: T[]) => ids.map((id) => items.find((i) => i.id === id)!).filter(Boolean);
      queryClient.setQueryData<LearningCatalog>(catalogKey, (old) =>
        !old
          ? old
          : {
              ...old,
              sections:
                level === "section"
                  ? sort(old.sections)
                  : old.sections.map((s) =>
                      level === "step"
                        ? s.id === parentId ? { ...s, steps: sort(s.steps) } : s
                        : { ...s, steps: s.steps.map((st) => (st.id === parentId ? { ...st, videos: sort(st.videos) } : st)) },
                    ),
            },
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: catalogKey }),
  });
}

export const sectionAvatarUrl = (id: string, version: number) => `${apiBaseUrl}/learning/sections/${id}/avatar?v=${version}`;

/** image: a square picture to upload; null removes the current one. */
export const useSectionAvatarMutation = () =>
  useLearningMutation(({ id, image }: { id: string; image: Blob | null }) => {
    if (!image) return apiClient.delete(`/learning/sections/${id}/avatar`);
    const form = new FormData();
    form.append("file", image, "cover.webp");
    return apiClient.put(`/learning/sections/${id}/avatar`, form);
  });

/** Site admin only: who else may edit the catalog. */
export const useLearningEditorsQuery = (enabled: boolean) =>
  useQuery({
    queryKey: editorsKey,
    queryFn: async () => (await apiClient.get<string[]>("/learning/editors")).data,
    enabled,
  });

export function useSetLearningEditorMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, canEdit }: { userId: string; canEdit: boolean }) =>
      apiClient.put(`/learning/editors/${userId}`, { canEdit }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["learning"] }),
  });
}
