import { useResearchStore } from '@/stores/research.store';
import { useValidateStore } from '@/stores/validate.store';
import { useWorkspaceStore } from '@/stores/workspace.store';
import { clearPlans } from '@/services/storage.service';

const OWNER_KEY = 'ideapick:owner';

function clearLocalUserData(): void {
  useWorkspaceStore.setState(useWorkspaceStore.getInitialState(), true);
  useValidateStore.setState(useValidateStore.getInitialState(), true);
  useResearchStore.setState(useResearchStore.getInitialState(), true);
  clearPlans();
}

// Browser-persisted workspaces and validations are not keyed by user, so they
// must be dropped whenever the account using this browser changes. Data made
// as a guest (no owner yet) is kept so it carries into the first sign-in.
export function syncLocalDataOwner(userId: string | null): void {
  const owner = localStorage.getItem(OWNER_KEY);

  if (!userId) {
    if (owner) {
      clearLocalUserData();
      localStorage.removeItem(OWNER_KEY);
    }
    return;
  }

  if (owner && owner !== userId) clearLocalUserData();
  localStorage.setItem(OWNER_KEY, userId);
}
