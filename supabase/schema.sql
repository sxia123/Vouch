-- Vouch — Anti-Procrastination Squad Leaderboard
-- Complete Supabase Postgres schema, RLS policies, Storage policies, RPCs, and Realtime setup.
-- Run this entire file in the Supabase SQL Editor (Project → SQL Editor → New query).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Utility functions
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (char_length(trim(username)) between 2 and 40),
  display_name text not null check (char_length(trim(display_name)) between 1 and 60),
  avatar_gradient text not null default 'linear-gradient(135deg, #f97316, #ec4899 55%, #8b5cf6)',
  avatar_url text,
  major text not null default '' check (char_length(major) <= 80),
  bio text not null default '' check (char_length(bio) <= 240),
  baseline_minutes_per_day integer not null default 90 check (baseline_minutes_per_day between 0 and 720),
  streak_days integer not null default 0 check (streak_days >= 0),
  is_live boolean not null default false,
  live_subject text check (live_subject is null or char_length(live_subject) <= 80),
  live_minutes integer check (live_minutes is null or live_minutes >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.squads (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 60),
  invite_code text not null unique check (char_length(trim(invite_code)) between 4 and 24),
  created_by uuid references public.profiles (id) on delete set null,
  max_members integer not null default 12 check (max_members between 2 and 12),
  daily_cap_minutes integer not null default 360 check (daily_cap_minutes between 360 and 480),
  weekly_coop_target_pts integer not null default 2400 check (weekly_coop_target_pts > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.squad_members (
  squad_id uuid not null references public.squads (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  joined_at timestamptz not null default now(),
  primary key (squad_id, user_id)
);

create table if not exists public.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  squad_id uuid not null references public.squads (id) on delete cascade,
  subject text not null check (char_length(trim(subject)) between 1 and 80),
  goal_text text not null default '' check (char_length(goal_text) <= 240),
  status text not null default 'completed' check (status in ('active', 'paused', 'completed', 'abandoned')),
  started_at timestamptz not null default now(),
  last_heartbeat_at timestamptz not null default now(),
  ended_at timestamptz,
  active_minutes integer not null default 0 check (active_minutes between 0 and 720),
  billable_minutes integer not null default 0 check (billable_minutes between 0 and 480),
  was_capped boolean not null default false,
  base_pts integer not null default 0 check (base_pts >= 0),
  flat_bonus_pts integer not null default 0 check (flat_bonus_pts >= 0),
  awarded_pts integer not null default 0 check (awarded_pts >= 0),
  verification_multiplier numeric(3, 2) not null default 1.00 check (verification_multiplier in (0.00, 0.50, 1.00)),
  started_fast_bonus boolean not null default false,
  coop_verified boolean not null default false,
  coop_partner text check (coop_partner is null or char_length(coop_partner) <= 60),
  visual jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint billable_le_active check (billable_minutes <= active_minutes),
  constraint ended_at_not_before_started check (ended_at is null or ended_at >= started_at)
);

create table if not exists public.proofs (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique references public.focus_sessions (id) on delete cascade,
  proof_type text not null check (proof_type in ('photo', 'ai_recap', 'ai_quiz', 'honor_only')),
  recap_text text not null default '' check (char_length(recap_text) <= 1000),
  photo_path text check (
    photo_path is null
    or (
      char_length(photo_path) between 3 and 512
      and photo_path !~ '\.\.'
      and photo_path !~ '^[\\/]'
      and photo_path !~ '\\'
      and photo_path !~* '^(https?|data|javascript|blob|file):'
      and photo_path ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/[A-Za-z0-9._-]+$'
    )
  ),
  quiz_payload jsonb,
  ai_verified boolean not null default false,
  ai_feedback text not null default '' check (char_length(ai_feedback) <= 500),
  created_at timestamptz not null default now()
);

create table if not exists public.reactions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.focus_sessions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('vouch', 'cap', 'cheer')),
  created_at timestamptz not null default now(),
  unique (session_id, user_id, kind)
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.focus_sessions (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  text text not null check (char_length(trim(text)) between 1 and 500),
  created_at timestamptz not null default now()
);

-- Indexes for feed & leaderboard performance
create index if not exists idx_squad_members_user on public.squad_members (user_id);
create index if not exists idx_focus_sessions_squad_created on public.focus_sessions (squad_id, created_at desc);
create index if not exists idx_focus_sessions_squad_user_started on public.focus_sessions (squad_id, user_id, started_at);
create index if not exists idx_reactions_session on public.reactions (session_id);
create index if not exists idx_comments_session_created on public.comments (session_id, created_at asc);

-- ---------------------------------------------------------------------------
-- Triggers: updated_at, max_members=12 enforcement, auto-profile on signup
-- ---------------------------------------------------------------------------

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_squads_updated_at on public.squads;
create trigger trg_squads_updated_at
  before update on public.squads
  for each row execute function public.set_updated_at();

drop trigger if exists trg_focus_sessions_updated_at on public.focus_sessions;
create trigger trg_focus_sessions_updated_at
  before update on public.focus_sessions
  for each row execute function public.set_updated_at();

create or replace function public.enforce_squad_max_members()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_max_members integer;
  v_current_count integer;
begin
  -- Lock the squad row to prevent concurrent joins bypassing the cap.
  select s.max_members
    into v_max_members
  from public.squads s
  where s.id = new.squad_id
  for update;

  if v_max_members is null then
    raise exception 'Squad % does not exist', new.squad_id
      using errcode = '23503';
  end if;

  -- Allow idempotent ON CONFLICT DO NOTHING inserts for existing members even when full.
  if exists (
    select 1
    from public.squad_members sm
    where sm.squad_id = new.squad_id
      and sm.user_id = new.user_id
  ) then
    return new;
  end if;

  select count(*)
    into v_current_count
  from public.squad_members sm
  where sm.squad_id = new.squad_id;

  if v_current_count >= v_max_members then
    raise exception 'Squad is full (max % members)', v_max_members
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_squad_max_members on public.squad_members;
create trigger trg_enforce_squad_max_members
  before insert on public.squad_members
  for each row execute function public.enforce_squad_max_members();

-- Guard squad_members updates against self-promotion to owner/admin
create or replace function public.guard_squad_member_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_created_by uuid;
begin
  -- Never allow re-pointing membership rows across squads or users
  if new.squad_id <> old.squad_id or new.user_id <> old.user_id then
    raise exception 'Cannot reassign squad membership identity'
      using errcode = '42501';
  end if;

  if new.role <> old.role then
    if not public.is_squad_admin(old.squad_id) then
      raise exception 'Only squad admins can change member roles'
        using errcode = '42501';
    end if;

    select s.created_by into v_created_by
    from public.squads s
    where s.id = old.squad_id;

    if (new.role = 'owner' or old.role = 'owner') and v_created_by is distinct from auth.uid() then
      raise exception 'Only the squad creator can assign or revoke owner role'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_squad_member_update on public.squad_members;
create trigger trg_guard_squad_member_update
  before update on public.squad_members
  for each row execute function public.guard_squad_member_update();

-- Prevent direct client edits to server-managed streak & comeback baseline fields
create or replace function public.guard_profile_protected_columns()
returns trigger
language plpgsql
as $$
begin
  if coalesce(auth.role(), '') = 'authenticated' then
    if tg_op = 'INSERT' then
      if new.streak_days <> 0 or new.baseline_minutes_per_day <> 90 then
        raise exception 'streak_days and baseline_minutes_per_day cannot be set directly by clients'
          using errcode = '42501';
      end if;
    elsif tg_op = 'UPDATE' then
      if new.streak_days is distinct from old.streak_days then
        raise exception 'streak_days cannot be modified directly by clients'
          using errcode = '42501';
      end if;
      if new.baseline_minutes_per_day is distinct from old.baseline_minutes_per_day then
        raise exception 'baseline_minutes_per_day cannot be modified directly by clients'
          using errcode = '42501';
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_profile_protected_columns on public.profiles;
create trigger trg_guard_profile_protected_columns
  before insert or update on public.profiles
  for each row execute function public.guard_profile_protected_columns();

-- Prevent score forging, cap bypass, identity reassignment, and future-dated sessions
create or replace function public.validate_focus_session_integrity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_daily_cap integer;
  v_expected_base integer;
  v_max_flat integer;
  v_session_day date;
  v_existing_billable integer;
  v_elapsed_minutes numeric;
begin
  if tg_op = 'UPDATE' then
    if new.user_id <> old.user_id or new.squad_id <> old.squad_id then
      raise exception 'Cannot reassign focus session user_id or squad_id'
        using errcode = '42501';
    end if;
  end if;

  select s.daily_cap_minutes
    into v_daily_cap
  from public.squads s
  where s.id = new.squad_id;

  if v_daily_cap is null then
    raise exception 'Squad % does not exist', new.squad_id
      using errcode = '23503';
  end if;

  if new.active_minutes < 0 or new.active_minutes > 720 then
    raise exception 'active_minutes must be between 0 and 720'
      using errcode = '22023';
  end if;

  if new.billable_minutes < 0
     or new.billable_minutes > new.active_minutes
     or new.billable_minutes > v_daily_cap then
    raise exception 'billable_minutes (%) exceeds active_minutes (%) or squad daily cap (%)',
      new.billable_minutes, new.active_minutes, v_daily_cap
      using errcode = '22023';
  end if;

  if new.verification_multiplier not in (0.00, 0.50, 1.00) then
    raise exception 'verification_multiplier must be 0.00, 0.50, or 1.00'
      using errcode = '22023';
  end if;

  if new.ended_at is not null and new.ended_at > now() + interval '5 minutes' then
    raise exception 'ended_at cannot be more than 5 minutes in the future'
      using errcode = '22023';
  end if;

  if new.started_at > now() + interval '5 minutes' then
    raise exception 'started_at cannot be more than 5 minutes in the future'
      using errcode = '22023';
  end if;

  if new.ended_at is not null and new.ended_at < new.started_at then
    raise exception 'ended_at cannot be earlier than started_at'
      using errcode = '22023';
  end if;

  if new.ended_at is not null then
    v_elapsed_minutes := extract(epoch from (new.ended_at - new.started_at)) / 60.0;
    if v_elapsed_minutes + 5 < new.active_minutes then
      raise exception 'active_minutes (%) exceeds session elapsed window (% min)',
        new.active_minutes, round(v_elapsed_minutes)::integer
        using errcode = '22023';
    end if;
    if tg_op = 'UPDATE'
       and (new.started_at is distinct from old.started_at or new.ended_at is distinct from old.ended_at)
       and v_elapsed_minutes > new.active_minutes + 5 then
      raise exception 'Updated session window (% min) cannot exceed active_minutes (%) plus 5m slack',
        round(v_elapsed_minutes)::integer, new.active_minutes
        using errcode = '22023';
    end if;
    if v_elapsed_minutes > new.active_minutes + 180 then
      raise exception 'Session window (% min) exceeds active_minutes (%) plus pause slack',
        round(v_elapsed_minutes)::integer, new.active_minutes
        using errcode = '22023';
    end if;
  end if;

  if new.status = 'completed' then
    v_session_day := timezone('utc', coalesce(new.ended_at, new.started_at))::date;
    -- Serialize cumulative daily-cap checks per (squad, user, UTC day).
    perform pg_advisory_xact_lock(
      hashtext(new.squad_id::text || ':' || new.user_id::text || ':' || v_session_day::text)
    );

    select coalesce(sum(fs.billable_minutes), 0)::integer
      into v_existing_billable
    from public.focus_sessions fs
    where fs.squad_id = new.squad_id
      and fs.user_id = new.user_id
      and fs.status = 'completed'
      and fs.id is distinct from new.id
      and timezone('utc', coalesce(fs.ended_at, fs.started_at))::date = v_session_day;

    if v_existing_billable + new.billable_minutes > v_daily_cap then
      raise exception 'Daily billable_minutes cap exceeded (% existing + % new > % cap)',
        v_existing_billable, new.billable_minutes, v_daily_cap
        using errcode = '22023';
    end if;
  end if;

  v_expected_base := round(new.billable_minutes * new.verification_multiplier)::integer;
  if new.base_pts < 0 or new.base_pts > v_expected_base then
    raise exception 'base_pts (%) cannot exceed expected base (%)', new.base_pts, v_expected_base
      using errcode = '22023';
  end if;

  v_max_flat := case
    when new.billable_minutes > 0 then
      (case when new.started_fast_bonus and new.active_minutes >= 10 then round(30 * new.verification_multiplier)::integer else 0 end)
      + (case when new.coop_verified then round(v_expected_base * 0.1)::integer else 0 end)
    else 0
  end;

  if new.flat_bonus_pts < 0 or new.flat_bonus_pts > v_max_flat then
    raise exception 'flat_bonus_pts (%) must be between 0 and %', new.flat_bonus_pts, v_max_flat
      using errcode = '22023';
  end if;

  if new.awarded_pts < 0 or new.awarded_pts > (new.base_pts + new.flat_bonus_pts) then
    raise exception 'awarded_pts (%) exceeds base_pts + flat_bonus_pts (%)',
      new.awarded_pts, (new.base_pts + new.flat_bonus_pts)
      using errcode = '22023';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_validate_focus_session_integrity on public.focus_sessions;
create trigger trg_validate_focus_session_integrity
  before insert or update on public.focus_sessions
  for each row execute function public.validate_focus_session_integrity();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fallback_suffix text;
  v_display text;
  v_username text;
begin
  v_fallback_suffix := substr(replace(new.id::text, '-', ''), 1, 8);
  v_display := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Student ' || upper(substr(v_fallback_suffix, 1, 4))
  );
  v_username := lower(
    regexp_replace(
      coalesce(nullif(trim(new.raw_user_meta_data ->> 'username'), ''), v_display),
      '[^a-zA-Z0-9_]+',
      '',
      'g'
    )
  );
  if char_length(v_username) < 2 then
    v_username := 'user_' || v_fallback_suffix;
  end if;
  -- Guarantee uniqueness if display name collides
  if exists (select 1 from public.profiles where username = v_username) then
    v_username := substr(v_username, 1, 30) || '_' || substr(v_fallback_suffix, 1, 6);
  end if;

  insert into public.profiles (id, username, display_name)
  values (new.id, v_username, substr(v_display, 1, 60))
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Weekly stats view (security_invoker preserves caller RLS!)
-- ---------------------------------------------------------------------------

