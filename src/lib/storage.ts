import type {
  ActivityItem,
  Comment,
  Member,
  ProofType,
  ProofVisual,
  Receipt,
  SquadConfig,
  VisualStyle,
} from '../types';
import { isSafePhotoUrl } from './image.ts';

export type AppMode = 'demo' | 'live';

export interface AppState {
  squad: SquadConfig;
  members: Member[];
  receipts: Receipt[];
  activities: ActivityItem[];
  viewedStoryIds: string[];
}

export const DEMO_STORAGE_KEY = 'vouch_demo_state_v1';
export const LIVE_STORAGE_KEY = 'vouch_live_state_v1';
export const MODE_STORAGE_KEY = 'vouch_app_mode_v1';

export const AVATAR_GRADIENTS = [
  'linear-gradient(135deg, #f97316, #ec4899 55%, #8b5cf6)',
  'linear-gradient(135deg, #06b6d4, #3b82f6 60%, #6366f1)',
  'linear-gradient(135deg, #10b981, #14b8a6 60%, #0ea5e9)',
  'linear-gradient(135deg, #f43f5e, #fb923c)',
  'linear-gradient(135deg, #8b5cf6, #d946ef)',
  'linear-gradient(135deg, #eab308, #f97316)',
];

/** Returns 0 for Monday ... 6 for Sunday */
export function getTodayWeekdayIndex(): number {
  const jsDay = new Date().getDay(); // 0 = Sun ... 6 = Sat
  return jsDay === 0 ? 6 : jsDay - 1;
}

export function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const length = 4;
  let suffix = '';
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    // 32 chars divides 256 evenly so byte % 32 is unbiased.
    const bytes = new Uint8Array(length);
    globalThis.crypto.getRandomValues(bytes);
    for (let i = 0; i < length; i++) {
      suffix += chars[bytes[i] % chars.length];
    }
  } else {
    for (let i = 0; i < length; i++) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
  }
  return `VOUCH-${suffix}`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ME';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function loadLiveState(): AppState | null {
  try {
    const raw = window.localStorage.getItem(LIVE_STORAGE_KEY);
    if (!raw) return null;
    return sanitizeAppState(JSON.parse(raw));
  } catch {
    // Corrupted storage — treat as fresh onboarding
  }
  return null;
}

const SAFE_HEX_COLOR_RE =
  /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const SAFE_LINEAR_GRADIENT_RE =
  /^linear-gradient\(\s*(?:\d{1,3}(?:\.\d+)?deg|to\s+(?:top|bottom|left|right)(?:\s+(?:top|bottom|left|right))?)\s*(?:,\s*#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})(?:\s+\d{1,3}(?:\.\d+)?%)?\s*){2,6}\)$/;
const PROOF_TYPE_SET = new Set<string>(['photo', 'ai_recap', 'ai_quiz', 'honor_only']);
const VISUAL_STYLE_SET = new Set<string>([
  'notebook',
  'code',
  'whiteboard',
  'essay',
  'flashcards',
  'lab',
  'custom_photo',
]);
const ACTIVITY_TYPE_SET = new Set<string>([
  'vouch',
  'cap',
  'comment',
  'verified',
  'milestone',
  'join',
]);

/**
 * Validates that an avatar gradient matches a preset in `AVATAR_GRADIENTS`
 * or a simple `linear-gradient(...)` composed strictly of hex color stops.
 */
export function isSafeGradient(value: string): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (AVATAR_GRADIENTS.includes(trimmed)) return true;
  return SAFE_LINEAR_GRADIENT_RE.test(trimmed);
}

/** Validates a strict `#RGB` / `#RGBA` / `#RRGGBB` / `#RRGGBBAA` hex color string. */
export function isSafeHexColor(value: string): boolean {
  if (typeof value !== 'string') return false;
  return SAFE_HEX_COLOR_RE.test(value.trim());
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampString(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.length > maxLen ? value.slice(0, maxLen) : value;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function sanitizeStringArray(value: unknown, maxItems = 200, maxItemLen = 120): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item === 'string') {
      const cleaned = item.trim().slice(0, maxItemLen);
      if (cleaned.length > 0 && !seen.has(cleaned)) {
        seen.add(cleaned);
        out.push(cleaned);
        if (out.length >= maxItems) break;
      }
    }
  }
  return out;
}

