'use client';

import { useEffect, useRef } from 'react';
import { useWorkspace, useUpsertWorkspace } from '@/hooks/use-workspaces';
import { useWorkspaceStore } from '@/stores/workspace.store';
import type { Idea } from '@/types';
import type { WorkspaceSnapshot } from '@/types/workspace.types';

// Keeps workspace tasks and content synced with the DB.
// On mount: loads from DB and hydrates the store if local state is empty.
// On changes: debounced upsert via Zustand subscription so the effect body is cleanup-only.
export function useWorkspaceSync(
  ideaId: string,
  idea: Idea | null,
  userId: string | undefined
) {
  const { data: remote } = useWorkspace(userId, ideaId);
  const { mutate: upsertWorkspace } = useUpsertWorkspace(userId);
  const hydrateWorkspace = useWorkspaceStore((s) => s.hydrateWorkspace);

  const readyToSaveRef = useRef(false);
  const hydratingRef = useRef(false);
  const editedBeforeLoadRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSaveRef = useRef<Parameters<typeof upsertWorkspace>[0] | null>(null);
  const prevSnapshotRef = useRef<WorkspaceSnapshot>({
    tasks: undefined,
    content: undefined,
    title: undefined,
  });

  // Resolve the first DB load before any autosave.
  useEffect(() => {
    if (!userId || !idea || readyToSaveRef.current) return;
    if (remote === undefined) return;

    const s = useWorkspaceStore.getState();
    const rawTasks = s.todos[ideaId];
    const rawContent = s.contentItems[ideaId];

    // Zustand notifies subscribers synchronously, so the flag covers exactly the
    // hydration write and never swallows a later user edit.
    const hydrateWithoutSave = (...args: Parameters<typeof hydrateWorkspace>) => {
      hydratingRef.current = true;
      try {
        hydrateWorkspace(...args);
      } finally {
        hydratingRef.current = false;
      }
    };

    // The DB copy wins so a stale local copy on another device can't overwrite it,
    // unless the user already edited this workspace while the fetch was pending.
    if (remote) {
      readyToSaveRef.current = true;
      if (editedBeforeLoadRef.current) {
        upsertWorkspace({
          slug: ideaId,
          title: s.workspaceTitles[ideaId] ?? remote.title,
          idea,
          tasks: rawTasks ?? [],
          content: rawContent ?? [],
        });
        return;
      }
      hydrateWithoutSave(
        ideaId,
        remote.tasks_json,
        remote.content_json,
        remote.idea_json,
        remote.title
      );
      return;
    }

    // No DB row yet — create it and hydrate the store so refs stabilise.
    const tasks = rawTasks ?? [];
    const content = rawContent ?? [];
    readyToSaveRef.current = true;
    hydrateWithoutSave(ideaId, tasks, content, idea);
    upsertWorkspace({ slug: ideaId, title: idea.title, idea, tasks, content });
  }, [userId, idea, remote, ideaId, hydrateWorkspace, upsertWorkspace]);

  // Debounced save on workspace changes — effect is cleanup-only (subscribe/unsubscribe).
  useEffect(() => {
    if (!userId || !idea) return;
    const initial = useWorkspaceStore.getState();
    prevSnapshotRef.current = {
      tasks: initial.todos[ideaId],
      content: initial.contentItems[ideaId],
      title: initial.workspaceTitles[ideaId],
    };

    const unsubscribe = useWorkspaceStore.subscribe(() => {
      if (hydratingRef.current) return;
      const s = useWorkspaceStore.getState();
      const tasks = s.todos[ideaId];
      const content = s.contentItems[ideaId];
      const title = s.workspaceTitles[ideaId];

      const prev = prevSnapshotRef.current;
      if (tasks === prev.tasks && content === prev.content && title === prev.title) return;
      prevSnapshotRef.current = { tasks, content, title };

      if (!readyToSaveRef.current) {
        if (tasks !== prev.tasks || content !== prev.content) {
          editedBeforeLoadRef.current = true;
        }
        return;
      }

      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      pendingSaveRef.current = {
        slug: ideaId,
        title: title ?? idea.title,
        idea,
        tasks: tasks ?? [],
        content: content ?? [],
      };
      saveTimerRef.current = setTimeout(flushPendingSave, 800);
    });

    function flushPendingSave() {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      const pending = pendingSaveRef.current;
      pendingSaveRef.current = null;
      if (pending) upsertWorkspace(pending);
    }

    // Leaving within the debounce window must still save the last edit.
    return () => {
      unsubscribe();
      flushPendingSave();
    };
  }, [userId, ideaId, idea, upsertWorkspace]);
}