create or replace view public.weekly_stats
with (security_invoker = true)
as
with session_rollups as (
  select
    sm.squad_id,
    sm.user_id,
    date_trunc('week', timezone('utc', now()))::date as week_start,
    coalesce(sum(fs.active_minutes), 0)::integer as raw_minutes,
    coalesce(sum(fs.billable_minutes), 0)::integer as capped_minutes,
    coalesce(sum(fs.base_pts), 0)::integer as base_pts,
    coalesce(sum(fs.flat_bonus_pts), 0)::integer as flat_bonus_pts,
    count(distinct timezone('utc', coalesce(fs.ended_at, fs.started_at))::date)::integer as days_active,
    count(fs.id)::integer as sessions_count
  from public.squad_members sm
  left join public.focus_sessions fs
    on fs.squad_id = sm.squad_id
    and fs.user_id = sm.user_id
    and fs.status = 'completed'
    and timezone('utc', coalesce(fs.ended_at, fs.started_at)) >= date_trunc('week', timezone('utc', now()))
  group by sm.squad_id, sm.user_id
),
scored as (
  select
    r.squad_id,
    r.user_id,
    r.week_start,
    r.raw_minutes,
    r.capped_minutes,
    r.base_pts,
    r.flat_bonus_pts,
    r.days_active,
    r.sessions_count,
    greatest(60, coalesce(p.baseline_minutes_per_day, 60))::numeric as baseline_floor_minutes,
    greatest(1, extract(isodow from timezone('utc', now())))::numeric as days_elapsed
  from session_rollups r
  join public.profiles p on p.id = r.user_id
)
select
  s.squad_id,
  s.user_id,
  s.week_start,
  s.raw_minutes,
  s.capped_minutes,
  s.base_pts,
  round(
    s.base_pts * least(
      0.25,
      greatest(0.0, ((s.capped_minutes / s.days_elapsed) - s.baseline_floor_minutes) / s.baseline_floor_minutes)
    )
  )::integer as improvement_bonus_pts,
  (case when s.days_active >= 4 then 40 else 0 end)::integer as consistency_bonus_pts,
  s.flat_bonus_pts,
  s.days_active,
  s.sessions_count,
  (
    s.base_pts
    + s.flat_bonus_pts
    + round(
        s.base_pts * least(
          0.25,
          greatest(0.0, ((s.capped_minutes / s.days_elapsed) - s.baseline_floor_minutes) / s.baseline_floor_minutes)
        )
      )::integer
    + (case when s.days_active >= 4 then 40 else 0 end)
  )::integer as total_pts
