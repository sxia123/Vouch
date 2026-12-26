# App Architecture — Anti-Procrastination Squad Leaderboard

A practical, hackathon-ready architecture for a **2–12 person student accountability squad app** featuring a **6–8 hr/day point cap**, **personal improvement bonuses**, and **lightweight proof-of-work verification**.

> **Design principle:** Ship as a **single modular web app (PWA)** with zero microservices. Works on laptop (focus timer, AI check-in, squad board) and phone (quick note photo upload) from one codebase.

---

## 1. High-Level System Architecture

```mermaid
flowchart TD
    User["Student (Desktop or Mobile PWA)"]
    NextUI["Next.js App Router (UI + PWA)"]
    API["Next.js Route Handlers / Server Actions"]
    Auth["Supabase Auth"]
    DB["Supabase Postgres (Data + RLS)"]
    RT["Supabase Realtime (Live Squad Status & Feed)"]
    Storage["Supabase Storage (Proof Photos)"]
    LLM["Gemini API (Structured JSON)"]

    User --> NextUI
    NextUI --> API
    NextUI <--> RT
    NextUI --> Auth
    API --> DB
    API --> Storage
    API --> LLM
    DB --> RT
```

### Recommended Tech Stack (Fastest Hackathon Path)
| Layer | Choice | Why |
| :--- | :--- | :--- |
| **Frontend** | Next.js (App Router, TypeScript) + Tailwind CSS + shadcn/ui | Fast UI assembly, great mobile-responsive layouts, easy PWA setup for photo capture. |
| **Database & Auth** | Supabase (Postgres + Auth + RLS) | Built-in auth, row-level security scoped to squad members, SQL views for leaderboards. |
| **Realtime** | Supabase Realtime | Live "Maya is focusing right now" indicators, instant squad feed & "Vouch / Cap?" updates. |
| **File Storage** | Supabase Storage (private signed URLs) | Stores proof-of-work photos safely visible only to the user's squad. |
| **AI Verification** | Gemini API (structured JSON output) | Cheap & fast for recap verification, 1-question recall quizzes, and optional task-shrinking. |
| **Hosting** | Vercel (or Netlify) + Supabase | One-click deploy, HTTPS for camera upload, zero DevOps overhead. |

---

## 2. Core Data Model (ER Diagram)

```mermaid
erDiagram
    USERS ||--o{ SQUAD_MEMBERS : joins
    SQUADS ||--o{ SQUAD_MEMBERS : has
    USERS ||--o{ FOCUS_SESSIONS : logs
    SQUADS ||--o{ FOCUS_SESSIONS : contains
    FOCUS_SESSIONS ||--o{ PROOFS : verified_by
    FOCUS_SESSIONS ||--o{ REACTIONS : receives
    USERS ||--o{ WEEKLY_STATS : summarizes
    SQUADS ||--o{ WEEKLY_STATS : tracks

    USERS {
        uuid id PK
        text display_name
        text avatar_url
        int baseline_minutes_per_day
        int streak_days
    }
    SQUADS {
        uuid id PK
        text name
        text invite_code
        int max_members
        int daily_cap_minutes
        int weekly_coop_target_pts
    }
    SQUAD_MEMBERS {
        uuid squad_id PK,FK
        uuid user_id PK,FK
        text role
        timestamptz joined_at
    }
    FOCUS_SESSIONS {
        uuid id PK
        uuid user_id FK
        uuid squad_id FK
        text subject
        text goal_text
        text status
        timestamptz started_at
        timestamptz last_heartbeat_at
        timestamptz ended_at
        int active_minutes
        int awarded_pts
        float verification_multiplier
        bool started_fast_bonus
    }
    PROOFS {
        uuid id PK
        uuid session_id FK
        text proof_type
        text recap_text
        text photo_path
        jsonb quiz_payload
        bool ai_verified
        text ai_feedback
    }
    REACTIONS {
        uuid id PK
        uuid session_id FK
        uuid user_id FK
        text kind
        timestamptz created_at
    }
    WEEKLY_STATS {
        uuid squad_id PK,FK
        uuid user_id PK,FK
        date week_start
        int raw_minutes
        int capped_minutes
        int base_pts
        int improvement_bonus_pts
        int total_pts
    }
```

