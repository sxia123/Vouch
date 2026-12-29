import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import type {
  ActivityItem,
  Comment,
  Member,
  ProofType,
  ProofVisual,
  ReactionKind,
  Receipt,
  SquadConfig,
  VisualStyle,
} from '../types';
import { isSafePhotoUrl } from './image';
import { IGNITION_MIN_MINUTES } from './scoring';
import {
  AVATAR_GRADIENTS,
  generateInviteCode,
  getInitials,
  isSafeGradient,
  isSafeHexColor,
  type AppState,
} from './storage';
import { supabase } from './supabase';

export interface SyncResult<T> {
  data: T | null;
  error: string | null;
}

export interface SquadRow {
  id: string;
  name: string;
  invite_code: string;
  created_by: string | null;
  max_members: number;
  daily_cap_minutes: number;
  weekly_coop_target_pts: number;
}

interface ProfileRow {
  id: string;
  username: string;
  display_name: string;
  avatar_gradient: string;
  avatar_url: string | null;
  major: string;
  bio: string;
  baseline_minutes_per_day: number;
  streak_days: number;
  is_live: boolean;
  live_subject: string | null;
  live_minutes: number | null;
}

interface SquadMemberRow {
  squad_id: string;
  user_id: string;
  role: 'owner' | 'admin' | 'member';
  joined_at: string;
}

interface ProofRow {
  id: string;
  session_id: string;
  proof_type: ProofType;
  recap_text: string;
  photo_path: string | null;
  quiz_payload: Record<string, unknown> | null;
  ai_verified: boolean;
  ai_feedback: string;
  created_at: string;
}

interface ReactionRow {
  id: string;
  session_id: string;
  user_id: string;
  kind: ReactionKind;
  created_at: string;
}

interface CommentRow {
  id: string;
  session_id: string;
  author_id: string;
  text: string;
  created_at: string;
}

interface FocusSessionRow {
  id: string;
  user_id: string;
  squad_id: string;
  subject: string;
  goal_text: string;
  status: 'active' | 'paused' | 'completed' | 'abandoned';
  started_at: string;
  last_heartbeat_at: string;
  ended_at: string | null;
  active_minutes: number;
  billable_minutes: number;
  was_capped: boolean;
  base_pts: number;
  flat_bonus_pts: number;
  awarded_pts: number;
  verification_multiplier: number;
  started_fast_bonus: boolean;
  coop_verified: boolean;
  coop_partner: string | null;
  visual: Partial<ProofVisual> | null;
  created_at: string;
}

export interface CreateSquadInput {
  name: string;
  dailyCapMinutes?: number;
  weeklyCoopTargetPts?: number;
  inviteCode?: string;
}

export interface UpdateSquadInput {
  name?: string;
  dailyCapMinutes?: number;
}

export interface ResolveCapResult {
  resolved: true;
  usedRpc: boolean;
  comment?: Comment;
}

export interface PublishReceiptInput {
  squadId: string;
  receipt: Omit<Receipt, 'id' | 'timestampMs' | 'createdAtLabel' | 'vouchIds' | 'capIds' | 'comments' | 'bookmarked'> & {
    id?: string;
    basePts?: number;
    flatBonusPts?: number;
    photoPath?: string;
    quizPayload?: Record<string, unknown>;
    aiVerified?: boolean;
  };
  userId?: string;
}

export interface SquadRealtimeEvent {
  table: string;
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  record: Record<string, unknown>;
  oldRecord: Record<string, unknown>;
}

const NOT_CONFIGURED_ERROR =
  'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable cloud sync.';

const PROOF_BUCKET = 'proof-photos';
const SIGNED_URL_TTL_SECONDS = 3600;
const MAX_PROOF_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const SAFE_PHOTO_PATH_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[A-Za-z0-9._-]+$/i;

/** Validates that a Storage path is strictly `<squad_uuid>/<user_uuid>/<filename>` with no traversal. */
export function isSafePhotoPath(path: string | null | undefined): path is string {
  if (typeof path !== 'string') return false;
  const trimmed = path.trim();
  if (!trimmed || trimmed.length > 512) return false;
  if (trimmed.includes('..') || trimmed.includes('\\') || trimmed.startsWith('/')) return false;
  if (/^(https?|data|javascript|blob|file):/i.test(trimmed)) return false;
  return SAFE_PHOTO_PATH_RE.test(trimmed);
}

function toFiniteNonNeg(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : fallback;
}

function errorMessage(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
    return err.message;
  }
  return 'Unexpected Supabase error.';
}

function getStartOfCurrentWeekUtc(): Date {
  const now = new Date();
  const utcDay = now.getUTCDay(); // 0 = Sun ... 6 = Sat
  const diffToMonday = utcDay === 0 ? -6 : 1 - utcDay;
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + diffToMonday));
}

function getWeekdayIndexUtc(date: Date): number {
  const day = date.getUTCDay();
  return day === 0 ? 6 : day - 1;
}

function isSameUtcDay(a: Date, b: Date): boolean {
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate()
  );
}

function formatRelativeTime(isoString: string): string {
  const ts = Date.parse(isoString);
  if (Number.isNaN(ts)) return 'just now';
  const diffMs = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return `${Math.floor(days / 7)}w ago`;
}

function mapSquadRow(row: SquadRow): SquadConfig {
  return {
    id: row.id,
    name: row.name,
    inviteCode: row.invite_code,
    maxMembers: row.max_members,
    dailyCapMinutes: row.daily_cap_minutes,
    weeklyCoopTargetPts: row.weekly_coop_target_pts,
  };
}

