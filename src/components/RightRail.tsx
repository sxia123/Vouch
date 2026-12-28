import { ArrowRight, Cloud, Flame, HardDrive, ShieldCheck, Trophy, Users } from 'lucide-react';
import type { LeaderboardEntry, Member, SquadConfig } from '../types';
import type { AppMode } from '../lib/storage';
import { formatMinutes } from '../lib/scoring';
import { getSupabaseStatus } from '../lib/supabase';
import { Avatar } from './Avatar';

interface RightRailProps {
  mode: AppMode;
  currentUser: Member;
  squad: SquadConfig;
  entries: LeaderboardEntry[];
  onOpenLeaderboard: () => void;
  onOpenProfile: () => void;
  onOpenStory: (memberId: string) => void;
  onStartFocus: () => void;
  onJoinBlock?: (member: Member) => void;
}

export function RightRail({
  mode,
  currentUser,
  squad,
  entries,
  onOpenLeaderboard,
  onOpenProfile,
  onOpenStory,
  onStartFocus,
  onJoinBlock,
}: RightRailProps) {
  const squadTotalPts = entries.reduce((sum, e) => sum + e.totalPts, 0);
  const coopPct = Math.min(100, Math.round((squadTotalPts / squad.weeklyCoopTargetPts) * 100));
  const capPct = Math.min(100, Math.round((currentUser.todayRawMinutes / squad.dailyCapMinutes) * 100));
  const liveNow = entries.filter((e) => e.member.isLive && !e.member.isCurrentUser);
  const supabaseStatus = getSupabaseStatus();

  return (
    <aside className="sticky top-6 hidden w-[300px] shrink-0 space-y-5 xl:block">
      {/* Current user mini header */}
      <div className="flex items-center justify-between">
        <button type="button" onClick={onOpenProfile} className="flex items-center gap-3 text-left">
          <Avatar member={currentUser} size="md" ring="ig" />
          <div>
            <p className="text-primary text-sm font-bold">{currentUser.username}</p>
            <p className="text-secondary text-xs">
              {currentUser.displayName} · <Flame className="inline h-3 w-3 text-orange-500" />{' '}
              {currentUser.streakDays}d
            </p>
          </div>
        </button>
        <button
          type="button"
          onClick={onStartFocus}
          className="text-xs font-bold text-[#0095f6] transition hover:text-[#1877f2] active:scale-95"
        >
          Drop Proof
        </button>
      </div>

      {/* Squad Co-Op Card */}
      <div className="bg-surface border-hairline rounded-xl border p-4">
        <div className="flex items-center justify-between">
          <span className="text-primary flex items-center gap-1.5 text-xs font-extrabold">
            <Trophy className="h-4 w-4 text-amber-500" />
            Weekly Co-Op
          </span>
          <span className="text-secondary text-[11px] font-bold">
            {entries.length}/{squad.maxMembers} squad
          </span>
        </div>
        <div className="bg-elevated mt-2.5 h-2 w-full overflow-hidden rounded-full">
          <div
            className="ig-btn-gradient bar-shimmer h-full rounded-full transition-all duration-700"
            style={{ width: `${coopPct}%` }}
          />
        </div>
        <div className="mt-1.5 flex items-center justify-between text-[11px]">
          <span className="text-secondary font-medium">
            {squadTotalPts.toLocaleString()} / {squad.weeklyCoopTargetPts.toLocaleString()} pts
          </span>
          <span className="ig-text-gradient font-extrabold">{coopPct}%</span>
        </div>
      </div>

      {/* Daily Healthy Cap Card */}
      <div className="bg-surface border-hairline rounded-xl border p-4">
        <div className="flex items-center justify-between text-xs font-bold">
          <span className="text-primary flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-emerald-500" />
            Your Daily Cap
          </span>
          <span className="text-secondary tabular-nums">
            {formatMinutes(currentUser.todayRawMinutes)} / {formatMinutes(squad.dailyCapMinutes)}
          </span>
        </div>
        <div className="bg-elevated mt-2.5 h-2 w-full overflow-hidden rounded-full">
          <div
            className={`h-full rounded-full transition-all ${
              capPct >= 100 ? 'bg-amber-400' : 'bg-emerald-500'
            }`}
            style={{ width: `${capPct}%` }}
          />
        </div>
        <p className="text-muted mt-2 text-[11px]">
          {capPct >= 100
            ? 'Cap reached — rest guilt-free!'
            : 'Anti-burnout cap keeps rankings fair.'}
        </p>
      </div>

      {/* Top Movers Preview */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-secondary text-xs font-bold">Squad Leaderboard</span>
          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="text-primary inline-flex items-center gap-0.5 text-xs font-bold hover:opacity-70"
          >
            See all <ArrowRight className="h-3 w-3" />
          </button>
        </div>

        <div className="space-y-2.5">
          {entries.slice(0, 4).map((entry) => (
            <button
              key={entry.member.id}
              type="button"
              onClick={() => !entry.member.isCurrentUser && onOpenStory(entry.member.id)}
              className="flex w-full items-center gap-2.5 text-left"
            >
              <Avatar
                member={entry.member}
                size="sm"
                ring={entry.member.isLive ? 'live' : 'none'}
              />
              <div className="min-w-0 flex-1">
                <p className="text-primary truncate text-xs font-semibold">
                  #{entry.rank} {entry.member.username}
                </p>
                <p className="text-muted truncate text-[11px]">
                  {entry.improvementPct > 0
                    ? `+${entry.improvementPct}% comeback boost`
                    : `${formatMinutes(entry.member.weekCappedMinutes)} counted`}
                </p>
              </div>
              <span className="text-primary text-xs font-extrabold tabular-nums">
                {entry.totalPts.toLocaleString()}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Live Right Now */}
      {liveNow.length > 0 && (
        <div className="border-subtle space-y-2.5 border-t pt-3">
          <p className="text-secondary text-[11px] font-bold">
            <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-rose-500" />
            {liveNow.length} squadmate{liveNow.length === 1 ? '' : 's'} focusing now
          </p>
          <div className="space-y-2">
            {liveNow.slice(0, 3).map(({ member }) => (
              <div
                key={member.id}
                className="bg-surface border-hairline flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2"
              >
                <button
                  type="button"
                  onClick={() => onOpenStory(member.id)}
                  className="flex min-w-0 items-center gap-2 text-left"
                >
                  <Avatar member={member} size="xs" ring="live" />
                  <div className="min-w-0">
                    <p className="text-primary truncate text-[11px] font-bold">
                      {member.username}
                    </p>
                    <p className="text-muted truncate text-[10px]">
                      {member.liveSubject ?? 'Focusing'}
                    </p>
                  </div>
                </button>
                {onJoinBlock && (
                  <button
                    type="button"
                    onClick={() => onJoinBlock(member)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-violet-500/12 px-2.5 py-1 text-[10px] font-extrabold text-violet-600 transition hover:bg-violet-500/20 active:scale-95 dark:text-violet-300"
                  >
                    <Users className="h-2.5 w-2.5" />
                    Join Block
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Supabase Sync Status Chip */}
      <div
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold ${
          supabaseStatus.configured
            ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
            : 'border-hairline bg-elevated text-secondary'
        }`}
        title={supabaseStatus.message}
      >
        {supabaseStatus.configured ? (
          <>
            <Cloud className="h-3 w-3 text-emerald-500" />
            <span>Cloud Sync Ready</span>
          </>
        ) : (
          <>
            <HardDrive className="h-3 w-3 text-muted" />
            <span>Local Storage · see SUPABASE_SETUP.md</span>
          </>
        )}
      </div>

      <p className="text-muted text-[10px] leading-relaxed">
        Vouch ({mode === 'live' ? 'Live Mode' : 'Demo Mode'}) · No-cap study proof for small friend squads.
      </p>
    </aside>
  );
}
