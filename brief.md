# Project Brief: Panini WC 2026 Tracker — v2 (Full-Stack)

**Date:** 2026-06-26
**Status:** Approved

---

## Overview

A full-stack rebuild of the Panini World Cup 2026 Adrenalyn XL card tracker. v1 was a vanilla JS single-page app storing all data in localStorage. v2 migrates to Next.js with a Postgres database and Google OAuth so users can access their collection from any device.

The existing UI (CSS, card data, component logic) is preserved — this is a backend migration and framework port, not a redesign. All visual styles from the v1 `app.css` carry over unchanged.

**Primary Goal:** Move user data (collection counts, pending trades) from localStorage to a per-account Postgres database accessible from any device.
**Target Audience:** Collectors tracking their Panini WC 2026 Adrenalyn XL card sets.

**v1 reference codebase:** https://github.com/s1ngyuen/panini-wc-tracker (tag: v1.0-static)

---

## Pages

| Page | Purpose |
|------|---------|
| `/` | Landing / login page — Google sign-in button, brief description of the app |
| `/collection` | Main collection view — All Cards, Core, Upgrades, LE, WC Masters, Special, Duplicates tabs with stat tiles and progress bar |
| `/swaps` | Trade analyser — Generate Trade, Generate Custom Trade, Pending Trades panels |

### Key User Flows
- First visit: land on `/`, click "Sign in with Google", redirected to `/collection`
- Returning visit: auto-signed-in, go straight to `/collection`
- Update card count: client calls `PATCH /api/collection` → saved to DB
- Add a pending trade: `POST /api/trades` → saved to DB
- Delete a pending trade: `DELETE /api/trades/:id`
- Sign out: NextAuth signOut(), redirect to `/`
- First-login migration: if DB has zero records for the user, bulk-import any existing localStorage data via a one-time API call

---

## Content & Data

| Content Type | Static / Dynamic | Update Frequency |
|---|---|---|
| Card definitions (630 core + ~80 bonus) | Static | Never — baked into codebase |
| User card counts | Dynamic | Per user interaction |
| Pending trades | Dynamic | Per user interaction |
| User profile (name, avatar) | Dynamic | From Google OAuth |

**Authentication required:** Yes — `/collection`, `/swaps`, and all `/api/*` routes require a signed-in session
**Forms:** None beyond Google sign-in
**External data / APIs:** Google OAuth via NextAuth.js

---

## Data Schemas

**Seed data approach:** Migrated from localStorage on first login; otherwise empty

### users

| Field | Type | Required |
|---|---|---|
| id | uuid PK | Yes |
| email | text unique | Yes |
| name | text | No |
| image | text | No |
| created_at | timestamptz | Yes |

### card_counts

| Field | Type | Required |
|---|---|---|
| id | uuid PK | Yes |
| user_id | uuid FK → users.id | Yes |
| card_id | text | Yes — e.g. `"123"` or `"LE-001"` |
| count | integer default 0 | Yes |
| updated_at | timestamptz | Yes |

Unique constraint: (user_id, card_id)

### pending_trades

| Field | Type | Required |
|---|---|---|
| id | uuid PK | Yes |
| user_id | uuid FK → users.id | Yes |
| offering | jsonb | Yes — array of `{ cardId, count }` |
| requesting | jsonb | Yes — array of `{ cardId, count }` |
| trade_with | text | No |
| created_at | timestamptz | Yes |

**Relationships:**
- card_counts belongs to users
- pending_trades belongs to users

---

## Design Direction

**Brand colours:** `--accent: #226750`, `--accent-light: #E8F5F0`, `--gold: #C5A028`, tile bg `#f2f3f5`, inactive tab `#e2e4e6`
**Fonts:** Match v1 exactly (display font + body font already defined in `app.css`)
**Visual style:** Identical to v1 — do not redesign anything. Port the existing CSS wholesale.
**New UI:** Login page at `/` — clean, minimal, centred card with app name, tagline, and "Sign in with Google" button using the app's green accent colour.
**Avoid:** Any visual changes to the existing collection or swaps UI.

---

## Technical Stack

| Layer | Choice |
|---|---|
| Frontend | Next.js 14 (App Router), React |
| Auth | NextAuth.js v5, Google OAuth provider |
| Backend | Next.js Route Handlers (API routes) |
| Database | Neon Postgres (serverless, free tier) |
| ORM | Drizzle ORM |
| Hosting | Vercel |
| CSS | Existing `app.css` imported globally; Tailwind CSS via npm (not CDN) |

**Integrations:** Google OAuth (Google Cloud Console credentials required — env vars `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`)

---

## Constraints

**Timeline:** ASAP
**Budget:** Free tier (Vercel + Neon)
**Scale / traffic expectations:** Small — personal use + small collector community

---

## Open Questions

- Should the login page reuse the full app chrome (navbar, watermark) or be a standalone minimal page?
- Is there a custom domain or will it live on `.vercel.app` initially?
- Should we keep the GitHub repo name `panini-wc-tracker` or create a new repo for v2?
