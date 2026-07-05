# Technical Plan: Panini WC 2026 Tracker — v2

**Based on brief:** `brief.md` (approved 2026-06-26)
**v1 source read:** `/Users/singyuen/Documents/GitHub/panini-wc-tracker/` (tag v1.0-static)

---

## 1. Tech Stack

| Layer | Choice | Justification |
|---|---|---|
| Framework | Next.js 14 (App Router) | Provides both frontend pages and API route handlers in one deployment unit; native middleware lets us protect `/collection`, `/swaps`, and `/api/*` at the edge before React even loads |
| Auth | NextAuth.js v5 (Auth.js) | Official Next.js auth library; Google OAuth provider is first-class; session is available server-side via `auth()` and client-side via `useSession` without custom wiring |
| Database | Neon Postgres (serverless) | Free tier, HTTP-compatible driver, zero cold-start penalty on Vercel serverless functions. Pooled connection string for runtime, direct connection string for migrations — see Backend Hardening section |
| ORM | Drizzle ORM | TypeScript-native, generates typed queries from schema, `drizzle-kit` handles migrations, no heavy abstraction layer |
| CSS | Global `app.css` import + Tailwind CSS (npm) | v1 CSS is preserved wholesale; Tailwind is used only for layout utilities on new pages (login page, any new structural wrappers) |
| Hosting | Vercel | Zero-config for Next.js; free hobby tier; environment variables managed in project settings |
| Static card data | Bundled TS module | 630 + ~80 bonus card definitions never change; baking them into the bundle avoids a DB query on every page load |

---

## 2. File & Folder Structure

```
panini-wc-tracker-v2/          <- new Next.js project root
├── .env.local                 <- local secrets (never committed)
├── .env.example               <- documented env var names (committed)
├── next.config.ts
├── tailwind.config.ts
├── postcss.config.js
├── tsconfig.json
├── drizzle.config.ts          <- points at DATABASE_URL, migration output dir
│
├── src/
│   ├── app/                   <- App Router root
│   │   ├── layout.tsx         <- root layout: loads app.css, sets <html lang>
│   │   ├── page.tsx           <- "/" — login page (public)
│   │   ├── auth/
│   │   │   └── [...nextauth]/
│   │   │       └── route.ts   <- NextAuth route handler (GET + POST)
│   │   ├── collection/
│   │   │   └── page.tsx       <- "/collection" — protected, SSR
│   │   ├── swaps/
│   │   │   └── page.tsx       <- "/swaps" — protected, SSR
│   │   └── api/
│   │       ├── collection/
│   │       │   └── route.ts   <- GET, PATCH, POST (bulk migration)
│   │       └── trades/
│   │           ├── route.ts   <- GET, POST
│   │           └── [id]/
│   │               └── route.ts  <- PATCH, DELETE
│   │
│   ├── auth.ts                <- NextAuth v5 config (providers, adapter, callbacks)
│   ├── middleware.ts           <- protects /collection, /swaps, /api/* — redirects to / if no session
│   │
│   ├── db/
│   │   ├── index.ts           <- Neon + Drizzle client singleton
│   │   └── schema.ts          <- Drizzle table definitions (see Section 4)
│   │
│   ├── data/
│   │   ├── cards.ts           <- CARDS[], BONUS_CARDS[], CARDS_BY_ID, TEAMS, CARD_TYPES
│   │   │                         (direct port of v1 cards-data.js -> TypeScript)
│   │   ├── card-display.ts    <- FLAG_EMOJI, LIGHT_COLOUR_COUNTRIES, typeToClass()
│   │   └── progress-colours.ts <- TEAM_COLORS, TYPE_COLORS, TEAM_FLAGS (from v1 progress.js)
│   │
│   ├── lib/
│   │   ├── swap-utils.ts      <- pure functions: parseInput, cleanseText, buildSuggestedOffer,
│   │   │                         buildEqualOffer (no DOM dependency — ported from swap-analyser.js)
│   │   └── prices.ts          <- loadPrices, getPrice, getCurrency, getPriceSummary
│   │                             (port of v1 store-prices.js — reads from /prices.json)
│   │
│   ├── types/
│   │   ├── next-auth.d.ts     <- augments Session with user.id
│   │   └── index.ts           <- shared types: Card, BonusCard, Trade, CollectionMap
│   │
│   ├── components/
│   │   ├── layout/
│   │   │   ├── AppShell.tsx       <- Navbar + main content slot + BottomTicker
│   │   │   ├── Navbar.tsx         <- logo, nav tabs (Collection / Swaps), avatar, mobile menu btn
│   │   │   ├── MobileDrawer.tsx   <- slide-out drawer (port of nav.js _initMobileDrawer)
│   │   │   └── BottomTicker.tsx   <- scrolling live scores strip (port of initTicker)
│   │   │
│   │   ├── collection/
│   │   │   ├── CollectionView.tsx     <- top-level client component; owns tab state
│   │   │   ├── ProgressBar.tsx        <- clickable progress bar + key
│   │   │   ├── ProgressModal.tsx      <- bottom-sheet breakdown (port of progress.js)
│   │   │   ├── StatTiles.tsx          <- 6 stat tiles (Total, Unique, Pending, Need, Dupes, Value)
│   │   │   ├── CollectionTabBar.tsx   <- All Cards / Core / Upgrades / LE / WC Masters / Special / Dupes
│   │   │   ├── CardGrid.tsx           <- grid of PaniniCard elements
│   │   │   ├── PaniniCard.tsx         <- single card visual (port of card-visual.js)
│   │   │   ├── CardLightbox.tsx       <- tap-to-open detail modal with remove action
│   │   │   ├── FilterBar.tsx          <- Team / CardType / Status selects (port of filters.js)
│   │   │   ├── AllCardsPanel.tsx      <- "All Cards" tab content
│   │   │   ├── CorePanel.tsx          <- "Core Collection" tab with FilterBar
│   │   │   ├── BonusPanel.tsx         <- reusable panel for Upgrades / LE / WC Masters / Special
│   │   │   └── DupesPanel.tsx         <- "Duplicates" tab content
│   │   │
│   │   ├── swaps/
│   │   │   ├── SwapsView.tsx              <- top-level client component; two-column layout
│   │   │   ├── GenerateTradeForm.tsx      <- partner + haves + wants textareas + analyse/max buttons
│   │   │   ├── TradeResults.tsx           <- rendered analysis output (port of renderResults / renderMaxResults)
│   │   │   ├── CustomTradeForm.tsx        <- manual give/get entry (port of renderCustomTradeForm)
│   │   │   ├── PendingTradeCard.tsx       <- single pending trade (view + edit mode, port of renderTradeCard)
│   │   │   └── PendingTradesSection.tsx   <- list of PendingTradeCards
│   │   │
│   │   └── ui/
│   │       ├── Toast.tsx              <- toast notification (port of toast.js)
│   │       ├── ToastProvider.tsx      <- context + queue manager
│   │       ├── AddCardsModal.tsx      <- modal wrapper around CardInput
│   │       ├── CardInput.tsx          <- search field, dropdown, staging list, commit (port of card-input.js)
│   │       └── CardZoomTip.tsx        <- hover zoom tooltip used in pending trade thumbs
│   │
│   └── hooks/
│       ├── useCollection.ts   <- SWR wrapper: GET /api/collection, addCard, removeCard, setCardCount
│       ├── useTrades.ts       <- SWR wrapper: GET /api/trades, addTrade, updateTrade, deleteTrade
│       └── useMigration.ts    <- one-time: reads localStorage, calls POST /api/collection bulk + trade POSTs
│
├── public/
│   ├── assets/
│   │   ├── cards/             <- card images (copy from v1 assets/cards/)
│   │   ├── crests/            <- team crest images (copy from v1 assets/crests/)
│   │   ├── fonts/             <- FWC2026-NormalRegular.ttf, fifa-26.otf
│   │   ├── bg26.jpg
│   │   └── wc26-logo.png
│   ├── prices.json            <- static eBay price data (copy from v1)
│   └── favicon.ico
│
└── migrations/                <- drizzle-kit generated SQL migration files
```