function sanitizeMember(raw: unknown): Member | null {
  if (!isRecord(raw)) return null;
  const id = clampString(raw.id, 120).trim();
  const username = clampString(raw.username, 60).trim();
  if (!id || !username) return null;

  const displayName = clampString(raw.displayName, 60).trim() || username;
  const rawInitials = clampString(raw.initials, 4).trim();
  const rawGradient = typeof raw.avatarGradient === 'string' ? raw.avatarGradient.trim() : '';

  const rawHistory = Array.isArray(raw.dailyHistory) ? raw.dailyHistory : [];
  const dailyHistory = Array.from({ length: 7 }, (_, i) => clampNumber(rawHistory[i], 0, 1440, 0));
  const weekRawMinutes = clampNumber(raw.weekRawMinutes, 0, 10080, 0);
  const weekCappedMinutes = Math.min(
    weekRawMinutes,
    clampNumber(raw.weekCappedMinutes, 0, 10080, 0)
  );

  return {
    id,
    username,
    displayName,
    initials: rawInitials || getInitials(displayName),
    avatarGradient: isSafeGradient(rawGradient) ? rawGradient : AVATAR_GRADIENTS[0],
    major: clampString(raw.major, 80),
    bio: clampString(raw.bio, 240),
    isCurrentUser: raw.isCurrentUser === true ? true : undefined,
    isLive: raw.isLive === true ? true : undefined,
    liveSubject: typeof raw.liveSubject === 'string' ? clampString(raw.liveSubject, 80) : undefined,
    liveMinutes:
      typeof raw.liveMinutes === 'number' ? clampNumber(raw.liveMinutes, 0, 720, 0) : undefined,
    streakDays: Math.round(clampNumber(raw.streakDays, 0, 3650, 0)),
    baselineMinutesPerDay: clampNumber(raw.baselineMinutesPerDay, 0, 720, 60),
    todayRawMinutes: clampNumber(raw.todayRawMinutes, 0, 1440, 0),
    weekRawMinutes,
    weekCappedMinutes,
    daysActiveThisWeek: Math.round(clampNumber(raw.daysActiveThisWeek, 0, 7, 0)),
    weekBasePts: Math.round(clampNumber(raw.weekBasePts, 0, 50000, 0)),
    weekFlatBonusPts: Math.round(clampNumber(raw.weekFlatBonusPts, 0, 10000, 0)),
    sessionsCount: Math.round(clampNumber(raw.sessionsCount, 0, 500, 0)),
    dailyHistory,
  };
}

function sanitizeComments(raw: unknown): Comment[] {
  if (!Array.isArray(raw)) return [];
  const out: Comment[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const id = clampString(item.id, 120).trim();
    const authorId = clampString(item.authorId, 120).trim();
    const text = clampString(item.text, 500).trim();
    if (!id || !authorId || !text) continue;
    out.push({
      id,
      authorId,
      text,
      createdAt: clampString(item.createdAt, 60, 'now'),
    });
    if (out.length >= 200) break;
  }
  return out;
}

function sanitizeVisual(raw: unknown): ProofVisual {
  const v = isRecord(raw) ? raw : {};
  const style: VisualStyle =
    typeof v.style === 'string' && VISUAL_STYLE_SET.has(v.style)
      ? (v.style as VisualStyle)
      : 'notebook';
  const rawAccent = typeof v.accentColor === 'string' ? v.accentColor.trim() : '';
  const photoDataUrl =
    typeof v.photoDataUrl === 'string' && isSafePhotoUrl(v.photoDataUrl)
      ? v.photoDataUrl.trim()
      : undefined;

  return {
    style,
    title: clampString(v.title, 120, 'Focus Receipt'),
    subtitle: clampString(v.subtitle, 160),
    snippets: sanitizeStringArray(v.snippets, 12, 200),
    accentColor: isSafeHexColor(rawAccent) ? rawAccent : '#d62976',
    photoDataUrl,
  };
}

function normalizeMultiplier(raw: unknown, proofType: ProofType): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw === 0 || raw === 0.5 || raw === 1) return raw;
    const clamped = Math.min(1, Math.max(0, raw));
    if (clamped < 0.25) return 0;
    if (clamped < 0.75) return 0.5;
    return 1;
  }
  return proofType === 'honor_only' ? 0.5 : 1;
}

function sanitizeReceipt(raw: unknown): Receipt | null {
  if (!isRecord(raw)) return null;
  const id = clampString(raw.id, 120).trim();
  const authorId = clampString(raw.authorId, 120).trim();
  if (!id || !authorId) return null;

  const proofType: ProofType =
    typeof raw.proofType === 'string' && PROOF_TYPE_SET.has(raw.proofType)
      ? (raw.proofType as ProofType)
      : 'honor_only';

  const durationMinutes = Math.round(clampNumber(raw.durationMinutes, 0, 720, 0));
  const billableMinutes = Math.min(
    durationMinutes,
    Math.round(clampNumber(raw.billableMinutes, 0, 480, 0))
  );
  const verificationMultiplier = normalizeMultiplier(raw.verificationMultiplier, proofType);
  const startedFastBonus = raw.startedFastBonus === true;
  const coopVerified = raw.coopVerified === true;
  const expectedBasePts = Math.round(billableMinutes * verificationMultiplier);
  const maxFlatBonus =
    billableMinutes > 0
      ? (startedFastBonus ? Math.round(30 * verificationMultiplier) : 0) +
        (coopVerified ? Math.round(expectedBasePts * 0.1) : 0)
      : 0;
  const maxAwardedPts = expectedBasePts + maxFlatBonus;

  return {
    id,
    authorId,
    subject: clampString(raw.subject, 80, 'Study'),
    goalText: clampString(raw.goalText, 240),
    recapText: clampString(raw.recapText, 1000),
    durationMinutes,
    billableMinutes,
    wasCapped: raw.wasCapped === true,
    awardedPts: Math.round(clampNumber(raw.awardedPts, 0, maxAwardedPts, 0)),
    proofType,
    verificationMultiplier,
    aiFeedback: clampString(raw.aiFeedback, 500),
    startedFastBonus,
    coopVerified,
    coopPartner:
      typeof raw.coopPartner === 'string' && raw.coopPartner.trim()
        ? clampString(raw.coopPartner, 60).trim()
        : undefined,
    createdAtLabel: clampString(raw.createdAtLabel, 40, 'recently'),
    timestampMs: clampNumber(raw.timestampMs, 0, 4102444800000, Date.now()),
    visual: sanitizeVisual(raw.visual),
    vouchIds: sanitizeStringArray(raw.vouchIds, 100, 120),
    capIds: sanitizeStringArray(raw.capIds, 100, 120),
    bookmarked: raw.bookmarked === true,
    comments: sanitizeComments(raw.comments),
  };
}

