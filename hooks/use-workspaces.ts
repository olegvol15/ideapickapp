'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  listWorkspacesFromDB,
  loadWorkspaceFromDB,
  upsertWorkspaceToDB,
  deleteWorkspaceFromDB,
  renameWorkspaceInDB,
  type WorkspaceRow,
} from '@/services/db/workspace.db';
import { workspaceKeys } from '@/lib/api-keys';
import type { Idea } from '@/types';
import type { WorkspaceTask, ContentItem } from '@/types/workspace.types';

export function useWorkspaces(userId: string | undefined) {
  return useQuery({
    queryKey: workspaceKeys.all(userId),
    queryFn: () => listWorkspacesFromDB(userId!),
    enabled: !!userId,
    staleTime: 0,
  });
}

export function useWorkspace(
  userId: string | undefined,
  slug: string | undefined
) {
  return useQuery({
    queryKey: workspaceKeys.bySlug(userId!, slug!),
    queryFn: () => loadWorkspaceFromDB(userId!, slug!),
    enabled: !!userId && !!slug,
    staleTime: 0,
  });
}

export function useUpsertWorkspace(userId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: {
      slug: string;
      title: string;
      idea: Idea;
      tasks: WorkspaceTask[];
      content: ContentItem[];
    }) => {
      if (!userId) return Promise.resolve();
      return upsertWorkspaceToDB({ userId, ...params });
    },
    // Reopening the workspace before this save lands must hydrate from the new
    // values, not the cached pre-save row.
    onMutate: (vars) => {
      if (!userId) return;
      queryClient.setQueryData<WorkspaceRow | null>(
        workspaceKeys.bySlug(userId, vars.slug),
        (row) =>
          row && {
            ...row,
            title: vars.title,
            idea_json: vars.idea,
            tasks_json: vars.tasks,
            content_json: vars.content,
          }
      );
    },
    onSuccess: (_data, vars) => {
      if (!userId) return;
      queryClient.invalidateQueries({ queryKey: workspaceKeys.all(userId) });
      queryClient.invalidateQueries({
        queryKey: workspaceKeys.bySlug(userId, vars.slug),
      });
    },
  });
}

export function useRenameWorkspace(userId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ slug, title }: { slug: string; title: string }) => {
      if (!userId) return Promise.resolve();
      return renameWorkspaceInDB(userId, slug, title);
    },
    // The workspace page hydrates from this cached row, so it must carry the new
    // title before the rename's refetch arrives.
    onMutate: ({ slug, title }) => {
      if (!userId) return;
      queryClient.setQueryData<WorkspaceRow | null>(
        workspaceKeys.bySlug(userId, slug),
        (row) => row && { ...row, title }
      );
    },
    onSuccess: () => {
      if (userId)
        queryClient.invalidateQueries({ queryKey: workspaceKeys.all(userId) });
    },
  });
}

export function useDeleteWorkspace(userId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (slug: string) => {
      if (!userId) return Promise.resolve();
      return deleteWorkspaceFromDB(userId, slug);
    },
    onSuccess: () => {
      if (userId)
        queryClient.invalidateQueries({ queryKey: workspaceKeys.all(userId) });
    },
  });
}
