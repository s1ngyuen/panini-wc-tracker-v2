import useSWR from 'swr';
import { useToast } from '@/hooks/useToast';
import type { CollectionMap, VersionedCollectionMap } from '@/types';

// Cache key stays the plain '/api/collection' string so useMigration's
// global mutate('/api/collection') keeps working -- only the fetcher
// actually requests the richer, version-carrying response.
const KEY = '/api/collection';

async function fetcher(): Promise<VersionedCollectionMap> {
  const res = await fetch('/api/collection?withVersions=1');
  if (!res.ok) throw new Error(`GET /api/collection failed: ${res.status}`);
  return res.json();
}

export function useCollection() {
  const { data, isLoading, mutate } = useSWR<VersionedCollectionMap>(KEY, fetcher, {
    revalidateOnFocus: false,
  });

  const { show: showToast } = useToast();

  // Plain { cardId: count } view for every existing consumer -- unchanged shape.
  const collection: CollectionMap = {};
  for (const [cardId, entry] of Object.entries(data ?? {})) {
    collection[cardId] = entry.count;
  }

  function versionOf(cardId: string): number {
    return data?.[cardId]?.version ?? 0;
  }

  /**
   * Patch the API with a new count for a card, applying an optimistic update
   * to the SWR cache beforehand.  On failure the cache is rolled back.
   */
  async function patchCard(cardId: string, newCount: number): Promise<void> {
    const previous = data ?? {};
    const expectedVersion = versionOf(cardId);

    // 1. Optimistic update — do not revalidate yet
    const optimistic: VersionedCollectionMap = { ...previous };
    if (newCount <= 0) {
      delete optimistic[cardId];
    } else {
      optimistic[cardId] = { count: newCount, version: expectedVersion };
    }
    await mutate(optimistic, false);

    // 2. Fire the PATCH request
    try {
      const res = await fetch('/api/collection', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cardId, count: newCount, expectedVersion }),
      });
      if (res.status === 409) {
        console.warn(`[useCollection] patchCard conflict for ${cardId} — refetching`);
        await mutate();
        showToast('This card changed elsewhere — refreshed', 'info');
        return;
      }
      if (!res.ok) {
        const body = await res.text().catch(() => '<unreadable body>');
        throw new Error(`PATCH /api/collection failed: ${res.status} ${body}`);
      }
    } catch (err) {
      // 3. Roll back on failure
      console.error('[useCollection] patchCard failed:', err);
      await mutate(previous, false);
      showToast('Failed to save', 'error');
      return;
    }

    // 4. Revalidate to sync with server truth
    await mutate();
  }

  /**
   * Increment a card's count by 1.
   */
  async function addCard(cardId: string): Promise<void> {
    const current = collection[cardId] ?? 0;
    await patchCard(cardId, current + 1);
  }

  /**
   * Add multiple cards in one shot: single optimistic update, parallel PATCHes,
   * one revalidation. Avoids SWR cache races that happen when calling addCard
   * in a loop (each individual revalidate can overwrite the next card's optimistic).
   */
  async function batchAddCards(cardIds: string[]): Promise<{ failed: number }> {
    const previous = data ?? {};

    // Compute final counts (handles duplicates in the batch)
    const updates: VersionedCollectionMap = {};
    for (const cardId of cardIds) {
      const base = updates[cardId]?.count ?? collection[cardId] ?? 0;
      updates[cardId] = { count: base + 1, version: versionOf(cardId) };
    }

    // Single optimistic update
    await mutate({ ...previous, ...updates }, false);

    // All PATCHes in parallel
    let failed = 0;
    await Promise.all(
      Object.entries(updates).map(async ([cardId, { count, version }]) => {
        try {
          const res = await fetch('/api/collection', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cardId, count, expectedVersion: version }),
          });
          if (res.status === 409) {
            console.warn(`[useCollection] batchAddCards conflict for ${cardId}`);
            failed++;
            return;
          }
          if (!res.ok) {
            const body = await res.text().catch(() => '<unreadable body>');
            console.error(`[useCollection] batchAddCards PATCH failed for ${cardId}: ${res.status} ${body}`);
            failed++;
          }
        } catch (err) {
          console.error(`[useCollection] batchAddCards PATCH threw for ${cardId}:`, err);
          failed++;
        }
      })
    );

    if (failed > 0) {
      showToast(`${failed} card(s) failed to save`, 'error');
    }

    // Single revalidation to sync with server truth
    await mutate();

    return { failed };
  }

  /**
   * Decrement a card's count by `qty` (defaults to 1), floored at 0 (which
   * removes the key from the collection entirely).
   */
  async function removeCard(cardId: string, qty: number = 1): Promise<void> {
    const current = collection[cardId] ?? 0;
    const next = Math.max(0, current - qty);
    await patchCard(cardId, next);
  }

  /**
   * Set a card's count to an explicit value.  Passing 0 removes the card.
   */
  async function setCardCount(cardId: string, count: number): Promise<void> {
    await patchCard(cardId, count);
  }

  return {
    collection,
    isLoading,
    addCard,
    batchAddCards,
    removeCard,
    setCardCount,
    mutate,
  };
}
