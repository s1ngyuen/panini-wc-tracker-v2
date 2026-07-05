export type CollectionMap = Record<string, number>;

// Returned by GET /api/collection?withVersions=1 -- internal to useCollection,
// carries the version needed for optimistic-concurrency PATCHes without
// changing the plain CollectionMap shape that Export/Import and other
// consumers of GET /api/collection depend on.
export type VersionedCollectionMap = Record<string, { count: number; version: number }>;

export interface TradeItem {
  cardId: string;
  count:  number;
}

export interface Trade {
  id:         string;
  trade_with: string | null;
  offering:   TradeItem[];
  requesting: TradeItem[];
  proposed:   boolean;
  version:    number;
  created_at: string; // ISO timestamp string
}
