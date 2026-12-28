# Vouch — 5-Minute Supabase Setup Guide

Vouch works **out of the box in Demo & Local mode** without any backend keys. Connect Supabase whenever you're ready for real accounts, live cross-device squad feeds, private proof photos, and Realtime reactions.

---

## 1. Create a Supabase project (1 min)
1. Go to [supabase.com](https://supabase.com) and click **New project**.
2. Choose a name (e.g. `vouch-squad`), a strong database password, and the region closest to you.
3. Wait ~60 seconds for the project to finish provisioning.

## 2. Run the database schema (1 min)
1. In the Supabase dashboard, open **SQL Editor → New query**.
2. Copy the entire contents of [`supabase/schema.sql`](./supabase/schema.sql) and paste it in.
3. Click **Run**.

This creates:
- Tables: `profiles`, `squads` (max 12 members trigger + 360–480 min daily cap check), `squad_members`, `focus_sessions`, `proofs`, `reactions` (`vouch` / `cap` / `cheer`), and `comments`.
- View: `weekly_stats` (`security_invoker = true`, matching `src/lib/scoring.ts`).
- Strict **Row Level Security (RLS)** policies scoped to squad members only.
- RPCs: `create_squad_with_owner` and `join_squad_by_code` (atomic, invite-code gated).
- Private Storage bucket: `proof-photos` (JPEG/PNG/WebP, 5 MB max, squad-only signed URLs).
- Realtime publication for live squad updates.

## 3. Enable Auth & verify Realtime (1 min)
1. Open **Authentication → Providers**:
   - **Email** (OTP / Magic Link) is enabled by default — leave **Confirm email** on for production or disable briefly for fast hackathon demos.
   - Optional: enable **Anonymous Sign-Ins** (**Authentication → Sign In / Up → Allow anonymous sign-ins**) for instant 1-tap onboarding without email.
2. Open **Database → Publications → `supabase_realtime`** and confirm `profiles`, `squad_members`, `focus_sessions`, `proofs`, `reactions`, and `comments` are toggled ON (the SQL script already adds them).

## 4. Add environment variables locally (1 min)
1. Open **Project Settings → API** and copy:
   - **Project URL**
   - **anon public key** (safe for the browser when RLS is enabled)
2. Copy `.env.example` to `.env.local` in the repo root:
   ```powershell
   Copy-Item .env.example .env.local
   ```
3. Fill in `.env.local`:
   ```env
   VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
   VITE_SUPABASE_ANON_KEY=<your-anon-key>
   GEMINI_API_KEY=<your-gemini-api-key>
   ```
   > **Security note:** Never prefix `GEMINI_API_KEY` with `VITE_`. It belongs only on the server (`api/verify.ts`).

4. Restart `npm run dev` so Vite picks up the new `VITE_*` variables.

## 5. Add environment variables in Vercel (1 min)
1. Open your project in **Vercel → Settings → Environment Variables**.
2. Add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `GEMINI_API_KEY`
3. Trigger a redeploy so the client bundle receives the updated `VITE_*` values and `/api/verify` receives `GEMINI_API_KEY`.

---

## Troubleshooting
- **App still says Local mode:** Make sure `.env.local` uses exact names `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, has no placeholder text, and restart the dev server.
- **`join_squad_by_code` fails with "Squad is full":** Squads are strictly capped at 12 members by the `trg_enforce_squad_max_members` trigger.
- **Proof photo won't load:** The `proof-photos` bucket is private by design. Photos are uploaded to `<squad_id>/<user_id>/<filename>` and read via short-lived signed URLs from `fetchSquadStateRemote` / `uploadProofPhotoRemote`.
- **Optional 14-day photo cleanup:** In **Storage → Policies** or a scheduled Supabase Edge Function, delete objects in `proof-photos` older than 14 days to match the privacy policy in `ARCHITECTURE.md`.