---

## 3. Component Hierarchy

### Layout Components

| Component | Pages | Props / Data | Behaviour |
|---|---|---|---|
| `AppShell` | `/collection`, `/swaps` | `session` from NextAuth, `children` | Renders `Navbar`, `MobileDrawer`, page slot, `BottomTicker`. Does NOT render on `/` (login has its own minimal standalone layout). Passes `session.user` to `Navbar` |
| `Navbar` | via AppShell | `user: {name, image}`, `pendingCount: number` | Logo (left), nav tabs as `<Link>` (Collection / Swaps), user avatar + sign-out button (right). Swap tab shows `pendingCount` badge when > 0. Hamburger button on mobile opens `MobileDrawer` |
| `MobileDrawer` | via AppShell | `isOpen`, `onClose`, `pendingCount` | Slide-out sheet mirroring desktop nav items; also contains Add Cards / Export / Import / Reset buttons |
| `BottomTicker` | via AppShell | none | Fetches ESPN scoreboard API client-side; 5-min session cache; identical to v1 `initTicker()` |

### Page-Level Components

| Component | Page | Data Source | Notes |
|---|---|---|---|
| `CollectionView` | `/collection` | `useCollection()`, `useTrades()` | `"use client"`. Owns active tab state. On mount, calls `useMigration()` once |
| `SwapsView` | `/swaps` | `useCollection()`, `useTrades()` | `"use client"`. Owns generate/custom tab state and analysis results state |

### Shared UI Components

