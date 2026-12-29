# Vouch

*"No-cap studying. Drop the receipt."*

An Instagram-inspired anti-procrastination study accountability app built for small friend squads — designed to fix the burnout, fake-hour cheating, and shame spirals of traditional study leaderboards.

## The Problem

Most study leaderboard apps (like YPT or global timers) reward **raw hours logged**. That creates three recurring issues for students:

- **Fake/inflated hours** — leaving timers running overnight or while idle.
- **Toxic burnout** — celebrating 12–16 hr grind days instead of sustainable deep work.
- **Shame spirals** — chronic procrastinators get stuck at the bottom and quit.

## Core Concept

A **2–12 person friend-squad feed & leaderboard** paired with a **co-op weekly goal**, designed like a social media app:

1. **Small Friend Squads (2–12 people)** — Real accountability with people you actually know, combining a friendly weekly leaderboard with a shared **Squad Co-Op Goal** so top scorers cheer on teammates.
2. **Healthy Daily Cap (6–8 hrs/day)** — Extra study time still logs privately to personal stats, but stops earning leaderboard points past the daily cap to discourage burnout and overnight timer flexing.
3. **Improvement & Anti-Procrastination Bonuses** — Points reward **starting fast** (Ignition bonus), **consistency** (4+ days/week), and **beating your personal 14-day rolling baseline** (with a 1 hr/day floor to prevent sandbagging, capped at `+25%`).
4. **Friction-Light Proof of Work** — No invasive webcam or screen recording. Sessions use gentle heartbeat pings and a quick 15-second checkout:
   - **Photo proof** (handwritten notes / problem set), **or**
   - **AI Teach-Back recap / 1-question recall quiz** validated for specificity, **or**
   - **Honor-only fallback** (`0.5×` multiplier).
   - Posted to an Instagram-style receipt feed with **double-tap Vouch**, comments, bookmarks, Stories, and playful **Cap?** reactions.

## Tech Stack

- **Frontend:** Vite + React 19 + TypeScript + Tailwind CSS v4 + Lucide Icons + PWA (`public/manifest.webmanifest`)
- **Hosting & AI Verification:** Vercel (`vercel.json` SPA rewrites + `/api/verify.ts` powered by Gemini 3.5 Flash-Lite with automatic local fallback)
- **Persistence:** Zero-config `localStorage` Demo & Live modes out of the box (with client-side proof image compression + quota warnings), ready to connect to Supabase Auth/Postgres/Realtime/Storage

## Key Features Wired

- **Weekly Wrapped:** Instagram-Story-style squad recap modal from the Leaderboard header with copyable summary.
- **Edit Profile & Squad Settings:** Update display name, major, bio, avatar gradient, squad name, and daily billable cap (6h–8h).
- **Closed `Cap?` Loop:** Authors can resolve playful `Cap?` flags with a note or compressed proof photo to restore `1.0×` verified status.
- **One-Tap Co-Op (`Join Block`):** Jump straight into a live squadmate's focus block from Stories or the Right Rail for the `+10%` Co-Op bonus.
- **Gemini AI + Local Fallback:** Task shrinking, 1-question recall quiz generation, and Teach-Back recap verification with live `Gemini AI` / `Local Check` badges.
- **Shareable Invite Links:** Copy `/?join=CODE` invite URLs that launch straight into Live Mode onboarding with the code pre-filled.

## Getting Started

```bash
npm install
npm run dev
```

Run tests, typecheck, and build for production:

```bash
node --test tests/scoring.test.ts
npm run typecheck
npm run build
```

Deploy directly to Vercel by importing the repo (`vercel.json` is preconfigured for Vite + `/api/*`). Set `GEMINI_API_KEY` (server-side) for live AI verification and follow [SUPABASE_SETUP.md](./SUPABASE_SETUP.md) to enable cloud sync across devices.

## Docs

- [IDEAS.md](./IDEAS.md) — Brainstormed anti-procrastination concepts, comparison matrix, and pitch notes.
- [ARCHITECTURE.md](./ARCHITECTURE.md) — System diagram, database schema, session/verification flow, scoring formula, API routes, and MVP build plan.
- [SUPABASE_SETUP.md](./SUPABASE_SETUP.md) — 5-minute checklist for connecting Supabase Postgres, Auth, Storage, and Realtime.
