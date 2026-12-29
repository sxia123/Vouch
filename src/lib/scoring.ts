import type { LeaderboardEntry, Member, ProofType } from '../types';

export const BASELINE_FLOOR_MINUTES = 60;
export const MAX_IMPROVEMENT_BONUS = 0.25;
export const IGNITION_BONUS_PTS = 30;
export const IGNITION_MIN_MINUTES = 10;
export const FAST_START_WINDOW_MS = 5 * 60 * 1000;
export const CONSISTENCY_BONUS_PTS = 40;
export const CONSISTENCY_MIN_DAYS = 4;

export const VERIFICATION_MULTIPLIERS: Record<ProofType, number> = {
  photo: 1.0,
  ai_recap: 1.0,
  ai_quiz: 1.0,
  honor_only: 0.5,
};

export interface SessionAwardInput {
  durationMinutes: number;
  todayRawMinutesSoFar: number;
  dailyCapMinutes: number;
  proofType: ProofType;
  startedFastBonus: boolean;
  coopVerified: boolean;
}

export interface SessionAwardResult {
  rawMinutes: number;
  billableMinutes: number;
  wasCapped: boolean;
  verificationMultiplier: number;
  basePts: number;
  ignitionBonusPts: number;
  coopBonusPts: number;
  totalAwardedPts: number;
}

/** Converts a possibly NaN/Infinite/negative number into a finite non-negative value. */
function toFiniteNonNeg(value: number, fallback = 0): number {
  return Number.isFinite(value) ? Math.max(0, value) : fallback;
}

/**
 * Pure server-mirrored scoring formula (see ARCHITECTURE.md §4).
 * Extra minutes past the daily cap still save to personal stats,
 * but earn 0 leaderboard points.
 */
export function calculateSessionAward(input: SessionAwardInput): SessionAwardResult {
  const safeDuration = Math.max(1, Math.round(toFiniteNonNeg(input.durationMinutes, 1)));
  const safeTodayRaw = toFiniteNonNeg(input.todayRawMinutesSoFar, 0);
  const safeDailyCap = toFiniteNonNeg(input.dailyCapMinutes, 0);
  const remainingCap = Math.max(0, safeDailyCap - safeTodayRaw);
  const billableMinutes = Math.min(safeDuration, remainingCap);
  const wasCapped = billableMinutes < safeDuration;

  const verificationMultiplier = Object.prototype.hasOwnProperty.call(
    VERIFICATION_MULTIPLIERS,
    input.proofType
  )
    ? VERIFICATION_MULTIPLIERS[input.proofType]
    : 0.5;
  const basePts = Math.round(billableMinutes * verificationMultiplier);
  const ignitionBonusPts =
    input.startedFastBonus && billableMinutes > 0 && safeDuration >= IGNITION_MIN_MINUTES
      ? Math.round(IGNITION_BONUS_PTS * verificationMultiplier)
      : 0;
  const coopBonusPts =
    input.coopVerified && billableMinutes > 0 ? Math.round(basePts * 0.1) : 0;

  return {
    rawMinutes: safeDuration,
    billableMinutes,
    wasCapped,
    verificationMultiplier,
    basePts,
    ignitionBonusPts,
    coopBonusPts,
    totalAwardedPts: basePts + ignitionBonusPts + coopBonusPts,
  };
}

/**
 * Computes the weekly squad leaderboard including:
 * - Rolling 14-day baseline floor (60 min/day) to stop 0-hr sandbagging
 * - Improvement bonus capped at +25%
 * - Consistency bonus (+40 pts) for 4+ active days/week
 */
export function calculateWeeklyLeaderboard(
  members: Member[],
  daysElapsedInWeek = 5
): LeaderboardEntry[] {
  const safeDays = Number.isFinite(daysElapsedInWeek) ? daysElapsedInWeek : 5;
  const elapsed = Math.max(1, Math.min(7, safeDays));

  const scored = members.map((member) => {
    const baselineFloorMinutes = Math.max(
      BASELINE_FLOOR_MINUTES,
      toFiniteNonNeg(member.baselineMinutesPerDay, 0)
    );
    const weekCappedMinutes = toFiniteNonNeg(member.weekCappedMinutes, 0);
    const weekBasePts = toFiniteNonNeg(member.weekBasePts, 0);
    const weekFlatBonusPts = toFiniteNonNeg(member.weekFlatBonusPts, 0);
    const daysActive = toFiniteNonNeg(member.daysActiveThisWeek, 0);

    const currentWeekAvgMinutes = weekCappedMinutes / elapsed;
    const rawDelta = (currentWeekAvgMinutes - baselineFloorMinutes) / baselineFloorMinutes;
    const clampedDelta = Math.max(0, Math.min(MAX_IMPROVEMENT_BONUS, rawDelta));
    const improvementBonusPts = Math.round(weekBasePts * clampedDelta);
    const consistencyQualified = daysActive >= CONSISTENCY_MIN_DAYS;
    const totalPts =
      weekBasePts +
      weekFlatBonusPts +
      improvementBonusPts +
      (consistencyQualified ? CONSISTENCY_BONUS_PTS : 0);

    return {
      member,
      rank: 0,
      baselineFloorMinutes,
      currentWeekAvgMinutes,
      deltaRatio: clampedDelta,
      improvementPct: Math.round(clampedDelta * 100),
      improvementBonusPts,
      totalPts,
      consistencyQualified,
    };
  });

  scored.sort(
    (a, b) =>
      b.totalPts - a.totalPts ||
      toFiniteNonNeg(b.member.weekCappedMinutes, 0) -
        toFiniteNonNeg(a.member.weekCappedMinutes, 0) ||
      toFiniteNonNeg(b.member.daysActiveThisWeek, 0) -
        toFiniteNonNeg(a.member.daysActiveThisWeek, 0) ||
      a.member.username.localeCompare(b.member.username) ||
      a.member.id.localeCompare(b.member.id)
  );
  return scored.map((entry, idx) => ({ ...entry, rank: idx + 1 }));
}

export function formatMinutes(totalMinutes: number): string {
  const rounded = Math.round(toFiniteNonNeg(totalMinutes, 0));
  const hrs = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function formatTimer(totalSeconds: number): string {
  const s = Math.floor(toFiniteNonNeg(totalSeconds, 0));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