| Component | Used In | Props | Key Behaviour |
|---|---|---|---|
| `PaniniCard` | CardGrid, AllCardsPanel, BonusPanel, DupesPanel, PendingTradeCard | `card: Card`, `count: number`, `isPending?: boolean` | Renders `<img>` with owned/missing/dupe overlay; duplicate and pending badges. Port of `createCardElement()`. Use `<Image unoptimized>` from next/image |
| `CardGrid` | CorePanel, AllCardsPanel, BonusPanel, DupesPanel | `cards`, `collection`, `pendingIds`, `onCardClick` | Maps cards to `PaniniCard`. For the 630-card core grid, measure render performance and apply `react-window` FixedSizeGrid if needed (see Open Questions) |
| `FilterBar` | CorePanel, AllCardsPanel | `teams`, `cardTypes`, `onChange(filter)` | Team / CardType / Status selects + Clear button. Port of `renderFilterBar()` |
| `ProgressBar` | CollectionView | `owned`, `pending`, `total` | Clickable; opens `ProgressModal`. Gold overlay for pending count |
| `ProgressModal` | CollectionView | `collection: CollectionMap`, `pendingIds: Set<string>` | Bottom sheet; per-team + per-type progress rows. Port of `buildProgressContent()` |
| `StatTiles` | CollectionView | `total`, `unique`, `pending`, `need`, `dupes`, `value` | Six read-only stat tiles |
| `CardLightbox` | CollectionView | `card`, `count`, `onRemove(qty)`, `onClose` | Dialog with card image, status, price, qty stepper, Remove button. Port of lightbox block in `collection-grid.js` |
| `Toast` / `ToastProvider` / `useToast` | App-wide | `message`, `type: 'success' | 'error' | 'info'` | `ToastProvider` at root layout; `useToast()` hook called from any client component. Port of `showToast()` |
| `AddCardsModal` | Navbar / MobileDrawer | `isOpen`, `onClose` | Modal wrapper around `CardInput` |
| `CardInput` | AddCardsModal | reads `useCollection()` internally | Search field, dropdown, staging list, Commit button. Port of `mountCardInput()` |
| `CardZoomTip` | PendingTradeCard | `src`, `position` | Hover zoom tooltip on card thumbnails in pending trade cards |

---

## 4. Database Schema (Drizzle)

File: `src/db/schema.ts`

```typescript
import { pgTable, uuid, text, integer, jsonb, timestamp, unique } from 'drizzle-orm/pg-core';

// ── users ─────────────────────────────────────────────────────────────────────
// Populated by the NextAuth Drizzle adapter on first sign-in.
export const users = pgTable('users', {
  id:         uuid('id').primaryKey().defaultRandom(),
  email:      text('email').notNull().unique(),
  name:       text('name'),
  image:      text('image'),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ── card_counts ───────────────────────────────────────────────────────────────
// One row per (user, card). Rows with count 0 are deleted, not stored.
// card_id is text to handle numeric core cards ("42") and bonus IDs ("LE-001", "DB1").
export const card_counts = pgTable('card_counts', {
  id:         uuid('id').primaryKey().defaultRandom(),
  user_id:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  card_id:    text('card_id').notNull(),          // e.g. "1".."630" or "DB1", "LE-LM"
  count:      integer('count').notNull().default(0),
  version:    integer('version').notNull().default(0), // optimistic concurrency — see Backend Hardening below
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  unq: unique().on(t.user_id, t.card_id),        // one row per user+card; enables safe upsert
}));

// ── pending_trades ────────────────────────────────────────────────────────────
export const pending_trades = pgTable('pending_trades', {
  id:         uuid('id').primaryKey().defaultRandom(),
  user_id:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  offering:   jsonb('offering').notNull(),        // { cardId: string; count: number }[]
  requesting: jsonb('requesting').notNull(),      // { cardId: string; count: number }[]
  trade_with: text('trade_with'),                 // partner display name — nullable
  version:    integer('version').notNull().default(0), // optimistic concurrency — see Backend Hardening below
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ── NextAuth adapter tables ───────────────────────────────────────────────────
// The @auth/drizzle-adapter also requires: accounts, sessions, verification_tokens.
// Import and re-export from the adapter package to keep them in the same migration.
// See: https://authjs.dev/getting-started/adapters/drizzle
```

**Indexes (add to first migration SQL):**

```sql
CREATE INDEX card_counts_user_id_idx    ON card_counts    (user_id);
CREATE INDEX pending_trades_user_id_idx ON pending_trades (user_id);
```

**Relationships:**

- `users` 1-to-many `card_counts` (cascade delete on user removal)
- `users` 1-to-many `pending_trades` (cascade delete on user removal)
- `(user_id, card_id)` unique constraint on `card_counts` — safe for upsert

**v1 localStorage → v2 DB shape mapping:**

| v1 `panini_wc_collection` | v2 `card_counts` |
|---|---|
| `{ "42": 2, "5": 1 }` | Row `card_id="42", count=2`; row `card_id="5", count=1` |