function sanitizeActivity(raw: unknown): ActivityItem | null {
  if (!isRecord(raw)) return null;
  const id = clampString(raw.id, 120).trim();
  const actorId = clampString(raw.actorId, 120).trim();
  const text = clampString(raw.text, 500).trim();
  if (!id || !actorId || !text) return null;

  const type =
    typeof raw.type === 'string' && ACTIVITY_TYPE_SET.has(raw.type)
      ? (raw.type as ActivityItem['type'])
      : 'milestone';
  const bucket: ActivityItem['bucket'] = raw.bucket === 'This Week' ? 'This Week' : 'Today';

  return {
    id,
    actorId,
    type,
    text,
    timeLabel: clampString(raw.timeLabel, 40, 'just now'),
    bucket,
    receiptId:
      typeof raw.receiptId === 'string' && raw.receiptId.trim()
        ? clampString(raw.receiptId, 120).trim()
        : undefined,
  };
}

/**
 * Defensively validates and sanitizes parsed `localStorage` data into a safe `AppState`.
 * Returns `null` if required structures (`squad`, non-empty valid `members`) are missing.
 */
export function sanitizeAppState(raw: unknown): AppState | null {
  if (!isRecord(raw) || !isRecord(raw.squad) || !Array.isArray(raw.members)) {
    return null;
  }

  const squadId = clampString(raw.squad.id, 120).trim();
  if (!squadId) return null;

  const squad: SquadConfig = {
    id: squadId,
    name: clampString(raw.squad.name, 60).trim() || 'Study Squad',
    inviteCode: clampString(raw.squad.inviteCode, 24).trim() || 'VOUCH-0000',
    maxMembers: Math.round(clampNumber(raw.squad.maxMembers, 2, 12, 12)),
    dailyCapMinutes: Math.round(clampNumber(raw.squad.dailyCapMinutes, 360, 480, 360)),
    weeklyCoopTargetPts: Math.round(clampNumber(raw.squad.weeklyCoopTargetPts, 100, 100000, 1200)),
  };

  const members: Member[] = [];
  const seenMemberIds = new Set<string>();
  let seenCurrentUser = false;
  for (const m of raw.members) {
    const clean = sanitizeMember(m);
    if (!clean || seenMemberIds.has(clean.id)) continue;
    seenMemberIds.add(clean.id);
    if (clean.isCurrentUser) {
      if (seenCurrentUser) {
        clean.isCurrentUser = undefined;
      } else {
        seenCurrentUser = true;
      }
    }
    members.push(clean);
    if (members.length >= 12) break;
  }
  if (members.length === 0) return null;

  const receipts: Receipt[] = [];
  const seenReceiptIds = new Set<string>();
  if (Array.isArray(raw.receipts)) {
    for (const r of raw.receipts) {
      const clean = sanitizeReceipt(r);
      if (!clean || seenReceiptIds.has(clean.id)) continue;
      seenReceiptIds.add(clean.id);
      receipts.push(clean);
      if (receipts.length >= 250) break;
    }
  }

  const activities: ActivityItem[] = [];
  const seenActivityIds = new Set<string>();
  if (Array.isArray(raw.activities)) {
    for (const a of raw.activities) {
      const clean = sanitizeActivity(a);
      if (!clean || seenActivityIds.has(clean.id)) continue;
      seenActivityIds.add(clean.id);
      activities.push(clean);
      if (activities.length >= 250) break;
    }
  }

  return {
    squad,
    members,
    receipts,
    activities,
    viewedStoryIds: sanitizeStringArray(raw.viewedStoryIds, 100, 120),
  };
}

export function saveLiveState(state: AppState): void {
  try {
    window.localStorage.setItem(LIVE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

export function clearLiveState(): void {
  try {
    window.localStorage.removeItem(LIVE_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
