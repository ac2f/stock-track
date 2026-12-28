import { useCallback, useSyncExternalStore } from 'react';
import { notifyManager, useQueryClient } from '@tanstack/react-query';
import { isFailedQuery } from '../lib/failedQueries';

/** Ekrandaki sorgulardan yüklenemeyen var mı, ve onları yeniden isteyen işlev. */
export function useFailedQueries(): { failed: boolean; retry: () => void } {
  const qc = useQueryClient();
  const cache = qc.getQueryCache();
  const failed = useSyncExternalStore(
    useCallback((onChange) => cache.subscribe(notifyManager.batchCalls(onChange)), [cache]),
    () => cache.getAll().some(isFailedQuery),
    () => false,
  );
  const retry = useCallback(() => void qc.refetchQueries({ predicate: isFailedQuery }), [qc]);
  return { failed, retry };
}