from scored s;

-- ---------------------------------------------------------------------------
-- Row Level Security (RLS) helpers (SECURITY DEFINER avoids recursion)
-- ---------------------------------------------------------------------------

create or replace function public.is_squad_member(target_squad_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.squad_members sm
    where sm.squad_id = target_squad_id
      and sm.user_id = auth.uid()
  );
$$;

create or replace function public.shares_squad_with(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.squad_members mine
    join public.squad_members theirs on theirs.squad_id = mine.squad_id
    where mine.user_id = auth.uid()
      and theirs.user_id = target_user_id
  );
$$;

create or replace function public.is_session_in_user_squad(target_session_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.focus_sessions fs
    join public.squad_members sm on sm.squad_id = fs.squad_id
    where fs.id = target_session_id
      and sm.user_id = auth.uid()
  );
$$;

create or replace function public.is_session_owner(target_session_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.focus_sessions fs
    where fs.id = target_session_id
      and fs.user_id = auth.uid()
  );
$$;

create or replace function public.is_squad_admin(target_squad_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.squad_members sm
    where sm.squad_id = target_squad_id
      and sm.user_id = auth.uid()
      and sm.role in ('owner', 'admin')
  );
$$;

-- Safe UUID helper for storage folder names
create or replace function public.try_cast_uuid(val text)
returns uuid
language plpgsql
immutable
as $$
begin
  if val is null or val !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return null;
  end if;
  return val::uuid;
