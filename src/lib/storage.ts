import type { ActivityItem, Member, Receipt, SquadConfig } from '../types';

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
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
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
    const parsed = JSON.parse(raw) as AppState;
    if (parsed?.squad && Array.isArray(parsed.members) && parsed.members.length > 0) {
      return parsed;
    }
  } catch {
    // Corrupted storage — treat as fresh onboarding
  }
  return null;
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