| v1 `panini_pending_trades` field | v2 `pending_trades` column |
|---|---|
| `iGive: [42, 5]` (array of card IDs) | `offering: [{"cardId":"42","count":1},{"cardId":"5","count":1}]` |
| `iGet: [88]` | `requesting: [{"cardId":"88","count":1}]` |
| `partner: "John"` | `trade_with: "John"` |
| `createdAt: "2026-06-01T..."` | `created_at` (DB timestamp) |
| `id: "trade_1234"` | `id` (DB-generated uuid) |

---

## Backend Hardening — Pooling, Batching, Concurrency, Search, Sessions

This section was originally missing from the plan; the `version` columns above and the code below fill the gap.

### Connection pooling (serverless)

**File: `src/db/index.ts`**
```typescript
import { drizzle } from 'drizzle-orm/neon-http';
import { neon } from '@neondatabase/serverless';

// Instantiated once at module scope — import this singleton everywhere.
// Uses DATABASE_URL (the pooled connection string), safe to call per request
// from serverless functions. Never use pg.Pool (node-postgres) here.
const sql = neon(process.env.DATABASE_URL!);
export const db = drizzle(sql);
```

**File: `drizzle.config.ts`**
```typescript
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DIRECT_URL!,   // direct (unpooled) host — migrations only
  },
});
```

- `DATABASE_URL` = Neon's pooled connection string (`-pooler` host) — the app's runtime connection
- `DIRECT_URL` = Neon's direct connection string — used only by `drizzle-kit`, never by the app itself

### Mutation batching + optimistic concurrency

- Client (`useCollection.ts`, `useTrades.ts`): debounce rapid edits 200–500ms trailing, coalescing multiple field changes into one request. Apply the optimistic SWR update immediately (per the "Important Behavioural Differences" note below); only fire the network call on the trailing edge — this replaces one `PATCH` per click with one `PATCH` per pause in editing.
- Server (`PATCH /api/collection`, `PATCH /api/trades/[id]`): the update's `WHERE` clause includes `AND version = $expectedVersion`, and the `SET` clause bumps `version = version + 1` alongside the other fields. Zero rows affected means a conflicting write already landed — return `409 Conflict` so the client refetches and retries instead of silently losing the write.
- Any future `pending_trades` state-machine transition (e.g. a "settled" status) must include the same version guard so a stale client can't overwrite a newer state.

### Search (Postgres-native — no new vendor)

Card lookup stays client-side against the bundled static TS module (Section 1) — there's no DB query for the 630+ fixed cards, so no search endpoint exists in this initial build. If a future feature needs to search DB-backed content (trade history, a public leaderboard, etc.), default to Postgres-native search: a generated `tsvector` column with a GIN index (add `pg_trgm` + a GIN trgm index if fuzzy/typo-tolerant matching is needed), queried via parameterized `to_tsquery`/`websearch_to_tsquery` and ranked with `ts_rank`. Do not add Algolia/Meilisearch/Typesense — that's a vendor addition this app's scale doesn't need.

### Migrations + CI

All schema changes (including the `version` columns above) ship as `drizzle-kit generate` → committed SQL migration files under `drizzle/`, never applied by hand. Per `.claude/rules/ci-cd.md`, the CI workflow's migration step runs against a Neon preview branch on PRs and against production only on `main`, gated behind the build/test job.

---

## 5. Auth Setup (NextAuth v5)

**File: `src/auth.ts`**

```typescript
import NextAuth from 'next-auth';
import Google from 'next-auth/providers/google';
import { DrizzleAdapter } from '@auth/drizzle-adapter';
import { db } from '@/db';

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: DrizzleAdapter(db),
  session: {
    strategy: 'jwt', // avoids a DB read on every authenticated request; see Backend Hardening above
  },
  providers: [
    Google({
      clientId:     process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
  ],
  pages: {
    signIn: '/',   // redirect unauthenticated users to the login page
  },
  callbacks: {
    // Expose the DB user.id (uuid) on the client-accessible session object
    session({ session, user }) {
      session.user.id = user.id;
      return session;
    },
  },
});
```

**File: `src/middleware.ts`**

```typescript
import { auth } from '@/auth';

export default auth((req) => {
  const isLoggedIn = !!req.auth;
  const { pathname } = req.nextUrl;
  const isProtected =
    pathname.startsWith('/collection') ||
    pathname.startsWith('/swaps')      ||
    pathname.startsWith('/api/collection') ||
    pathname.startsWith('/api/trades');

  if (isProtected && !isLoggedIn) {
    return Response.redirect(new URL('/', req.nextUrl));
  }
});

export const config = {
  matcher: ['/collection/:path*', '/swaps/:path*', '/api/:path*'],
};
```

**File: `src/app/auth/[...nextauth]/route.ts`**

```typescript
import { handlers } from '@/auth';
export const { GET, POST } = handlers;
```

**File: `src/types/next-auth.d.ts`** (session type augmentation)

```typescript
import { DefaultSession } from 'next-auth';
declare module 'next-auth' {
  interface Session {
    user: { id: string } & DefaultSession['user'];
  }
}
```

**Sign-in flow on login page:**