end;
$$;

-- ---------------------------------------------------------------------------
-- Atomic RPCs for squad creation & invite-code join
-- ---------------------------------------------------------------------------

create or replace function public.create_squad_with_owner(
  p_name text,
  p_invite_code text,
  p_daily_cap_minutes integer default 360,
  p_weekly_coop_target_pts integer default 2400
)
returns public.squads
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_squad public.squads;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_daily_cap_minutes < 360 or p_daily_cap_minutes > 480 then
    raise exception 'daily_cap_minutes must be between 360 and 480' using errcode = '22023';
  end if;

  insert into public.squads (name, invite_code, created_by, max_members, daily_cap_minutes, weekly_coop_target_pts)
  values (
    trim(p_name),
    upper(trim(p_invite_code)),
    v_user_id,
    12,
    p_daily_cap_minutes,
    greatest(100, p_weekly_coop_target_pts)
  )
  returning * into v_squad;

  insert into public.squad_members (squad_id, user_id, role)
  values (v_squad.id, v_user_id, 'owner')
  on conflict (squad_id, user_id) do nothing;

  return v_squad;
end;
$$;

create or replace function public.join_squad_by_code(p_invite_code text)
returns public.squads
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_code text := upper(trim(coalesce(p_invite_code, '')));
  v_squad public.squads;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if char_length(v_code) < 4 then
    raise exception 'Invalid invite code' using errcode = '22023';
  end if;

  select *
    into v_squad
  from public.squads
  where upper(invite_code) = v_code
  for update;

  if v_squad.id is null then
    raise exception 'No squad found for invite code %', v_code using errcode = 'P0002';
  end if;

  -- Idempotent if already joined; otherwise trigger enforces max_members = 12
  insert into public.squad_members (squad_id, user_id, role)
  values (v_squad.id, v_user_id, 'member')
  on conflict (squad_id, user_id) do nothing;

  return v_squad;
