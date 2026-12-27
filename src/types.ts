export type TabKey = 'home' | 'leaderboard' | 'focus' | 'activity' | 'profile';

export type ProofType = 'photo' | 'ai_recap' | 'ai_quiz' | 'honor_only';

export type VisualStyle =
  | 'notebook'
  | 'code'
  | 'whiteboard'
  | 'essay'
  | 'flashcards'
  | 'lab'
  | 'custom_photo';

export type ReactionKind = 'vouch' | 'cap' | 'cheer';

export interface Comment {
  id: string;
  authorId: string;
  text: string;
  createdAt: string;
}

export interface Member {
  id: string;
  username: string;
  displayName: string;
  initials: string;
  avatarGradient: string;
  major: string;
  bio: string;
  isCurrentUser?: boolean;
  isLive?: boolean;
  liveSubject?: string;
  liveMinutes?: number;
  streakDays: number;
  /** Rolling 14-day daily average in minutes (used for improvement bonus) */
  baselineMinutesPerDay: number;
  /** Raw minutes logged today (can exceed daily cap) */
  todayRawMinutes: number;
  /** Raw minutes logged this week (before daily cap clamping) */
  weekRawMinutes: number;
  /** Sum of daily-capped billable minutes this week */
  weekCappedMinutes: number;
  /** Days active this week (for consistency bonus) */
  daysActiveThisWeek: number;
  /** Base points earned this week before improvement multiplier */
  weekBasePts: number;
  /** Bonuses (ignition + consistency) accumulated this week */
  weekFlatBonusPts: number;
  /** Total sessions posted this week */
  sessionsCount: number;
  /** Daily minutes history (Mon–Sun) for compact profile chart */
  dailyHistory: number[];
}

export interface ProofVisual {
  style: VisualStyle;
  title: string;
  subtitle: string;
  snippets: string[];
  accentColor: string;
  photoDataUrl?: string;
}

export interface Receipt {
  id: string;
  authorId: string;
  subject: string;
  goalText: string;
  recapText: string;
  durationMinutes: number;
  billableMinutes: number;
  wasCapped: boolean;
  awardedPts: number;
  proofType: ProofType;
  verificationMultiplier: number;
  aiFeedback: string;
  startedFastBonus: boolean;
  coopVerified: boolean;
  coopPartner?: string;
  createdAtLabel: string;
  timestampMs: number;
  visual: ProofVisual;
  vouchIds: string[];
  capIds: string[];
  bookmarked: boolean;
  comments: Comment[];
}

export interface ActivityItem {
  id: string;
  actorId: string;
  type: 'vouch' | 'cap' | 'comment' | 'verified' | 'milestone' | 'join';
  text: string;
  timeLabel: string;
  bucket: 'Today' | 'This Week';
  receiptId?: string;
}

export interface SquadConfig {
  id: string;
  name: string;
  inviteCode: string;
  maxMembers: number;
  dailyCapMinutes: number; // 360 (6h) to 480 (8h)
  weeklyCoopTargetPts: number;
}

export interface VerificationResult {
  verified: boolean;
  confidence: number;
  feedback: string;
}

export interface LeaderboardEntry {
  member: Member;
  rank: number;
  baselineFloorMinutes: number;
  currentWeekAvgMinutes: number;
  deltaRatio: number;
  improvementPct: number;
  improvementBonusPts: number;
  totalPts: number;
  consistencyQualified: boolean;
}