function normalizeVisualStyle(style: unknown, proofType: ProofType): VisualStyle {
  const valid: VisualStyle[] = [
    'notebook',
    'code',
    'whiteboard',
    'essay',
    'flashcards',
    'lab',
    'custom_photo',
  ];
  if (typeof style === 'string' && valid.includes(style as VisualStyle)) {
    return style as VisualStyle;
  }
  return proofType === 'photo' ? 'custom_photo' : 'notebook';
}

function mimeToExtension(mimeType: string): string {
  switch (mimeType) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    default:
      return 'jpg';
  }
}

async function resolveUserId(explicitUserId?: string): Promise<string | null> {
  if (explicitUserId) return explicitUserId;
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return data.user.id;
}

// ---------------------------------------------------------------------------
// Auth helpers (optional Email OTP or Anonymous onboarding)
// ---------------------------------------------------------------------------

/** Returns the currently authenticated Supabase user ID, or null if signed out / local mode. */
export async function getCurrentUserId(): Promise<string | null> {
  return resolveUserId();
}

/** Sends a passwordless email magic link / OTP code. */
export async function signInWithEmailOtp(
  email: string,
  redirectTo?: string
): Promise<SyncResult<{ sent: true }>> {
  if (!supabase) return { data: null, error: NOT_CONFIGURED_ERROR };
  const trimmed = email.trim();
  if (!trimmed) return { data: null, error: 'Please enter a valid email address.' };

  const emailRedirectTo =
    redirectTo ?? (typeof window !== 'undefined' ? window.location.origin : undefined);

  const { error } = await supabase.auth.signInWithOtp({
    email: trimmed,
    options: emailRedirectTo ? { emailRedirectTo } : undefined,
  });

  if (error) return { data: null, error: error.message };
  return { data: { sent: true }, error: null };
}

/** Signs in anonymously (requires "Allow anonymous sign-ins" enabled in Supabase Auth). */
export async function signInAnonymously(
  displayName?: string
): Promise<SyncResult<{ userId: string }>> {
  if (!supabase) return { data: null, error: NOT_CONFIGURED_ERROR };

  const cleanName = displayName?.trim();
  const { data, error } = await supabase.auth.signInAnonymously({
    options: cleanName
      ? {
          data: {
            display_name: cleanName,
          },
        }
      : undefined,
  });

  if (error || !data.user) {
    return { data: null, error: error?.message ?? 'Anonymous sign-in failed.' };
  }

  return { data: { userId: data.user.id }, error: null };
}

/** Signs out the current Supabase session cleanly. */
export async function signOutRemote(): Promise<SyncResult<{ signedOut: true }>> {
  if (!supabase) return { data: { signedOut: true }, error: null };
  const { error } = await supabase.auth.signOut();
  if (error) return { data: null, error: error.message };
  return { data: { signedOut: true }, error: null };
}

/** Upserts the signed-in user's profile fields (name, major, bio, avatar gradient). */
export async function updateProfileRemote(updates: {
  displayName?: string;
  username?: string;
  major?: string;
  bio?: string;
  avatarGradient?: string;
  baselineMinutesPerDay?: number;
  isLive?: boolean;
  liveSubject?: string | null;
  liveMinutes?: number | null;
}): Promise<SyncResult<{ userId: string }>> {
  if (!supabase) return { data: null, error: NOT_CONFIGURED_ERROR };
  const userId = await resolveUserId();
  if (!userId) return { data: null, error: 'You must be signed in to update your profile.' };

  const payload: Record<string, unknown> = {};
  if (updates.displayName !== undefined) {
    const cleanDisplay = updates.displayName.trim().slice(0, 60);
    if (cleanDisplay) payload.display_name = cleanDisplay;
  }
  if (updates.username !== undefined) {
    const cleanUsername = updates.username
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._]/g, '')
      .slice(0, 40);
    if (cleanUsername.length >= 2) payload.username = cleanUsername;
  }
  if (updates.major !== undefined) payload.major = updates.major.trim().slice(0, 80);
  if (updates.bio !== undefined) payload.bio = updates.bio.trim().slice(0, 240);
  if (updates.avatarGradient !== undefined) {
    if (!isSafeGradient(updates.avatarGradient)) {
      return { data: null, error: 'Invalid avatar gradient.' };
    }
    payload.avatar_gradient = updates.avatarGradient.trim();
  }
  if (updates.baselineMinutesPerDay !== undefined && Number.isFinite(updates.baselineMinutesPerDay)) {
    payload.baseline_minutes_per_day = Math.max(0, Math.min(720, Math.round(updates.baselineMinutesPerDay)));
  }
  if (updates.isLive !== undefined) payload.is_live = updates.isLive;
  if (updates.liveSubject !== undefined) {
    payload.live_subject = updates.liveSubject ? updates.liveSubject.trim().slice(0, 80) : null;
  }
  if (updates.liveMinutes !== undefined) {
    payload.live_minutes =
      updates.liveMinutes !== null && Number.isFinite(updates.liveMinutes)
        ? Math.max(0, Math.round(updates.liveMinutes))
        : null;
  }

  if (Object.keys(payload).length === 0) return { data: { userId }, error: null };

  // Update first; if the profile row does not exist yet (e.g. missed auth trigger), upsert it.
  const { data: updatedRow, error: updateError } = await supabase
    .from('profiles')
    .update(payload)
    .eq('id', userId)
    .select('id')
    .maybeSingle();

  if (updateError) return { data: null, error: updateError.message };
  if (updatedRow) return { data: { userId }, error: null };

  const suffix = userId.replace(/-/g, '').slice(0, 8);
  const fallbackDisplay =
    typeof payload.display_name === 'string' && payload.display_name
      ? payload.display_name
      : `Student ${suffix.slice(0, 4).toUpperCase()}`;
  const fallbackUsername =
    typeof payload.username === 'string' && payload.username.length >= 2
      ? payload.username
      : `user_${suffix}`;

  const { error: upsertError } = await supabase
    .from('profiles')
    .upsert(
      {
        id: userId,
        display_name: fallbackDisplay,
        username: fallbackUsername,
        ...payload,
      },
      { onConflict: 'id' }
    );

  if (upsertError) return { data: null, error: upsertError.message };
  return { data: { userId }, error: null };
}

