import { NextRequest, NextResponse } from 'next/server';
export const dynamic = 'force-dynamic';
import { eq, and, sql, count } from 'drizzle-orm';
import { auth } from '@/auth';
import { getDb } from '@/db';
import { card_counts } from '@/db/schema';
import type { CollectionMap, VersionedCollectionMap } from '@/types';

// ── GET /api/collection ───────────────────────────────────────────────────────
// Returns the user's full collection as a flat map: { [cardId]: count }
// (Export/Import and other consumers depend on this exact shape.)
// Pass ?withVersions=1 to get { [cardId]: { count, version } } instead --
// used internally by useCollection for optimistic-concurrency PATCHes.
export async function GET(req: NextRequest): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const userId = session.user.id;

  const withVersions = req.nextUrl.searchParams.get('withVersions') === '1';

  const rows = await getDb()
    .select({ card_id: card_counts.card_id, count: card_counts.count, version: card_counts.version })
    .from(card_counts)
    .where(eq(card_counts.user_id, userId));

  if (withVersions) {
    const versioned: VersionedCollectionMap = {};
    for (const row of rows) {
      versioned[row.card_id] = { count: row.count, version: row.version };
    }
    return NextResponse.json(versioned);
  }

  const collection: CollectionMap = {};
  for (const row of rows) {
    collection[row.card_id] = row.count;
  }

  return NextResponse.json(collection);
}

// ── PATCH /api/collection ─────────────────────────────────────────────────────
// Upserts a single card count, or deletes the row when count <= 0.
// Body: { cardId: string; count: number; expectedVersion?: number }
//
// When expectedVersion is provided, the write only applies if the row's
// current version still matches -- if another request changed it first,
// zero rows are affected and we return 409 so the client can refetch and
// retry instead of silently overwriting a concurrent change.
export async function PATCH(req: NextRequest): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const userId = session.user.id;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  if (
    typeof body !== 'object' ||
    body === null ||
    typeof (body as Record<string, unknown>).cardId !== 'string' ||
    typeof (body as Record<string, unknown>).count  !== 'number'
  ) {
    return NextResponse.json(
      { error: 'Body must be { cardId: string; count: number }' },
      { status: 400 },
    );
  }

  const { cardId, count: newCount, expectedVersion } = body as {
    cardId: string;
    count: number;
    expectedVersion?: number;
  };

  if (newCount <= 0) {
    const conditions = [eq(card_counts.user_id, userId), eq(card_counts.card_id, cardId)];
    if (expectedVersion !== undefined) {
      conditions.push(eq(card_counts.version, expectedVersion));
    }
    const deleted = await getDb()
      .delete(card_counts)
      .where(and(...conditions))
      .returning({ id: card_counts.id });

    if (expectedVersion !== undefined && deleted.length === 0) {
      return NextResponse.json(
        { error: 'conflict', message: 'Card was modified by another request' },
        { status: 409 },
      );
    }
    return NextResponse.json({ cardId, count: 0, version: 0 });
  }

  const [updated] = await getDb()
    .insert(card_counts)
    .values({ user_id: userId, card_id: cardId, count: newCount, version: 0 })
    .onConflictDoUpdate({
      target: [card_counts.user_id, card_counts.card_id],
      set: {
        count:      newCount,
        version:    sql`${card_counts.version} + 1`,
        updated_at: sql`now()`,
      },
      setWhere: expectedVersion !== undefined
        ? eq(card_counts.version, expectedVersion)
        : undefined,
    })
    .returning({ count: card_counts.count, version: card_counts.version });

  if (expectedVersion !== undefined && !updated) {
    return NextResponse.json(
      { error: 'conflict', message: 'Card was modified by another request' },
      { status: 409 },
    );
  }

  return NextResponse.json({ cardId, count: updated?.count ?? newCount, version: updated?.version ?? 0 });
}

// ── POST /api/collection ──────────────────────────────────────────────────────
// Bulk import from localStorage migration. One-time only — guarded by a 409
// if the user already has data in card_counts.
// Body: { collection: { [cardId: string]: number } }
export async function POST(req: NextRequest): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const userId = session.user.id;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  if (
    typeof body !== 'object' ||
    body === null ||
    typeof (body as Record<string, unknown>).collection !== 'object' ||
    (body as Record<string, unknown>).collection === null
  ) {
    return NextResponse.json(
      { error: 'Body must be { collection: { [cardId: string]: number } }' },
      { status: 400 },
    );
  }

  const collection = (body as { collection: CollectionMap }).collection;

  // 409 guard: reject if the user already has any card data
  const [{ value: existing }] = await getDb()
    .select({ value: count() })
    .from(card_counts)
    .where(eq(card_counts.user_id, userId));

  if (existing > 0) {
    return NextResponse.json(
      { error: 'Collection already exists — use PATCH to update individual cards.' },
      { status: 409 },
    );
  }

  // Build insert rows, skipping cards with count <= 0
  const rows = Object.entries(collection)
    .filter(([, c]) => c > 0)
    .map(([cardId, c]) => ({ user_id: userId, card_id: cardId, count: c }));

  if (rows.length === 0) {
    return NextResponse.json({ imported: 0 });
  }

  // Single batched insert inside an implicit transaction (neon-http)
  await getDb().insert(card_counts).values(rows);

  return NextResponse.json({ imported: rows.length }, { status: 201 });
}

// ── PUT /api/collection ───────────────────────────────────────────────────────
// Replaces the entire collection with the supplied map.
// Body: { [cardId: string]: number }
export async function PUT(req: NextRequest): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const userId = session.user.id;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return NextResponse.json(
      { error: 'Body must be a flat { [cardId: string]: number } map' },
      { status: 400 },
    );
  }

  const incoming = body as Record<string, unknown>;

  // Delete all existing rows for this user
  await getDb().delete(card_counts).where(eq(card_counts.user_id, userId));

  // Insert the new rows, skipping cards with count <= 0
  const rows = Object.entries(incoming)
    .filter(([, c]) => typeof c === 'number' && (c as number) > 0)
    .map(([cardId, c]) => ({ user_id: userId, card_id: cardId, count: c as number }));

  if (rows.length > 0) {
    await getDb().insert(card_counts).values(rows);
  }

  return NextResponse.json({ imported: rows.length });
}

// ── DELETE /api/collection ────────────────────────────────────────────────────
// Deletes all card_count rows for the current user (reset collection).
export async function DELETE(): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const userId = session.user.id;

  await getDb().delete(card_counts).where(eq(card_counts.user_id, userId));

  return NextResponse.json({ deleted: true });
}