```typescript
// src/app/page.tsx (server component) — redirect if already authed
import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import LoginPage from '@/components/LoginPage';

export default async function Page() {
  const session = await auth();
  if (session) redirect('/collection');
  return <LoginPage />;
}
```

```typescript
// src/components/LoginPage.tsx (client component)
'use client';
import { signIn } from 'next-auth/react';
// Renders centred card with app name, tagline, and:
// <button onClick={() => signIn('google', { callbackUrl: '/collection' })}>
//   Sign in with Google
// </button>
```

---

## 6. API Route Design

All routes extract `userId` from the server-side session via `auth()`. The `userId` is never read from the request body or query string.

### `GET /api/collection`

- Auth: required
- Returns: `{ [cardId: string]: number }` — same flat map shape as v1 `_load()`
- Query: `SELECT card_id, count FROM card_counts WHERE user_id = $userId`
- Transform rows into `{ [row.card_id]: row.count }` before returning
- Used on page load and after SWR invalidation

### `PATCH /api/collection`

- Auth: required
- Body: `{ cardId: string; count: number; expectedVersion?: number }`
- If `count <= 0`: `DELETE FROM card_counts WHERE user_id = $userId AND card_id = $cardId`
- If `count > 0`: upsert using `insert(...).onConflictDoUpdate({ target: [user_id, card_id], set: { count, version: sql\`version + 1\`, updated_at: now() } })`. When `expectedVersion` is provided, the update path additionally checks `AND version = $expectedVersion` — zero rows affected returns `409 Conflict` (see Backend Hardening above)
- Returns: `{ cardId, count, version }`

### `POST /api/collection` (bulk migration, one-time)

- Auth: required
- Body: `{ collection: { [cardId: string]: number } }`
- Guard: `SELECT COUNT(*) FROM card_counts WHERE user_id = $userId` — if > 0, return `409 Conflict`
- If empty: `INSERT INTO card_counts (user_id, card_id, count) VALUES (...)` for each entry where count > 0, in a single transaction
- Returns: `{ imported: number }`

### `GET /api/trades`

- Auth: required
- Returns: `Trade[]` sorted by `created_at DESC`
- Query: `SELECT * FROM pending_trades WHERE user_id = $userId ORDER BY created_at DESC`

### `POST /api/trades`

- Auth: required
- Body: `{ offering: TradeItem[]; requesting: TradeItem[]; trade_with?: string }`
- Validates: `offering` or `requesting` must have at least one item
- Inserts new row, returns created trade object with DB-generated `id` and `created_at`

### `PATCH /api/trades/[id]`

- Auth: required
- Guard: `WHERE id = $tradeId AND user_id = $userId` — 404 if not found (prevents cross-user access)
- Body: `{ offering?: TradeItem[]; requesting?: TradeItem[]; trade_with?: string; expectedVersion?: number }`
- Partial update — only provided fields are updated; `SET version = version + 1` alongside them
- When `expectedVersion` is provided, add `AND version = $expectedVersion` to the guard — zero rows affected returns `409 Conflict` (see Backend Hardening above)
- Returns: updated trade object

### `DELETE /api/trades/[id]`

- Auth: required
- Guard: `WHERE id = $tradeId AND user_id = $userId` — 404 if not found
- Returns: `{ success: true }`

**Shared TypeScript types:**

```typescript
// src/types/index.ts
export type CollectionMap = Record<string, number>;

export interface TradeItem {
  cardId: string;
  count:  number;
}

export interface Trade {
  id:         string;
  trade_with: string | null;
  offering:   TradeItem[];
  requesting: TradeItem[];
  created_at: string;  // ISO timestamp string
}
```

---

## 7. v1 JS → React Component Mapping

### Data / Storage Layer

| v1 module | v2 replacement | Notes |
|---|---|---|
| `js/store.js` | `src/hooks/useCollection.ts` | SWR fetches `GET /api/collection` on mount. Exposes `addCard(id)` → optimistic state update + `PATCH /api/collection`. `removeCard(id)` → same. `setCardCount(id, n)` → same. `getCollection()` → returns `data` from SWR cache directly (synchronous for components) |
| `js/store-trades.js` | `src/hooks/useTrades.ts` | SWR fetches `GET /api/trades`. Exposes `addTrade(body)`, `updateTrade(id, body)`, `deleteTrade(id)`. Each mutates SWR cache optimistically then fires the API call |
| `js/cards-data.js` | `src/data/cards.ts` | Direct TypeScript port. No behaviour change |
| `js/store-prices.js` | `src/lib/prices.ts` | Port unchanged. `loadPrices()` fetches `/prices.json` (now from `public/`) |

### View Layer

