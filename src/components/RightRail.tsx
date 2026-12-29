import { ArrowRight, Cloud, HardDrive, ShieldCheck } from 'lucide-react';
import type { LeaderboardEntry, Member, SquadConfig } from '../types';
import type { AppMode } from '../lib/storage';
import { formatMinutes } from '../lib/scoring';
import { getSupabaseStatus } from '../lib/supabase';
import { Avatar } from './Avatar';
import { VouchEmoji } from './VouchEmoji';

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

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50';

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
  const safeCoopTarget = Math.max(1, squad.weeklyCoopTargetPts);
  const rawCoopPct = Math.round((squadTotalPts / safeCoopTarget) * 100);
  const coopBarPct = Math.min(100, Math.max(0, rawCoopPct));
  const safeCap = Math.max(1, squad.dailyCapMinutes);
  const capPct = Math.min(100, Math.max(0, Math.round((currentUser.todayRawMinutes / safeCap) * 100)));
  const rankedEntries = [...entries].sort((a, b) => a.rank - b.rank || b.totalPts - a.totalPts);
  const liveNow = rankedEntries.filter((e) => e.member.isLive && !e.member.isCurrentUser);
  const supabaseStatus = getSupabaseStatus();

  return (
    <aside className="sticky top-6 hidden w-[300px] shrink-0 space-y-6 xl:block">
      {/* Current user mini header */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenProfile}
          className={`flex min-w-0 items-center gap-3 rounded-lg text-left transition duration-150 ease-out hover:opacity-90 ${FOCUS_RING}`}
        >
          <Avatar member={currentUser} size="md" ring="ig" />
          <div className="min-w-0">
            <p className="text-primary truncate text-sm font-semibold tracking-[-0.015em]">
              {currentUser.username}
            </p>
            <p className="text-secondary flex items-center gap-1 truncate text-xs tabular-nums">
              <span>{currentUser.displayName} ·</span>
              <VouchEmoji name="fire" size={12} active />
              <span className="font-mono">{currentUser.streakDays}d</span>
            </p>
          </div>
        </button>
        <button
          type="button"
          onClick={onStartFocus}
          className="btn-ghost shrink-0 px-2.5 py-1.5 text-xs font-semibold text-[#0095f6]"
        >
          Drop Proof
        </button>
      </div>

      {/* Squad Co-Op Card */}
      <div className="bg-surface border-hairline rounded-2xl border p-4">
        <div className="flex items-center justify-between">
          <span className="text-primary flex items-center gap-2 text-xs font-semibold">
            <VouchEmoji name="trophy" size={14} active />
            Weekly Co-Op
          </span>
          <span className="text-muted font-mono text-[11px] font-medium tabular-nums">
            {entries.length}/{squad.maxMembers}
          </span>
        </div>
        <div className="bg-elevated mt-3 h-2 w-full overflow-hidden rounded-full">
          <div
            className="ig-btn-gradient h-full rounded-full transition-all duration-200 ease-out"
            style={{ width: `${coopBarPct}%` }}
          />
        </div>
        <div className="mt-2 flex items-center justify-between font-mono text-[11px] tabular-nums">
          <span className="text-secondary">
            {squadTotalPts.toLocaleString()} / {squad.weeklyCoopTargetPts.toLocaleString()} pts
          </span>
          <span className="text-primary font-semibold">{rawCoopPct}%</span>
        </div>
      </div>

      {/* Daily Healthy Cap Card */}
      <div className="bg-surface border-hairline rounded-2xl border p-4">
        <div className="flex items-center justify-between text-xs">
          <span className="text-primary flex items-center gap-2 font-semibold">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            Daily Cap
          </span>
          <span className="text-secondary font-mono text-[11px] font-medium tabular-nums">
            {formatMinutes(currentUser.todayRawMinutes)} / {formatMinutes(squad.dailyCapMinutes)}
          </span>
        </div>
        <div className="bg-elevated mt-3 h-2 w-full overflow-hidden rounded-full">
          <div
            className={`h-full rounded-full transition-all duration-200 ease-out ${
              capPct >= 100 ? 'bg-amber-400' : 'bg-emerald-500'
            }`}
            style={{ width: `${capPct}%` }}
          />
        </div>
        <p className="text-muted mt-2 text-xs leading-[1.55]">
          {capPct >= 100
            ? 'Cap reached — rest guilt-free.'
            : 'Anti-burnout cap keeps rankings fair.'}
        </p>
      </div>

      {/* Top Movers Preview */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-secondary text-xs font-semibold">Squad Leaderboard</span>
          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="btn-ghost px-2 py-1 text-xs font-medium"
          >
            See all <ArrowRight className="h-3 w-3" />
          </button>
        </div>

        <div className="space-y-2">
          {rankedEntries.slice(0, 4).map((entry) => (
            <button
              key={entry.member.id}
              type="button"
              disabled={entry.member.isCurrentUser}
              onClick={() => !entry.member.isCurrentUser && onOpenStory(entry.member.id)}
              className={`flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition duration-150 ease-out ${FOCUS_RING} ${
                entry.member.isCurrentUser ? 'cursor-default' : 'hover:bg-elevated'
              }`}
            >
              <Avatar
                member={entry.member}
                size="sm"
                ring={entry.member.isLive ? 'live' : 'none'}
              />
              <div className="min-w-0 flex-1">
                <p className="text-primary truncate text-xs font-semibold">
                  <span className="text-muted mr-1 font-mono tabular-nums">#{entry.rank}</span>
                  {entry.member.username}
                </p>
                <p className="text-muted truncate font-mono text-[10px] tabular-nums">
                  {entry.improvementPct > 0
                    ? `+${entry.improvementPct}% comeback boost`
                    : `${formatMinutes(entry.member.weekCappedMinutes)} counted`}
                </p>
              </div>
              <span className="text-primary font-mono text-xs font-bold tabular-nums">
                {entry.totalPts.toLocaleString()}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Live Right Now */}
      {liveNow.length > 0 && (
        <div className="border-subtle space-y-3 border-t pt-4">
          <p className="text-secondary text-xs font-medium tabular-nums">
            <span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-rose-500" />
            {liveNow.length} squadmate{liveNow.length === 1 ? '' : 's'} focusing now
          </p>
          <div className="space-y-2">
            {liveNow.slice(0, 3).map(({ member }) => (
              <div
                key={member.id}
                className="bg-surface border-hairline flex items-center justify-between gap-2 rounded-xl border p-2.5"
              >
                <button
                  type="button"
                  onClick={() => onOpenStory(member.id)}
                  className={`flex min-w-0 items-center gap-2 rounded-lg text-left transition duration-150 ease-out hover:opacity-85 ${FOCUS_RING}`}
                >
                  <Avatar member={member} size="xs" ring="live" />
                  <div className="min-w-0">
                    <p className="text-primary truncate text-[11px] font-semibold">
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
                    className="btn-stamp shrink-0"
                  >
                    <VouchEmoji name="coop" size={12} active />
                    Join Block
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Supabase Sync Status Chip */}
      <div className="space-y-2">
        <div
          className="chip-stamp inline-flex items-center gap-1.5"
          title={supabaseStatus.message}
        >
          {supabaseStatus.configured ? (
            <>
              <Cloud className="h-3 w-3 text-emerald-500" />
              <span className="text-primary">Cloud Sync Ready</span>
            </>
          ) : (
            <>
              <HardDrive className="text-muted h-3 w-3" />
              <span>Local Storage · see SUPABASE_SETUP.md</span>
            </>
          )}
        </div>

        <p className="text-muted text-[11px] leading-[1.55]">
          Vouch ({mode === 'live' ? 'Live Mode' : 'Demo Mode'}) · No-cap study proof for small friend squads.
        </p>
      </div>
    </aside>
  );
}