### Key Field Notes
- `SQUADS.max_members`: Default `12` (enforced on join via server check / DB trigger).
- `SQUADS.daily_cap_minutes`: Default `360` (6 hrs), squad-configurable between `360–480` (6–8 hrs).
- `FOCUS_SESSIONS.status`: `active | paused | completed | abandoned`.
- `PROOFS.proof_type`: `photo | ai_recap | ai_quiz | honor_only`.
- `FOCUS_SESSIONS.verification_multiplier`: `1.0` (verified), `0.5` (honor-only fallback), `0.0` (flagged / abandoned).
- `REACTIONS.kind`: `vouch | cheer | cap` (triggers gentle prompt if a friend taps `"cap"`).

---

## 3. Session & Verification Flow

```mermaid
sequenceDiagram
    participant U as Student
    participant App as Next.js Client
    participant Srv as Server API
    participant DB as Postgres
    participant AI as Gemini API

    U->>App: Pick subject + goal, click Start
    App->>Srv: POST /api/sessions/start
    Srv->>DB: Insert active session (+ fast-start flag)
    DB-->>App: Session ID + Realtime broadcast ("Active")

    loop Every 25 min block
        App->>U: Gentle "Still going?" pulse
        U->>App: 1-tap confirm
        App->>Srv: POST /api/sessions/:id/heartbeat
        Srv->>DB: Update last_heartbeat_at & active_minutes
    end

    U->>App: Finish Session -> 15s Checkout
    alt Photo Proof
        App->>Srv: Upload compressed image to Storage
        Srv->>DB: Save proof (verified)
    else AI Recap or 1-Q Quiz
        App->>Srv: Submit 2-sentence recap / quiz answer
        Srv->>AI: Evaluate specificity & correctness (JSON)
        AI-->>Srv: { verified: true/false, feedback }
        Srv->>DB: Save proof + feedback
    else Skip (Honor Only)
        App->>Srv: Complete without proof
        Srv->>DB: Save honor_only (0.5x multiplier)
    end

    Srv->>Srv: Run Scoring Engine (daily cap + bonus)
    Srv->>DB: Persist awarded_pts + update weekly_stats
    DB-->>App: Push receipt card to Squad Feed
```

---

## 4. Scoring Engine (Deterministic Server-Side Logic)

All point calculations run on the **server** when a session completes — clients never submit point values.

```text
1. Elapsed Time Clamp
   - active_minutes = sum of confirmed heartbeat intervals (auto-pause if missed)
   - remaining_cap = max(0, squad.daily_cap_minutes - user_minutes_logged_today)
   - billable_minutes = min(active_minutes, remaining_cap)

2. Base Deep-Work Points
   - base_pts = billable_minutes * 1

3. Verification Multiplier
   - verified (photo / AI recap / AI quiz) = 1.0x
   - honor_only (skipped checkout)          = 0.5x
   - disputed ("Cap?" unresolved)           = temporarily pending

4. Anti-Procrastination Bonuses
   - ignition_bonus    = +30 pts (first session of day started <= 5m after creating task)
   - consistency_bonus = +40 pts (hit modest daily goal on 4+ days this week)

5. Personal Improvement Bonus (weekly, anti-sandbagging)
   - baseline = max(60 min/day, rolling_14_day_avg_minutes)   // 1 hr floor stops 0-hr sandbagging
   - delta_ratio = (current_week_avg - baseline) / baseline
   - improvement_multiplier = clamp(delta_ratio, 0, 0.25)     // capped at +25% bonus
   - improvement_bonus_pts = round(weekly_base_pts * improvement_multiplier)

6. Total Score
   - user_weekly_total = weekly_base_pts + bonuses + improvement_bonus_pts
   - squad_weekly_total = sum(user_weekly_total across members)
```

> **Personal Stats vs. Leaderboard:** Minutes logged past the 6–8 hr daily cap still save in `raw_minutes` for personal history, but contribute **0 points** to the leaderboard and co-op bar.

---

## 5. API Endpoints (Minimal Surface)