| v1 module | v2 components | Key mapping notes |
|---|---|---|
| `js/app.js` (router + password gate) | Next.js file-system routing + NextAuth middleware | Password gate removed. Google OAuth on `/`. Route protection in `middleware.ts` |
| `js/components/nav.js` | `Navbar.tsx` + `MobileDrawer.tsx` | `getPendingTrades().length` badge → `useTrades().trades.length` passed as `pendingCount` prop. `updateSwapBadge()` pattern is replaced by prop reactivity |
| `js/views/collection-grid.js` | `CollectionView.tsx` + `ProgressBar.tsx` + `ProgressModal.tsx` + `StatTiles.tsx` + `CollectionTabBar.tsx` + `CardGrid.tsx` + `CardLightbox.tsx` + `AllCardsPanel.tsx` + `CorePanel.tsx` + `BonusPanel.tsx` + `DupesPanel.tsx` | `mountCollectionGrid()` becomes `CollectionView`. The `collection` variable in v1 becomes `useCollection().data`. The `container._refresh` pattern is replaced by `mutate('/api/collection')` |
| `js/views/swap-analyser.js` | `SwapsView.tsx` + `GenerateTradeForm.tsx` + `TradeResults.tsx` + `CustomTradeForm.tsx` + `PendingTradeCard.tsx` + `PendingTradesSection.tsx` | Pure logic (`parseInput`, `cleanseText`, `buildSuggestedOffer`, `buildEqualOffer`, `RARITY_TIER`, `NATION_RANK`) moves to `src/lib/swap-utils.ts`. DOM manipulation becomes JSX + state |
| `js/views/card-input.js` | `CardInput.tsx` | `addCard(card.id)` calls `useCollection().addCard()` instead of `store.addCard()` |
| `js/views/progress.js` | `ProgressModal.tsx` | `buildProgressContent()` becomes component JSX. `TEAM_COLORS`, `TYPE_COLORS` move to `src/data/progress-colours.ts` |
| `js/components/card-visual.js` | `PaniniCard.tsx` | `createCardElement()` becomes JSX. `FLAG_EMOJI`, `LIGHT_COLOUR_COUNTRIES`, `typeToClass()` in `src/data/card-display.ts` |
| `js/components/filters.js` | `FilterBar.tsx` | Direct port into controlled React component |
| `js/components/toast.js` | `Toast.tsx` + `ToastProvider.tsx` + `useToast()` | `showToast(msg, type)` global function becomes `useToast().show(msg, type)` hook call |
| `js/btn-scroll.js` | Removed | Replaced by `window.scrollTo({ top: 0, behavior: 'smooth' })` in tab switch handlers, or Next.js `<Link scroll>` |

### Important Behavioural Differences to Respect

1. **Card image paths**: v1 used `assets/cards/${id}.jpg` (relative). v2 serves from `public/assets/cards/` → referenced as `/assets/cards/${id}.jpg` in JSX `src` attributes. Use `<img>` (not `next/image`) with `loading="lazy"` to preserve v1 error fallback behaviour (`onerror` → laststicker CDN URL → CSS fallback card).

2. **Optimistic updates**: v1 was synchronous (localStorage write = instant). v2 must update `SWR` cache immediately via `mutate(key, updatedData, false)` before the API call resolves, then call `mutate(key)` to revalidate on completion. Roll back on API error with a toast.

3. **Trade field names**: Every place in `swap-analyser.js` that reads `trade.iGive` or `trade.iGet` must be updated to `trade.offering.map(t => t.cardId)` and `trade.requesting.map(t => t.cardId)`. The v1 `trade.partner` field becomes `trade.trade_with`. The v1 `trade.createdAt` becomes `trade.created_at`.

4. **Card removal in lightbox**: v1 called `removeCard(id)` in a loop for qty > 1. v2 should call `PATCH /api/collection` with `count - qty` in a single request (one API call regardless of qty).

5. **"Trade Done" completion**: v1 called `removeCard(id)` for each `iGive` card and `addCard(id)` for each `iGet` card, then removed the trade. v2 must batch these into a single API call or fire each PATCH sequentially, then fire `DELETE /api/trades/[id]`. SWR `mutate` both keys at the end.

---

## 8. localStorage → DB Migration Strategy

A one-time operation. Runs on the user's first login when their DB is empty.

### Hook: `src/hooks/useMigration.ts`

Call site: inside `CollectionView` via `useEffect(() => { runMigration(); }, [])`.

```
runMigration():
  1. Read panini_wc_collection from localStorage → parse as CollectionMap
  2. Read panini_pending_trades from localStorage → parse as Trade[]
  3. If both empty/null → return (nothing to migrate)
  4. Fetch GET /api/collection
  5. If result is non-empty → return (already migrated, do not overwrite)
  6. POST /api/collection with body { collection: localCollection }
     - Server guard rejects with 409 if DB already has data
  7. For each v1 trade in localTrades:
       POST /api/trades with body {
         offering:   trade.iGive.map(id => ({ cardId: String(id), count: 1 })),
         requesting: trade.iGet.map(id  => ({ cardId: String(id), count: 1 })),
         trade_with: trade.partner || null,
       }
  8. On full success:
       - Remove localStorage keys: panini_wc_collection, panini_pending_trades
       - Call mutate('/api/collection') and mutate('/api/trades') to refresh SWR
       - Show toast: "Your collection was migrated from this device."
  9. On partial failure (some trade POSTs fail):
       - Do NOT clear localStorage
       - Show toast: "Migration partially failed. Try signing in again."
       - Log failed trades to console
```