// ---------------------------------------------------------------------------
// Squads
// ---------------------------------------------------------------------------

/** Creates a squad atomically with the caller as owner (via create_squad_with_owner RPC). */
export async function createSquadRemote(
  input: CreateSquadInput
): Promise<SyncResult<SquadConfig>> {
  if (!supabase) return { data: null, error: NOT_CONFIGURED_ERROR };
  const name = input.name.trim();
  if (!name) return { data: null, error: 'Squad name is required.' };

  const dailyCap = Math.max(
    360,
    Math.min(
      480,
      Math.round(
        typeof input.dailyCapMinutes === 'number' && Number.isFinite(input.dailyCapMinutes)
          ? input.dailyCapMinutes
          : 360
      )
    )
  );
  const targetPts = Math.max(
    100,
    Math.round(
      typeof input.weeklyCoopTargetPts === 'number' && Number.isFinite(input.weeklyCoopTargetPts)
        ? input.weeklyCoopTargetPts
        : 2400
    )
  );
  const inviteCode = (input.inviteCode ?? generateInviteCode()).trim().toUpperCase();

  const { data, error } = await supabase.rpc('create_squad_with_owner', {
    p_name: name,
    p_invite_code: inviteCode,
    p_daily_cap_minutes: dailyCap,
    p_weekly_coop_target_pts: targetPts,
  });

  if (error || !data) {
    return { data: null, error: error?.message ?? 'Could not create squad.' };
  }

  return { data: mapSquadRow(data as SquadRow), error: null };
}

/** Joins an existing squad via invite code (enforces max_members=12 in Postgres). */
export async function joinSquadByCodeRemote(
  inviteCode: string
): Promise<SyncResult<SquadConfig>> {
  if (!supabase) return { data: null, error: NOT_CONFIGURED_ERROR };
  const code = inviteCode.trim().toUpperCase();
  if (code.length < 4) return { data: null, error: 'Enter a valid squad invite code.' };

  const { data, error } = await supabase.rpc('join_squad_by_code', {
    p_invite_code: code,
  });

  if (error || !data) {
    return { data: null, error: error?.message ?? 'Could not join squad with that code.' };
  }

  return { data: mapSquadRow(data as SquadRow), error: null };
}

/** Updates squad name and/or daily cap (360–480 min). Requires squad owner/admin role under RLS. */
export async function updateSquadRemote(
  squadId: string,
  updates: UpdateSquadInput
): Promise<SyncResult<SquadConfig>> {
  if (!supabase) return { data: null, error: NOT_CONFIGURED_ERROR };
  if (!squadId) return { data: null, error: 'Squad ID is required.' };

  const payload: Record<string, unknown> = {};
  if (updates.name !== undefined) {
    const cleanName = updates.name.trim().slice(0, 60);
    if (!cleanName) return { data: null, error: 'Squad name cannot be empty.' };
    payload.name = cleanName;
  }
  if (updates.dailyCapMinutes !== undefined) {
    if (!Number.isFinite(updates.dailyCapMinutes)) {
      return { data: null, error: 'Daily cap must be a valid number between 360 and 480 minutes.' };
    }
    payload.daily_cap_minutes = Math.max(360, Math.min(480, Math.round(updates.dailyCapMinutes)));
  }

  if (Object.keys(payload).length === 0) {
    return { data: null, error: 'No squad updates provided.' };
  }

  const { data, error } = await supabase
    .from('squads')
    .update(payload)
    .eq('id', squadId)
    .select('*')
    .single();

  if (error || !data) {
    return { data: null, error: error?.message ?? 'Could not update squad settings.' };
  }

  return { data: mapSquadRow(data as SquadRow), error: null };
}