| Method & Route | Purpose |
| :--- | :--- |
| `POST /api/squads` | Create a squad (auto-generates invite code, configurable 6–8 hr cap). |
| `POST /api/squads/join` | Join via invite code (enforces `max_members = 12`). |
| `GET /api/squads/:id/dashboard` | Returns weekly leaderboard, co-op progress bar, live active members, and recent receipts. |
| `POST /api/sessions/start` | Starts a focus block; checks if user qualifies for the fast-start Ignition bonus. |
| `POST /api/sessions/:id/heartbeat` | Confirms active focus block; server validates time delta so clients can't jump forward. |
| `POST /api/sessions/:id/quiz` | Calls LLM to generate 1 fast recall question from the student's topic/goal. |
| `POST /api/sessions/:id/complete` | Runs verification (photo / AI recap / quiz / honor), calculates capped score, posts receipt. |
| `POST /api/sessions/:id/react` | Adds `vouch`, `cheer`, or `cap` reaction; notifies owner if challenged. |

---

## 6. Security, Privacy & Anti-Cheat

- **Row Level Security (RLS):** Users can only read squads, sessions, feed receipts, and signed photo URLs for squads they belong to — zero public internet exposure.
- **No creepy surveillance:** No continuous webcam, no screen recording, no keylogging. Proof photos are optional (AI recap/quiz works equally well) and can auto-expire after 14 days via a Storage cleanup rule.
- **Server-trusted timestamps:** Duration is computed from server-recorded `started_at` and `last_heartbeat_at`, never from client-supplied elapsed time.
- **LLM safety/reliability:** Use strict JSON schemas (`{ "verified": boolean, "confidence": number, "feedback": string }`) with low timeout and automatic fallback to `honor_only` (never blocking a user from finishing a session if the API blips).

---

## 7. Suggested Repo Structure

```text
EducationHackathon/
├── app/
│   ├── (auth)/login/page.tsx
│   ├── dashboard/page.tsx         # Squad leaderboard + co-op bar + feed
│   ├── focus/page.tsx             # Active timer + heartbeat + checkout modal
│   ├── squads/join/page.tsx       # Create / join squad via code
│   └── api/
│       ├── squads/
│       └── sessions/
├── components/
│   ├── FocusTimer.tsx
│   ├── CheckoutModal.tsx          # Photo / AI Recap / 1-Q Quiz / Skip
│   ├── SquadLeaderboard.tsx       # Shows base + capped + improvement delta
│   ├── CoopProgressBar.tsx
│   └── ReceiptCard.tsx            # Feed item with Vouch / Cheer / Cap?
├── lib/
│   ├── supabase/                  # Client + server helpers
│   ├── scoring.ts                 # Pure, unit-testable scoring & cap engine
│   └── verify.ts                  # LLM prompt + JSON validation
└── supabase/
    └── schema.sql                 # Tables, constraints, RLS policies
```

---

## 8. Hackathon Build Order (MVP First)

1. **Core Loop (Hours 1–4):** Auth, create/join squad (12-member cap), start/stop timer with server timestamps, `scoring.ts` with 6 hr cap.
2. **Verification (Hours 4–8):** Checkout modal supporting *Photo Upload* + *AI Recap / 1-Q Quiz* via Gemini.
3. **Social Layer (Hours 8–12):** Weekly leaderboard (showing improvement bonus tag), Co-Op bar, Realtime Squad Feed with `Vouch` / `Cheer` / `Cap?` buttons.
4. **Demo Polish (Last Hours):** Seed a realistic 6–8 person demo squad (with one "grinder" capped at 6 hrs and one "comeback" student overtaking via improvement bonus), plus a fast **30-second demo timer mode** for judges.

### Nice-to-Have Stretch Goals
- **"Ignition" Task Shrinker:** Paste an assignment prompt → LLM generates a 2-minute first step before starting the timer.
- **Live Co-Op Bonus:** +10% badge when 2+ squad members run overlapping focus sessions.
- **Optional Chrome Extension:** Sends lightweight tab-switch / focus-ratio stats during web study sessions.
- **Scheduled Reset:** Monday `pg_cron` / Vercel Cron job archiving `weekly_stats` and handing out weekly squad badges.