### Edge Cases

| Scenario | Behaviour |
|---|---|
| First login, no localStorage | Steps 1–3: nothing found, exit immediately |
| Returning user on same device | Step 5: DB non-empty, exit immediately |
| New device after prior migration | Step 3: localStorage empty on new device, exit immediately |
| Server returns 409 on bulk POST | Step 6 fails with 409 → exit, do not clear localStorage |
| Network failure mid-migration | Trade POSTs may partially fail → do not clear localStorage → user retries on next page load |

---

## 9. Environment Variables

**File: `.env.example`** (committed to repo)

```bash
# Neon Postgres — pooled connection string, get from Neon console > Connection Details
# (toggle "Pooled connection"). Used by the app at runtime — see Backend Hardening above.
DATABASE_URL=postgresql://user:password@ep-xxx-pooler.us-east-1.aws.neon.tech/dbname?sslmode=require

# Neon Postgres — direct (unpooled) connection string. Used ONLY by drizzle-kit for
# migrations (drizzle.config.ts) — never used by the running app.
DIRECT_URL=postgresql://user:password@ep-xxx.us-east-1.aws.neon.tech/dbname?sslmode=require

# NextAuth — generate with: openssl rand -base64 32
AUTH_SECRET=replace_with_random_32_byte_base64_string

# NextAuth — public URL of the app (localhost for dev, Vercel URL for prod)
AUTH_URL=http://localhost:3000

# Google OAuth — from Google Cloud Console > APIs & Services > Credentials
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-client-secret
```

**Vercel project settings — set all six vars** under Settings > Environment Variables:

- `DATABASE_URL` → Neon pooled connection string (all environments)
- `DIRECT_URL` → Neon direct connection string, used by CI/local migrations only (does not need to be set in the Vercel runtime environment, only wherever `drizzle-kit migrate` runs)
- `AUTH_SECRET` → random string (all environments)
- `AUTH_URL` → `https://your-project.vercel.app` (production); `http://localhost:3000` (development)
- `GOOGLE_CLIENT_ID` → from Google Cloud Console
- `GOOGLE_CLIENT_SECRET` → from Google Cloud Console

**Google Cloud Console setup:**

- Authorized JavaScript origins: `http://localhost:3000`, `https://your-project.vercel.app`
- Authorized redirect URIs: `http://localhost:3000/api/auth/callback/google`, `https://your-project.vercel.app/api/auth/callback/google`

---

## 10. Build Order

Numbered in dependency order. Tasks marked `~` within the same phase can be executed in parallel.

### Phase 1 — Foundation (all must complete before Phase 2)

| # | Task | Agent | Inputs |
|---|---|---|---|
| 1 | Scaffold Next.js 14 app: TypeScript, App Router, Tailwind (npm), path alias `@/` → `src/`, eslint | backend-developer | Tech stack in this plan |
| 2 | Copy static assets from v1 into `public/`: card images, crests, fonts, bg26.jpg, wc26-logo.png, prices.json | frontend-developer | v1 `/assets/`, `/fonts/`, `/prices.json` |
| 3 | Port `cards-data.js` → `src/data/cards.ts` with explicit TypeScript types for `Card`, `BonusCard` | backend-developer | v1 `js/cards-data.js` |
| 4 | Write Drizzle schema (`src/db/schema.ts`), `drizzle.config.ts`, `src/db/index.ts` (Neon client); run `drizzle-kit generate` and `drizzle-kit migrate` | backend-developer | Section 4 + Backend Hardening section of this plan; `DATABASE_URL` and `DIRECT_URL` in `.env.local` |
| 5 | Configure NextAuth v5: `src/auth.ts`, route handler, `src/middleware.ts`, session type augmentation | backend-developer | Section 5 of this plan; Google OAuth credentials in `.env.local` |
| 6 | Import `app.css` globally in `src/app/layout.tsx`; add `@font-face` font paths; confirm all CSS variables load | frontend-developer | Task 2 output, v1 `css/app.css` |

### Phase 2 — API Layer (depends on Phase 1; tasks are ~parallel)

| # | Task | Agent | Inputs |
|---|---|---|---|
| ~7 | `GET /api/collection` and `PATCH /api/collection` | backend-developer | Phase 1 complete, Section 6 |
| ~8 | `POST /api/collection` (bulk migration) | backend-developer | Phase 1 complete, Section 6 |
| ~9 | `GET /api/trades` and `POST /api/trades` | backend-developer | Phase 1 complete, Section 6 |
| ~10 | `PATCH /api/trades/[id]` and `DELETE /api/trades/[id]` | backend-developer | Phase 1 complete, Section 6 |