/** Fetches the full squad state mapped directly into AppState for the UI. */
export async function fetchSquadStateRemote(
  squadId: string,
  explicitUserId?: string
): Promise<SyncResult<AppState>> {
  if (!supabase) return { data: null, error: NOT_CONFIGURED_ERROR };
  if (!squadId) return { data: null, error: 'Squad ID is required.' };

  try {
    const currentUserId = await resolveUserId(explicitUserId);
    const weekStart = getStartOfCurrentWeekUtc();
    const lookbackStart = new Date(Math.min(weekStart.getTime(), Date.now() - 14 * 86_400_000));

    const [squadRes, membersRes, sessionsRes] = await Promise.all([
      supabase.from('squads').select('*').eq('id', squadId).maybeSingle(),
      supabase.from('squad_members').select('squad_id, user_id, role, joined_at').eq('squad_id', squadId),
      supabase
        .from('focus_sessions')
        .select('*')
        .eq('squad_id', squadId)
        .eq('status', 'completed')
        .gte('started_at', lookbackStart.toISOString())
        .order('created_at', { ascending: false })
        .limit(500),
    ]);

    if (squadRes.error) return { data: null, error: squadRes.error.message };
    if (!squadRes.data) return { data: null, error: 'Squad not found or access denied.' };
    if (membersRes.error) return { data: null, error: membersRes.error.message };
    if (sessionsRes.error) return { data: null, error: sessionsRes.error.message };

    const squad = mapSquadRow(squadRes.data as SquadRow);
    const memberRows = (membersRes.data ?? []) as SquadMemberRow[];
    const sessionRows = (sessionsRes.data ?? []) as FocusSessionRow[];
    if (sessionRows.length >= 500) {
      console.warn('[sync] fetchSquadStateRemote hit 500-session limit; older sessions may be omitted.');
    }
    const userIds = Array.from(new Set(memberRows.map((m) => m.user_id)));
    const sessionIds = sessionRows.map((s) => s.id);

    const [profilesRes, proofsRes, reactionsRes, commentsRes] = await Promise.all([
      userIds.length > 0
        ? supabase.from('profiles').select('*').in('id', userIds)
        : Promise.resolve({ data: [], error: null }),
      sessionIds.length > 0
        ? supabase.from('proofs').select('*').in('session_id', sessionIds)
        : Promise.resolve({ data: [], error: null }),
      sessionIds.length > 0
        ? supabase.from('reactions').select('*').in('session_id', sessionIds)
        : Promise.resolve({ data: [], error: null }),
      sessionIds.length > 0
        ? supabase
            .from('comments')
            .select('*')
            .in('session_id', sessionIds)
            .order('created_at', { ascending: true })
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (profilesRes.error) return { data: null, error: profilesRes.error.message };
    if (proofsRes.error) return { data: null, error: proofsRes.error.message };
    if (reactionsRes.error) return { data: null, error: reactionsRes.error.message };
    if (commentsRes.error) return { data: null, error: commentsRes.error.message };

    const profileRows = (profilesRes.data ?? []) as ProfileRow[];
    const proofRows = (proofsRes.data ?? []) as ProofRow[];
    const reactionRows = (reactionsRes.data ?? []) as ReactionRow[];
    const commentRows = (commentsRes.data ?? []) as CommentRow[];

    // Resolve short-lived signed URLs only for validated relative proof photo paths
    const photoPaths = Array.from(
      new Set(
        proofRows
          .map((p) => p.photo_path)
          .filter((p): p is string => isSafePhotoPath(p))
      )
    );
    const signedUrlByPath = new Map<string, string>();
    if (photoPaths.length > 0) {
      const { data: signedList, error: signedErr } = await supabase.storage
        .from(PROOF_BUCKET)
        .createSignedUrls(photoPaths, SIGNED_URL_TTL_SECONDS);
      if (!signedErr && signedList) {
        for (const entry of signedList) {
          if (
            !entry.error &&
            entry.path &&
            isSafePhotoPath(entry.path) &&
            typeof entry.signedUrl === 'string' &&
            isSafePhotoUrl(entry.signedUrl)
          ) {
            signedUrlByPath.set(entry.path, entry.signedUrl);
          }
        }
      }
    }

    // Index child rows by session ID
    const proofBySession = new Map<string, ProofRow>();
    for (const proof of proofRows) proofBySession.set(proof.session_id, proof);

    const reactionsBySession = new Map<string, ReactionRow[]>();
    for (const reaction of reactionRows) {
      const list = reactionsBySession.get(reaction.session_id) ?? [];
      list.push(reaction);
      reactionsBySession.set(reaction.session_id, list);
    }

    const commentsBySession = new Map<string, Comment[]>();
    for (const comment of commentRows) {
      const list = commentsBySession.get(comment.session_id) ?? [];
      list.push({
        id: comment.id,
        authorId: comment.author_id,
        text: comment.text,
        createdAt: formatRelativeTime(comment.created_at),
      });
      commentsBySession.set(comment.session_id, list);
    }

    // Roll up weekly member stats matching src/lib/scoring.ts
    const now = new Date();
    const profileById = new Map<string, ProfileRow>();
    for (const profile of profileRows) profileById.set(profile.id, profile);

    interface MemberRollup {
      todayRawMinutes: number;
      weekRawMinutes: number;
      weekCappedMinutes: number;
      weekBasePts: number;
      weekFlatBonusPts: number;
      sessionsCount: number;
      activeDayKeys: Set<string>;
      dailyHistory: number[];
    }
    const rollupByUser = new Map<string, MemberRollup>();
    const getRollup = (uid: string): MemberRollup => {
      let existing = rollupByUser.get(uid);
      if (!existing) {
        existing = {
          todayRawMinutes: 0,
          weekRawMinutes: 0,
          weekCappedMinutes: 0,
          weekBasePts: 0,
          weekFlatBonusPts: 0,
          sessionsCount: 0,
          activeDayKeys: new Set<string>(),
          dailyHistory: [0, 0, 0, 0, 0, 0, 0],
        };
        rollupByUser.set(uid, existing);
      }
      return existing;
    };

    for (const session of sessionRows) {
      const ts = new Date(session.ended_at ?? session.started_at);
      if (Number.isNaN(ts.getTime()) || ts < weekStart) continue;

      const rollup = getRollup(session.user_id);
      const safeActive = Number.isFinite(session.active_minutes) ? Math.max(0, session.active_minutes) : 0;
      const safeBillable = Number.isFinite(session.billable_minutes) ? Math.max(0, session.billable_minutes) : 0;
      const safeBase = Number.isFinite(session.base_pts) ? Math.max(0, session.base_pts) : 0;
      const safeFlat = Number.isFinite(session.flat_bonus_pts) ? Math.max(0, session.flat_bonus_pts) : 0;

      rollup.weekRawMinutes += safeActive;
      rollup.weekCappedMinutes += safeBillable;
      rollup.weekBasePts += safeBase;
      rollup.weekFlatBonusPts += safeFlat;
      rollup.sessionsCount += 1;

      const dayIdx = getWeekdayIndexUtc(ts);
      rollup.dailyHistory[dayIdx] += safeActive;
      rollup.activeDayKeys.add(`${ts.getUTCFullYear()}-${ts.getUTCMonth()}-${ts.getUTCDate()}`);

      if (isSameUtcDay(ts, now)) {
        rollup.todayRawMinutes += safeActive;
      }
    }

    const members: Member[] = memberRows.map((sm, idx) => {
      const profile = profileById.get(sm.user_id);
      const displayName = profile?.display_name || 'Student';
      const username = profile?.username || `member_${idx + 1}`;
      const rollup = getRollup(sm.user_id);

      return {
        id: sm.user_id,
        username,
        displayName,
        initials: getInitials(displayName),
        avatarGradient:
          profile?.avatar_gradient && isSafeGradient(profile.avatar_gradient)
            ? profile.avatar_gradient.trim()
            : AVATAR_GRADIENTS[idx % AVATAR_GRADIENTS.length],
        major: profile?.major ?? '',
        bio: profile?.bio ?? '',
        isCurrentUser: currentUserId !== null && sm.user_id === currentUserId,
        isLive: profile?.is_live ?? false,
        liveSubject: profile?.live_subject ?? undefined,
        liveMinutes: profile?.live_minutes ?? undefined,
        streakDays: profile?.streak_days ?? 0,
        baselineMinutesPerDay: profile?.baseline_minutes_per_day ?? 90,
        todayRawMinutes: rollup.todayRawMinutes,
        weekRawMinutes: rollup.weekRawMinutes,
        weekCappedMinutes: rollup.weekCappedMinutes,
        daysActiveThisWeek: rollup.activeDayKeys.size,
        weekBasePts: rollup.weekBasePts,
        weekFlatBonusPts: rollup.weekFlatBonusPts,
        sessionsCount: rollup.sessionsCount,
        dailyHistory: rollup.dailyHistory,
      };
    });

    const receipts: Receipt[] = sessionRows.map((session) => {
      const proof = proofBySession.get(session.id);
      const proofType: ProofType = proof?.proof_type ?? 'honor_only';
      const sessionReactions = reactionsBySession.get(session.id) ?? [];
      const vouchIds = sessionReactions.filter((r) => r.kind === 'vouch').map((r) => r.user_id);
      const capIds = sessionReactions.filter((r) => r.kind === 'cap').map((r) => r.user_id);
      const rawVisual = session.visual ?? {};
      const signedPhotoUrl = proof?.photo_path
        ? signedUrlByPath.get(proof.photo_path)
        : undefined;

      const visual: ProofVisual = {
        style: normalizeVisualStyle(rawVisual.style, proofType),
        title: typeof rawVisual.title === 'string' && rawVisual.title ? rawVisual.title : session.subject,
        subtitle:
          typeof rawVisual.subtitle === 'string' && rawVisual.subtitle
            ? rawVisual.subtitle
            : session.goal_text,
        snippets: Array.isArray(rawVisual.snippets)
          ? rawVisual.snippets.filter((item): item is string => typeof item === 'string')
          : [],
        accentColor:
          typeof rawVisual.accentColor === 'string' && isSafeHexColor(rawVisual.accentColor)
            ? rawVisual.accentColor.trim()
            : '#d62976',
        photoDataUrl:
          signedPhotoUrl ??
          (typeof rawVisual.photoDataUrl === 'string' && isSafePhotoUrl(rawVisual.photoDataUrl)
            ? rawVisual.photoDataUrl
            : undefined),
      };

      const timestampIso = session.ended_at ?? session.created_at;
      const parsedMs = Date.parse(timestampIso);

      return {
        id: session.id,
        authorId: session.user_id,
        subject: session.subject,
        goalText: session.goal_text,
        recapText: proof?.recap_text ?? '',
        durationMinutes: session.active_minutes,
        billableMinutes: session.billable_minutes,
        wasCapped: session.was_capped,
        awardedPts: session.awarded_pts,
        proofType,
        verificationMultiplier: Number(session.verification_multiplier),
        aiFeedback: proof?.ai_feedback ?? '',
        startedFastBonus: session.started_fast_bonus,
        coopVerified: session.coop_verified,
        coopPartner: session.coop_partner ?? undefined,
        createdAtLabel: formatRelativeTime(timestampIso),
        timestampMs: Number.isNaN(parsedMs) ? Date.now() : parsedMs,
        visual,
        vouchIds,
        capIds,
        bookmarked: false,
        comments: commentsBySession.get(session.id) ?? [],
      };
    });

    // Build compact Activity feed from the most recent reactions, comments, and joins
    const sortedReactions = [...reactionRows].sort(
      (a, b) => (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0)
    );
    const sortedComments = [...commentRows].sort(
      (a, b) => (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0)
    );
    const datedActivities: Array<{ item: ActivityItem; timestampMs: number }> = [];
    for (const reaction of sortedReactions.slice(-40)) {
      if (reaction.kind === 'cheer') continue;
      const parsedMs = Date.parse(reaction.created_at);
      const timestampMs = Number.isNaN(parsedMs) ? 0 : parsedMs;
      const ts = new Date(timestampMs);
      datedActivities.push({
        timestampMs,
        item: {
          id: `rx_${reaction.id}`,
          actorId: reaction.user_id,
          type: reaction.kind === 'vouch' ? 'vouch' : 'cap',
          text:
            reaction.kind === 'vouch'
              ? 'vouched for a study receipt.'
              : 'dropped a playful Cap? check.',
          timeLabel: formatRelativeTime(reaction.created_at),
          bucket: isSameUtcDay(ts, now) ? 'Today' : 'This Week',
          receiptId: reaction.session_id,
        },
      });
    }
    for (const comment of sortedComments.slice(-40)) {
      const parsedMs = Date.parse(comment.created_at);
      const timestampMs = Number.isNaN(parsedMs) ? 0 : parsedMs;
      const ts = new Date(timestampMs);
      datedActivities.push({
        timestampMs,
        item: {
          id: `cm_${comment.id}`,
          actorId: comment.author_id,
          type: 'comment',
          text: `commented: "${comment.text.slice(0, 60)}"`,
          timeLabel: formatRelativeTime(comment.created_at),
          bucket: isSameUtcDay(ts, now) ? 'Today' : 'This Week',
          receiptId: comment.session_id,
        },
      });
    }
    const sortedJoins = [...memberRows].sort(
      (a, b) => (Date.parse(a.joined_at) || 0) - (Date.parse(b.joined_at) || 0)
    );
    for (const sm of sortedJoins.slice(-12)) {
      const parsedMs = Date.parse(sm.joined_at);
      const timestampMs = Number.isNaN(parsedMs) ? 0 : parsedMs;
      const ts = new Date(timestampMs);
      datedActivities.push({
        timestampMs,
        item: {
          id: `jn_${sm.user_id}`,
          actorId: sm.user_id,
          type: 'join',
          text: `joined ${squad.name}.`,
          timeLabel: formatRelativeTime(sm.joined_at),
          bucket: isSameUtcDay(ts, now) ? 'Today' : 'This Week',
        },
      });
    }

    datedActivities.sort((a, b) => b.timestampMs - a.timestampMs);
    const activities = datedActivities.slice(0, 40).map((entry) => entry.item);

    return {
      data: {
        squad,
        members,
        receipts,
        activities,
        viewedStoryIds: [],
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: errorMessage(err) };
  }
}

// ---------------------------------------------------------------------------
// Sessions / Receipts, Proofs, Reactions, Comments
// ---------------------------------------------------------------------------

/** Uploads a proof photo to the private `proof-photos` bucket and returns path + signed URL. */
export async function uploadProofPhotoRemote(
  squadId: string,
  file: Blob | File,
  sessionId?: string,
  explicitUserId?: string
): Promise<SyncResult<{ path: string; signedUrl: string }>> {
  if (!supabase) return { data: null, error: NOT_CONFIGURED_ERROR };
  const userId = await resolveUserId(explicitUserId);
  if (!userId) return { data: null, error: 'You must be signed in to upload proof photos.' };

  const mimeType = (file.type || 'image/jpeg').trim().toLowerCase();
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
    return { data: null, error: 'Only JPEG, PNG, and WebP proof photos are supported.' };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { data: null, error: 'Proof photo is empty or invalid.' };
  }
  if (file.size > MAX_PROOF_PHOTO_BYTES) {
    return { data: null, error: 'Proof photo exceeds the 5 MB upload limit.' };
  }

  const ext = mimeToExtension(mimeType);
  const safeSessionPart =
    (sessionId ? sessionId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) : '') || 'proof';
  const filePath = `${squadId}/${userId}/${safeSessionPart}-${Date.now()}.${ext}`;
  if (!isSafePhotoPath(filePath)) {
    return { data: null, error: 'Invalid upload destination path.' };
  }

  const { error: uploadError } = await supabase.storage
    .from(PROOF_BUCKET)
    .upload(filePath, file, {
      contentType: mimeType,
      upsert: false,
    });

  if (uploadError) return { data: null, error: uploadError.message };

  const { data: signedData, error: signedError } = await supabase.storage
    .from(PROOF_BUCKET)
    .createSignedUrl(filePath, SIGNED_URL_TTL_SECONDS);

  if (
    signedError ||
    !signedData?.signedUrl ||
    typeof signedData.signedUrl !== 'string' ||
    !isSafePhotoUrl(signedData.signedUrl)
  ) {
    return { data: null, error: signedError?.message ?? 'Uploaded photo but failed to create signed URL.' };
  }

  return { data: { path: filePath, signedUrl: signedData.signedUrl }, error: null };
}

/** Publishes a completed focus session receipt and its proof record to Supabase. */
export async function publishReceiptRemote(
  input: PublishReceiptInput
): Promise<SyncResult<{ sessionId: string; proofId: string }>> {
  if (!supabase) return { data: null, error: NOT_CONFIGURED_ERROR };
  const userId = await resolveUserId(input.userId);
  if (!userId) return { data: null, error: 'You must be signed in to publish a receipt.' };

  const { receipt, squadId } = input;
  if (receipt.photoPath !== undefined && !isSafePhotoPath(receipt.photoPath)) {
    return { data: null, error: 'Invalid proof photo path.' };
  }
  if (!isSafeHexColor(receipt.visual.accentColor)) {
    return { data: null, error: 'Invalid receipt accent color.' };
  }

  const activeMinutes = Math.max(0, Math.min(720, Math.round(toFiniteNonNeg(receipt.durationMinutes, 0))));
  const billableMinutes = Math.min(activeMinutes, Math.min(480, Math.round(toFiniteNonNeg(receipt.billableMinutes, 0))));
  const mult =
    receipt.verificationMultiplier === 0 ||
    receipt.verificationMultiplier === 0.5 ||
    receipt.verificationMultiplier === 1
      ? receipt.verificationMultiplier
      : receipt.proofType === 'honor_only'
        ? 0.5
        : 1;
  const endedAt = new Date();
  const startedAt = new Date(endedAt.getTime() - activeMinutes * 60_000);

  const expectedBasePts = Math.round(billableMinutes * mult);
  const computedBasePts =
    receipt.basePts !== undefined
      ? Math.max(0, Math.min(expectedBasePts, Math.round(toFiniteNonNeg(receipt.basePts, expectedBasePts))))
      : expectedBasePts;
  const canEarnFastBonus =
    receipt.startedFastBonus && activeMinutes >= IGNITION_MIN_MINUTES && billableMinutes > 0;
  const maxFlatBonus =
    billableMinutes > 0
      ? (canEarnFastBonus ? Math.round(30 * mult) : 0) +
        (receipt.coopVerified ? Math.round(computedBasePts * 0.1) : 0)
      : 0;
  const rawAwardedRounded = Math.round(toFiniteNonNeg(receipt.awardedPts, computedBasePts));
  const computedFlatBonus =
    receipt.flatBonusPts !== undefined
      ? Math.max(0, Math.min(maxFlatBonus, Math.round(toFiniteNonNeg(receipt.flatBonusPts, 0))))
      : Math.max(0, Math.min(maxFlatBonus, rawAwardedRounded - computedBasePts));
  const safeAwardedPts = Math.max(
    0,
    Math.min(computedBasePts + computedFlatBonus, rawAwardedRounded)
  );

  // Strip inline base64 data URLs before persisting visual jsonb to Postgres
  const visualToPersist: ProofVisual = {
    style: receipt.visual.style,
    title: receipt.visual.title.slice(0, 80),
    subtitle: receipt.visual.subtitle.slice(0, 240),
    snippets: receipt.visual.snippets.slice(0, 12).map((s) => s.slice(0, 160)),
    accentColor: receipt.visual.accentColor.trim(),
  };

  const sessionPayload = {
    ...(receipt.id ? { id: receipt.id } : {}),
    user_id: userId,
    squad_id: squadId,
    subject: receipt.subject.trim().slice(0, 80),
    goal_text: receipt.goalText.trim().slice(0, 240),
    status: 'completed',
    started_at: startedAt.toISOString(),
    last_heartbeat_at: endedAt.toISOString(),
    ended_at: endedAt.toISOString(),
    active_minutes: activeMinutes,
    billable_minutes: billableMinutes,
    was_capped: receipt.wasCapped,
    base_pts: computedBasePts,
    flat_bonus_pts: computedFlatBonus,
    awarded_pts: safeAwardedPts,
    verification_multiplier: mult,
    started_fast_bonus: canEarnFastBonus,
    coop_verified: receipt.coopVerified,
    coop_partner: receipt.coopPartner ? receipt.coopPartner.slice(0, 60) : null,
    visual: visualToPersist,
  };

  const { data: sessionData, error: sessionError } = await supabase
    .from('focus_sessions')
    .insert(sessionPayload)
    .select('id')
    .single();

  if (sessionError || !sessionData) {
    return { data: null, error: sessionError?.message ?? 'Could not save focus session.' };
  }

  const sessionId = sessionData.id as string;

  const { data: proofData, error: proofError } = await supabase
    .from('proofs')
    .insert({
      session_id: sessionId,
      proof_type: receipt.proofType,
      recap_text: receipt.recapText.trim().slice(0, 1000),
      photo_path: receipt.photoPath ?? null,
      quiz_payload: receipt.quizPayload ?? null,
      ai_verified: receipt.aiVerified ?? receipt.proofType !== 'honor_only',
      ai_feedback: receipt.aiFeedback.trim().slice(0, 500),
    })
    .select('id')
    .single();

  if (proofError || !proofData) {
    // Best-effort rollback so an orphaned focus_sessions row is not left behind.
    try {
      await supabase.from('focus_sessions').delete().eq('id', sessionId);
    } catch {
      // Preserve the original proof error.
    }
    return { data: null, error: proofError?.message ?? 'Session saved, but proof failed to save.' };
  }

  return {
    data: { sessionId, proofId: proofData.id as string },
    error: null,
  };
}

/** Toggles a vouch / cap / cheer reaction on a receipt for the current user. */
export async function toggleReactionRemote(
  sessionId: string,
  kind: ReactionKind,
  explicitUserId?: string
): Promise<SyncResult<{ active: boolean }>> {
  if (!supabase) return { data: null, error: NOT_CONFIGURED_ERROR };
  const userId = await resolveUserId(explicitUserId);
  if (!userId) return { data: null, error: 'You must be signed in to react.' };

  const { data: existing, error: fetchError } = await supabase
    .from('reactions')
    .select('id')
    .eq('session_id', sessionId)
    .eq('user_id', userId)
    .eq('kind', kind)
    .maybeSingle();

  if (fetchError) return { data: null, error: fetchError.message };

  if (existing?.id) {
    const { error: deleteError } = await supabase
      .from('reactions')
      .delete()
      .eq('id', existing.id);
    if (deleteError) return { data: null, error: deleteError.message };
    return { data: { active: false }, error: null };
  }

  const { error: insertError } = await supabase.from('reactions').insert({
    session_id: sessionId,
    user_id: userId,
    kind,
  });

  if (insertError) {
    if (insertError.code === '23505') {
      return { data: { active: true }, error: null };
    }
    return { data: null, error: insertError.message };
  }
  return { data: { active: true }, error: null };
}

/** Adds a comment to a receipt and returns the mapped Comment object. */
export async function addCommentRemote(
  sessionId: string,
  text: string,
  explicitUserId?: string
): Promise<SyncResult<Comment>> {
  if (!supabase) return { data: null, error: NOT_CONFIGURED_ERROR };
  const trimmed = text.trim().slice(0, 500);
  if (!trimmed) return { data: null, error: 'Comment cannot be empty.' };

  const userId = await resolveUserId(explicitUserId);
  if (!userId) return { data: null, error: 'You must be signed in to comment.' };

  const { data, error } = await supabase
    .from('comments')
    .insert({
      session_id: sessionId,
      author_id: userId,
      text: trimmed,
    })
    .select('id, author_id, text, created_at')
    .single();

  if (error || !data) {
    return { data: null, error: error?.message ?? 'Could not post comment.' };
  }

  const row = data as Pick<CommentRow, 'id' | 'author_id' | 'text' | 'created_at'>;
  return {
    data: {
      id: row.id,
      authorId: row.author_id,
      text: row.text,
      createdAt: formatRelativeTime(row.created_at),
    },
    error: null,
  };
}

/**
 * Resolves a Cap? challenge on a receipt owned by the caller.
 * Uses the `resolve_session_cap` RPC when available (atomically marks proof verified,
 * restores multiplier to 1.0, clears cap reactions, and posts the clarification comment).
 * Falls back cleanly to RLS-safe direct proof update + comment if the RPC is not yet deployed.
 */
export async function resolveCapRemote(
  sessionId: string,
  note: string,
  photoPath?: string
): Promise<SyncResult<ResolveCapResult>> {
  if (!supabase) return { data: null, error: NOT_CONFIGURED_ERROR };
  if (!sessionId) return { data: null, error: 'Session ID is required.' };
  if (photoPath !== undefined && !isSafePhotoPath(photoPath)) {
    return { data: null, error: 'Invalid proof photo path.' };
  }

  const userId = await resolveUserId();
  if (!userId) return { data: null, error: 'You must be signed in to resolve a Cap? check.' };

  const cleanNote = note.trim().slice(0, 500);
  if (!cleanNote && !photoPath) {
    return { data: null, error: 'Add a short note or attach a proof photo to resolve a Cap? check.' };
  }
  const { data: rpcData, error: rpcError } = await supabase.rpc('resolve_session_cap', {
    p_session_id: sessionId,
    p_note: cleanNote,
    p_photo_path: photoPath ?? null,
  });

  if (!rpcError) {
    const payload = (rpcData ?? {}) as { comment_id?: string | null; comment_created_at?: string | null };
    const comment: Comment | undefined =
      cleanNote && payload.comment_id
        ? {
            id: payload.comment_id,
            authorId: userId,
            text: cleanNote,
            createdAt: payload.comment_created_at
              ? formatRelativeTime(payload.comment_created_at)
              : 'just now',
          }
        : undefined;
    return { data: { resolved: true, usedRpc: true, comment }, error: null };
  }

  const isMissingRpc =
    rpcError.code === '42883' ||
    rpcError.code === 'PGRST202' ||
    /could not find the function.*resolve_session_cap/i.test(rpcError.message);

  if (!isMissingRpc) {
    return { data: null, error: rpcError.message };
  }

  // Fallback for older DB deployments without the RPC: RLS-safe proof update + comment
  const feedback = cleanNote
    ? `Cap? resolved: ${cleanNote.slice(0, 460)}`
    : 'Cap? resolved with extra proof.';

  const proofUpdate: Record<string, unknown> = {
    ai_verified: true,
    ai_feedback: feedback.slice(0, 500),
  };
  if (photoPath) {
    proofUpdate.photo_path = photoPath;
    proofUpdate.proof_type = 'photo';
  }

  const { data: updatedProof, error: proofError } = await supabase
    .from('proofs')
    .update(proofUpdate)
    .eq('session_id', sessionId)
    .select('id')
    .maybeSingle();
  if (proofError) return { data: null, error: proofError.message };

  if (!updatedProof) {
    const { error: upsertProofError } = await supabase
      .from('proofs')
      .upsert(
        {
          session_id: sessionId,
          proof_type: photoPath ? 'photo' : 'ai_recap',
          recap_text: cleanNote.slice(0, 1000),
          photo_path: photoPath ?? null,
          ai_verified: true,
          ai_feedback: feedback.slice(0, 500),
        },
        { onConflict: 'session_id' }
      );
    if (upsertProofError) return { data: null, error: upsertProofError.message };
  }

  const { error: sessionUpdateError } = await supabase
    .from('focus_sessions')
    .update({ verification_multiplier: 1.0 })
    .eq('id', sessionId)
    .eq('user_id', userId);
  if (sessionUpdateError) return { data: null, error: sessionUpdateError.message };

  let comment: Comment | undefined;
  if (cleanNote) {
    const commentRes = await addCommentRemote(sessionId, cleanNote, userId);
    if (commentRes.error) return { data: null, error: commentRes.error };
    if (commentRes.data) comment = commentRes.data;
  }

  return { data: { resolved: true, usedRpc: false, comment }, error: null };
}

// ---------------------------------------------------------------------------
// Realtime Subscriptions
// ---------------------------------------------------------------------------

/**
 * Subscribes to live Postgres changes for a squad (sessions, members, proofs,
 * reactions, comments, and member live status on profiles).
 * Always returns a safe unsubscribe function (no-op in local mode).
 */
export function subscribeToSquad(
  squadId: string,
  onChange: (event: SquadRealtimeEvent) => void
): () => void {
  if (!supabase || !squadId) {
    return () => {};
  }

  const client = supabase;
  const emit = (table: string) => (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
    onChange({
      table,
      eventType: payload.eventType,
      record: (payload.new ?? {}) as Record<string, unknown>,
      oldRecord: (payload.old ?? {}) as Record<string, unknown>,
    });
  };

  const channel: RealtimeChannel = client
    .channel(`vouch-squad-${squadId}`)
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'squads', filter: `id=eq.${squadId}` },
      emit('squads')
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'focus_sessions', filter: `squad_id=eq.${squadId}` },
      emit('focus_sessions')
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'squad_members', filter: `squad_id=eq.${squadId}` },
      emit('squad_members')
    )
    .on('postgres_changes', { event: '*', schema: 'public', table: 'proofs' }, emit('proofs'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'reactions' }, emit('reactions'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'comments' }, emit('comments'))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, emit('profiles'))
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}