end;
$$;

revoke execute on function public.create_squad_with_owner(text, text, integer, integer) from public, anon;
grant execute on function public.create_squad_with_owner(text, text, integer, integer) to authenticated;

revoke execute on function public.join_squad_by_code(text) from public, anon;
grant execute on function public.join_squad_by_code(text) to authenticated;

-- Atomic Cap? resolution RPC: allows session owner to clear Cap? checks on their
-- own receipt without loosening general reactions DELETE RLS.
create or replace function public.resolve_session_cap(
  p_session_id uuid,
  p_note text default '',
  p_photo_path text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_squad_id uuid;
  v_active_minutes integer;
  v_billable_minutes integer;
  v_started_fast_bonus boolean;
  v_coop_verified boolean;
  v_new_base_pts integer;
  v_new_flat_bonus_pts integer;
  v_new_awarded_pts integer;
  v_note text := left(trim(coalesce(p_note, '')), 500);
  v_feedback text;
  v_comment_id uuid;
  v_comment_created_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if v_note = '' and p_photo_path is null then
    raise exception 'Provide a note or proof photo to resolve a Cap? check'
      using errcode = '22023';
  end if;

  select fs.squad_id, fs.active_minutes, fs.billable_minutes, fs.started_fast_bonus, fs.coop_verified
    into v_squad_id, v_active_minutes, v_billable_minutes, v_started_fast_bonus, v_coop_verified
  from public.focus_sessions fs
  where fs.id = p_session_id
    and fs.user_id = v_user_id;

  if v_squad_id is null then
    raise exception 'Only the session owner can resolve a Cap? check' using errcode = '42501';
  end if;

  if p_photo_path is not null then
    if p_photo_path !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/[A-Za-z0-9._-]+$'
       or p_photo_path ~ '\.\.'
       or left(p_photo_path, char_length(v_squad_id::text || '/' || v_user_id::text || '/'))
          <> (v_squad_id::text || '/' || v_user_id::text || '/') then
      raise exception 'Invalid proof photo path' using errcode = '22023';
    end if;
  end if;

  v_feedback := case
    when char_length(v_note) > 0 then 'Cap? resolved: ' || left(v_note, 460)
    else 'Cap? resolved with extra proof.'
  end;

  insert into public.proofs (
    session_id,
    proof_type,
    recap_text,
    photo_path,
    ai_verified,
    ai_feedback
  )
  values (
    p_session_id,
    case when p_photo_path is not null then 'photo' else 'ai_recap' end,
    left(v_note, 1000),
    p_photo_path,
    true,
    left(v_feedback, 500)
  )
  on conflict (session_id) do update
  set
    ai_verified = true,
    ai_feedback = left(v_feedback, 500),
    photo_path = coalesce(excluded.photo_path, public.proofs.photo_path),
    proof_type = case
      when excluded.photo_path is not null then 'photo'
      when public.proofs.proof_type = 'honor_only' then 'ai_recap'
      else public.proofs.proof_type
    end;

  v_new_base_pts := v_billable_minutes;
  v_new_flat_bonus_pts := case
    when v_billable_minutes > 0 then
      (case when v_started_fast_bonus and v_active_minutes >= 10 then 30 else 0 end)
      + (case when v_coop_verified then round(v_billable_minutes * 0.1)::integer else 0 end)
    else 0
  end;
  v_new_awarded_pts := v_new_base_pts + v_new_flat_bonus_pts;

  update public.focus_sessions
  set
    verification_multiplier = 1.00,
    base_pts = v_new_base_pts,
    flat_bonus_pts = v_new_flat_bonus_pts,
    awarded_pts = v_new_awarded_pts
  where id = p_session_id
    and user_id = v_user_id;

  delete from public.reactions
  where session_id = p_session_id
    and kind = 'cap';

  if char_length(v_note) > 0 then
    insert into public.comments (session_id, author_id, text)
    values (p_session_id, v_user_id, v_note)
    returning id, created_at into v_comment_id, v_comment_created_at;
  end if;

  return jsonb_build_object(
    'resolved', true,
    'comment_id', v_comment_id,
    'comment_created_at', v_comment_created_at,
    'verification_multiplier', 1.00,
    'base_pts', v_new_base_pts,
    'flat_bonus_pts', v_new_flat_bonus_pts,
    'awarded_pts', v_new_awarded_pts
  );
end;
$$;

revoke execute on function public.resolve_session_cap(uuid, text, text) from public, anon;
grant execute on function public.resolve_session_cap(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Explicit Least-Privilege Grants (required for PostgREST + RLS enforcement)
-- ---------------------------------------------------------------------------

grant usage on schema public to authenticated;

grant select, insert, update on table public.profiles to authenticated;
grant select, insert, update, delete on table public.squads to authenticated;
grant select, insert, update, delete on table public.squad_members to authenticated;
grant select, insert, update, delete on table public.focus_sessions to authenticated;
grant select, insert, update, delete on table public.proofs to authenticated;
grant select, insert, delete on table public.reactions to authenticated;
grant select, insert, delete on table public.comments to authenticated;
grant select on table public.weekly_stats to authenticated;

revoke all on table public.profiles from anon;
revoke all on table public.squads from anon;
revoke all on table public.squad_members from anon;
revoke all on table public.focus_sessions from anon;
revoke all on table public.proofs from anon;
revoke all on table public.reactions from anon;
revoke all on table public.comments from anon;
revoke all on table public.weekly_stats from anon;

-- ---------------------------------------------------------------------------
-- Enable Row Level Security on all tables
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.squads enable row level security;
alter table public.squad_members enable row level security;
alter table public.focus_sessions enable row level security;
alter table public.proofs enable row level security;
alter table public.reactions enable row level security;
alter table public.comments enable row level security;

-- PROFILES: visible only to self or users sharing at least one squad
drop policy if exists profiles_select_squad on public.profiles;
create policy profiles_select_squad on public.profiles
  for select using (
    id = auth.uid()
    or public.shares_squad_with(id)
  );

drop policy if exists profiles_insert_self on public.profiles;
create policy profiles_insert_self on public.profiles
  for insert with check (id = auth.uid());

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update using (id = auth.uid())
  with check (id = auth.uid());

-- SQUADS: strictly visible to members (and creator before atomic membership insert)
drop policy if exists squads_select_member on public.squads;
create policy squads_select_member on public.squads
  for select using (
    created_by = auth.uid()
    or public.is_squad_member(id)
  );

drop policy if exists squads_insert_auth on public.squads;
create policy squads_insert_auth on public.squads
  for insert with check (
    auth.uid() is not null
    and created_by = auth.uid()
  );

drop policy if exists squads_update_admin on public.squads;
create policy squads_update_admin on public.squads
  for update using (public.is_squad_admin(id))
  with check (public.is_squad_admin(id));

drop policy if exists squads_delete_owner on public.squads;
create policy squads_delete_owner on public.squads
  for delete using (created_by = auth.uid());

-- SQUAD_MEMBERS: members can see fellow members; direct insert only for squad creator;
-- joining an existing squad MUST go through public.join_squad_by_code(invite_code).
drop policy if exists squad_members_select_member on public.squad_members;
create policy squad_members_select_member on public.squad_members
  for select using (public.is_squad_member(squad_id));

drop policy if exists squad_members_insert_owner on public.squad_members;
create policy squad_members_insert_owner on public.squad_members
  for insert with check (
    user_id = auth.uid()
    and role = 'owner'
    and exists (
      select 1 from public.squads s
      where s.id = squad_id
        and s.created_by = auth.uid()
    )
  );

drop policy if exists squad_members_update_admin on public.squad_members;
create policy squad_members_update_admin on public.squad_members
  for update using (public.is_squad_admin(squad_id))
  with check (public.is_squad_admin(squad_id));

drop policy if exists squad_members_delete_self_or_admin on public.squad_members;
create policy squad_members_delete_self_or_admin on public.squad_members
  for delete using (
    user_id = auth.uid()
    or (public.is_squad_admin(squad_id) and role <> 'owner')
  );

-- FOCUS_SESSIONS: scoped strictly to squad members
drop policy if exists focus_sessions_select_squad on public.focus_sessions;
create policy focus_sessions_select_squad on public.focus_sessions
  for select using (public.is_squad_member(squad_id));

drop policy if exists focus_sessions_insert_self on public.focus_sessions;
create policy focus_sessions_insert_self on public.focus_sessions
  for insert with check (
    user_id = auth.uid()
    and public.is_squad_member(squad_id)
  );

drop policy if exists focus_sessions_update_self on public.focus_sessions;
create policy focus_sessions_update_self on public.focus_sessions
  for update using (
    user_id = auth.uid()
    and public.is_squad_member(squad_id)
  )
  with check (
    user_id = auth.uid()
    and public.is_squad_member(squad_id)
  );

drop policy if exists focus_sessions_delete_self on public.focus_sessions;
create policy focus_sessions_delete_self on public.focus_sessions
  for delete using (user_id = auth.uid());

-- PROOFS: scoped strictly to squad members via parent session
drop policy if exists proofs_select_squad on public.proofs;
create policy proofs_select_squad on public.proofs
  for select using (public.is_session_in_user_squad(session_id));

drop policy if exists proofs_insert_owner on public.proofs;
create policy proofs_insert_owner on public.proofs
  for insert with check (public.is_session_owner(session_id));

drop policy if exists proofs_update_owner on public.proofs;
create policy proofs_update_owner on public.proofs
  for update using (public.is_session_owner(session_id))
  with check (public.is_session_owner(session_id));

drop policy if exists proofs_delete_owner on public.proofs;
create policy proofs_delete_owner on public.proofs
  for delete using (public.is_session_owner(session_id));

-- REACTIONS: squad members can view & react with their own user_id
drop policy if exists reactions_select_squad on public.reactions;
create policy reactions_select_squad on public.reactions
  for select using (public.is_session_in_user_squad(session_id));

drop policy if exists reactions_insert_self on public.reactions;
create policy reactions_insert_self on public.reactions
  for insert with check (
    user_id = auth.uid()
    and public.is_session_in_user_squad(session_id)
  );

drop policy if exists reactions_delete_self on public.reactions;
create policy reactions_delete_self on public.reactions
  for delete using (user_id = auth.uid());

-- COMMENTS: squad members can view & post comments as themselves
drop policy if exists comments_select_squad on public.comments;
create policy comments_select_squad on public.comments
  for select using (public.is_session_in_user_squad(session_id));

drop policy if exists comments_insert_self on public.comments;
create policy comments_insert_self on public.comments
  for insert with check (
    author_id = auth.uid()
    and public.is_session_in_user_squad(session_id)
  );

drop policy if exists comments_delete_self on public.comments;
create policy comments_delete_self on public.comments
  for delete using (author_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Private Storage Bucket: proof-photos (path: <squad_id>/<user_id>/<file>)
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'proof-photos',
  'proof-photos',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists proof_photos_select_squad on storage.objects;
create policy proof_photos_select_squad on storage.objects
  for select to authenticated
  using (
    bucket_id = 'proof-photos'
    and array_length(storage.foldername(name), 1) = 2
    and name !~ '\.\.'
    and name !~ '\\'
    and name !~ '^/'
    and public.is_squad_member(public.try_cast_uuid((storage.foldername(name))[1]))
  );

drop policy if exists proof_photos_insert_owner on storage.objects;
create policy proof_photos_insert_owner on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'proof-photos'
    and array_length(storage.foldername(name), 1) = 2
    and name !~ '\.\.'
    and name !~ '\\'
    and name !~ '^/'
    and public.is_squad_member(public.try_cast_uuid((storage.foldername(name))[1]))
    and (storage.foldername(name))[2] = auth.uid()::text
  );

drop policy if exists proof_photos_update_owner on storage.objects;
create policy proof_photos_update_owner on storage.objects
  for update to authenticated
  using (
    bucket_id = 'proof-photos'
    and array_length(storage.foldername(name), 1) = 2
    and name !~ '\.\.'
    and name !~ '\\'
    and name !~ '^/'
    and public.is_squad_member(public.try_cast_uuid((storage.foldername(name))[1]))
    and (storage.foldername(name))[2] = auth.uid()::text
  )
  with check (
    bucket_id = 'proof-photos'
    and array_length(storage.foldername(name), 1) = 2
    and name !~ '\.\.'
    and name !~ '\\'
    and name !~ '^/'
    and public.is_squad_member(public.try_cast_uuid((storage.foldername(name))[1]))
    and (storage.foldername(name))[2] = auth.uid()::text
  );

drop policy if exists proof_photos_delete_owner on storage.objects;
create policy proof_photos_delete_owner on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'proof-photos'
    and array_length(storage.foldername(name), 1) = 2
    and name !~ '\.\.'
    and name !~ '\\'
    and name !~ '^/'
    and public.is_squad_member(public.try_cast_uuid((storage.foldername(name))[1]))
    and (storage.foldername(name))[2] = auth.uid()::text
  );

-- ---------------------------------------------------------------------------
-- Realtime Publication Setup (idempotent)
-- ---------------------------------------------------------------------------

do $$
declare
  v_table text;
  v_tables text[] := array[
    'squads',
    'profiles',
    'squad_members',
    'focus_sessions',
    'proofs',
    'reactions',
    'comments'
  ];
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;

  foreach v_table in array v_tables loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = v_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end;
$$;