### Phase 3 — Hooks (depends on Phase 2)

| # | Task | Agent | Inputs |
|---|---|---|---|
| 11 | `useCollection.ts` (SWR + optimistic add/remove/set) | frontend-developer | Tasks 7–8 done |
| 12 | `useTrades.ts` (SWR + optimistic add/update/delete) | frontend-developer | Tasks 9–10 done |
| 13 | `useMigration.ts` (localStorage read + bulk POST) | frontend-developer | Tasks 11–12 done, Section 8 |

### Phase 4 — Base UI Components (depends on Phase 3; tasks are ~parallel)

| # | Task | Agent | Inputs |
|---|---|---|---|
| ~14 | `AppShell.tsx`, `Navbar.tsx`, `MobileDrawer.tsx` | frontend-developer | v1 `nav.js`, `app.css` |
| ~15 | `ToastProvider.tsx`, `Toast.tsx`, `useToast()` hook | frontend-developer | v1 `toast.js` |
| ~16 | `PaniniCard.tsx`, `src/data/card-display.ts` | frontend-developer | v1 `card-visual.js` |
| ~17 | `FilterBar.tsx` | frontend-developer | v1 `filters.js` |
| ~18 | `src/lib/swap-utils.ts` (pure logic: parseInput, cleanseText, buildSuggestedOffer, buildEqualOffer, RARITY_TIER, NATION_RANK) | frontend-developer | v1 `swap-analyser.js` lines 13–198 |
| ~19 | `src/lib/prices.ts`, `src/data/progress-colours.ts` | frontend-developer | v1 `store-prices.js`, v1 `progress.js` constants |

### Phase 5 — Pages & Complex Components (depends on Phase 4)

| # | Task | Agent | Inputs |
|---|---|---|---|
| 20 | Login page (`src/app/page.tsx` + `src/components/LoginPage.tsx`) — minimal, centred card, Google sign-in button, app name + tagline | frontend-developer | brief.md Design Direction, Section 5 |
| 21 | `CollectionView.tsx` + all sub-components: ProgressBar, ProgressModal, StatTiles, CollectionTabBar, CardGrid, CardLightbox, AllCardsPanel, CorePanel, BonusPanel, DupesPanel | frontend-developer | Tasks 14–17, 19 done; v1 `collection-grid.js`, `progress.js` |
| 22 | `AddCardsModal.tsx` + `CardInput.tsx` | frontend-developer | Tasks 15–16 done, v1 `card-input.js`, `useCollection` hook |
| 23 | `SwapsView.tsx` + `GenerateTradeForm.tsx` + `TradeResults.tsx` + `CustomTradeForm.tsx` + `PendingTradeCard.tsx` + `PendingTradesSection.tsx` + `CardZoomTip.tsx` | frontend-developer | Tasks 14–18 done, `useTrades` hook, v1 `swap-analyser.js` |
| 24 | Wire `useMigration` into `CollectionView` mount (`useEffect`); wire `AddCardsModal` open/close into `Navbar`; wire `BottomTicker` into `AppShell` | frontend-developer | Tasks 13, 20–23 done |

### Phase 6 — QA, Review, Deploy (depends on Phase 5; tasks are ~parallel until task 28)

| # | Task | Agent | Inputs |
|---|---|---|---|
| ~25 | UX review: all pages on mobile + desktop; migration flow; login page meets brief; no visual regressions vs v1 | ux-reviewer | Running app, brief.md |
| ~26 | Code review: API auth guards, no user ID in request body, no SQL injection, no secrets in client bundle | code-reviewer | All `src/` files |
| ~27 | QA test: all user flows from brief (first visit, returning visit, add card, add trade, delete trade, sign out, migration) | qa-tester | Running app, brief.md |
| 28 | Deploy to Vercel; set all env vars; add OAuth redirect URIs in Google Cloud Console; smoke test on production URL | deployment-agent | Phase 5 complete, env vars, brief.md |

---

## 11. Open Questions

**All blocking questions resolved 2026-06-26:**

| # | Question | Decision |
|---|---|---|
| 1 | Login page chrome | **Full app chrome** — `/` renders inside `AppShell` (navbar, watermark, bottom ticker). Adjust `layout.tsx` so `AppShell` wraps all pages including `/`. |
| 2 | GitHub repo | **New repo** — `panini-wc-tracker-v2` |
| 3 | Custom domain | **`swappa.au`** from first deploy. Google OAuth origins: `http://localhost:3000`, `https://swappa.au`. Redirect URIs: `http://localhost:3000/api/auth/callback/google`, `https://swappa.au/api/auth/callback/google`. `AUTH_URL=https://swappa.au` in production. |
| 4 | Prices JSON | **Yes** — carry over `prices.json` and Est. Value tile |
| 5 | Export / Import | **Yes** — retain both, migration-guard on import |
| 6 | react-window | Measure first; apply only if needed |
| 7 | Neon database state | Fresh Neon project — confirm before Task 4 |
