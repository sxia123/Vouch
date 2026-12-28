import { useState } from 'react';
import {
  Check,
  Copy,
  Flame,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import type { LeaderboardEntry, SquadConfig } from '../types';
import { formatMinutes } from '../lib/scoring';
import { Avatar } from './Avatar';

interface LeaderboardViewProps {
  squad: SquadConfig;
  entries: LeaderboardEntry[];
  onChangeDailyCap: (minutes: number) => void;
  onCopyInvite: () => void;
  onOpenStory: (memberId: string) => void;
  onOpenWrapped: () => void;
}

type SortMode = 'total' | 'improved' | 'consistency';

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50';

export function LeaderboardView({
  squad,
  entries,
  onChangeDailyCap,
  onCopyInvite,
  onOpenStory,
  onOpenWrapped,
}: LeaderboardViewProps) {
  const [sortMode, setSortMode] = useState<SortMode>('total');
  const [copied, setCopied] = useState(false);

  const squadTotalPts = entries.reduce((sum, e) => sum + e.totalPts, 0);
  const coopPct = Math.min(100, Math.round((squadTotalPts / squad.weeklyCoopTargetPts) * 100));

  const sorted = [...entries].sort((a, b) => {
    if (sortMode === 'improved') return b.improvementPct - a.improvementPct || b.totalPts - a.totalPts;
    if (sortMode === 'consistency')
      return b.member.streakDays - a.member.streakDays || b.totalPts - a.totalPts;
    return b.totalPts - a.totalPts;
  });

  const top3 = entries.slice(0, 3);

  const handleCopy = () => {
    onCopyInvite();
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Squad Header + Co-Op Weekly Goal */}
      <section className="bg-surface border-hairline border-b p-6 sm:rounded-2xl sm:border">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-primary text-xl font-bold tracking-[-0.03em]">
                {squad.name}
              </h2>
              <span className="bg-elevated border-hairline text-secondary inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums">
                <Users className="h-3 w-3" /> {entries.length}/{squad.maxMembers}
              </span>
            </div>
            <p className="text-secondary text-xs leading-[1.55]">
              Resets Monday · daily cap stops grinding past{' '}
              <span className="tabular-nums">{Math.round(squad.dailyCapMinutes / 60)}h</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenWrapped}
              className={`ig-btn-gradient inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold text-white transition duration-150 ease-out hover:opacity-90 active:scale-[0.98] ${FOCUS_RING}`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Weekly Wrapped</span>
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className={`bg-elevated border-hairline text-primary inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition duration-150 ease-out hover:border-zinc-400/50 active:scale-[0.98] ${FOCUS_RING}`}
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5 text-muted" />}
              <span className="font-mono tabular-nums">{copied ? 'Copied' : squad.inviteCode}</span>
            </button>
          </div>
        </div>

        {/* Shared Co-Op Bar */}
        <div className="bg-elevated border-hairline mt-6 rounded-xl border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-primary flex items-center gap-2 font-semibold">
              <Trophy className="h-3.5 w-3.5 text-secondary" />
              Squad Co-Op Goal
            </span>
            <span className="text-primary font-semibold tabular-nums">
              {squadTotalPts.toLocaleString()}{' '}
              <span className="text-muted font-normal">
                / {squad.weeklyCoopTargetPts.toLocaleString()} pts ({coopPct}%)
              </span>
            </span>
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10">
            <div
              className="ig-btn-gradient h-full rounded-full transition-all duration-200 ease-out"
              style={{ width: `${coopPct}%` }}
            />
          </div>
          <p className="text-secondary mt-2 text-xs leading-[1.55]">
            Everyone keeps the Squad Streak when the bar hits{' '}
            <span className="tabular-nums">100%</span> — <span className="tabular-nums">#1</span> cheers for{' '}
            <span className="tabular-nums">#{entries.length}</span>.
          </p>
        </div>

        {/* Healthy Daily Cap selector */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          <span className="text-secondary flex items-center gap-2 text-xs font-medium">
            <ShieldCheck className="h-4 w-4 text-emerald-500" />
            Healthy Daily Cap
          </span>
          <div className="bg-elevated border-hairline inline-flex rounded-lg border p-0.5">
            {[360, 420, 480].map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => onChangeDailyCap(mins)}
                className={`rounded-md px-3 py-1 text-xs font-semibold tabular-nums transition duration-150 ease-out ${FOCUS_RING} ${
                  squad.dailyCapMinutes === mins
                    ? 'bg-surface border-hairline text-primary border'
                    : 'text-muted hover:text-primary'
                }`}
              >
                {mins / 60}h
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Top 3 Podium (when 3+ squadmates) or Solo Spotlight */}
      {entries.length >= 3 ? (
        <section className="grid grid-cols-3 gap-4 px-4 sm:px-0">
          {[top3[1], top3[0], top3[2]].map((entry, visualIdx) => {
            if (!entry) return null;
            const isFirst = visualIdx === 1;
            return (
              <button
                key={entry.member.id}
                type="button"
                onClick={() => !entry.member.isCurrentUser && onOpenStory(entry.member.id)}
                className={`bg-surface border-hairline hover:bg-elevated flex flex-col items-center rounded-2xl border p-4 text-center transition duration-150 ease-out active:scale-[0.98] ${FOCUS_RING} ${
                  isFirst ? 'border-zinc-400/50 dark:border-white/20' : ''
                }`}
              >
                <span
                  className={`mb-2 rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                    entry.rank === 1
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                      : 'bg-elevated border-hairline text-secondary border'
                  }`}
                >
                  #{entry.rank}
                </span>
                <Avatar
                  member={entry.member}
                  size={isFirst ? 'lg' : 'md'}
                  ring={entry.member.isLive ? 'live' : isFirst ? 'ig' : 'muted'}
                />
                <p className="text-primary mt-3 w-full truncate text-xs font-semibold">
                  {entry.member.displayName.split(' ')[0]}
                </p>
                <p className="text-primary mt-0.5 text-base font-bold tracking-[-0.02em] tabular-nums">
                  {entry.totalPts.toLocaleString()}
                </p>
                <p className="text-secondary mt-0.5 text-[11px] font-medium tabular-nums">
                  {entry.improvementPct > 0
                    ? `+${entry.improvementPct}% boost`
                    : `${entry.member.streakDays}d streak`}
                </p>
              </button>
            );
          })}
        </section>
      ) : (
        <section className="bg-surface border-hairline mx-4 flex flex-col items-center rounded-2xl border p-6 text-center sm:mx-0">
          <p className="text-primary text-sm font-semibold tracking-[-0.02em]">
            Share <span className="font-mono">{squad.inviteCode}</span> to fill your podium
          </p>
          <p className="text-secondary mt-2 max-w-sm text-xs leading-[1.55]">
            Invite up to <span className="tabular-nums">{squad.maxMembers - entries.length}</span>{' '}
            more friends to unlock head-to-head rankings and shared streak bonuses.
          </p>
        </section>
      )}

      {/* Filter Tabs & Full Squad List */}
      <section className="bg-surface border-hairline overflow-hidden border-y sm:rounded-2xl sm:border">
        <div className="border-subtle flex items-center gap-2 border-b px-4 py-3">
          {(
            [
              { id: 'total', label: 'Total Score' },
              { id: 'improved', label: 'Most Improved' },
              { id: 'consistency', label: 'Streak' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSortMode(tab.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition duration-150 ease-out ${FOCUS_RING} ${
                sortMode === tab.id
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-secondary hover:bg-elevated hover:text-primary'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <ul className="divide-y divide-[var(--border-subtle)]">
          {sorted.map((entry, idx) => {
            const wasCappedThisWeek = entry.member.weekRawMinutes > entry.member.weekCappedMinutes;
            return (
              <li
                key={entry.member.id}
                className={`flex items-center gap-4 px-4 py-3.5 transition duration-150 ease-out sm:px-6 ${
                  entry.member.isCurrentUser ? 'bg-elevated/70' : 'hover:bg-elevated/40'
                }`}
              >
                <span className="text-muted w-6 text-center text-xs font-semibold tabular-nums">
                  {idx + 1}
                </span>

                <Avatar
                  member={entry.member}
                  size="sm"
                  ring={entry.member.isLive ? 'live' : 'muted'}
                />

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-primary truncate text-sm font-semibold tracking-[-0.015em]">
                      {entry.member.username}
                    </span>
                    {entry.member.isCurrentUser && (
                      <span className="bg-elevated border-hairline text-primary rounded border px-1.5 py-0.5 text-[10px] font-semibold">
                        You
                      </span>
                    )}
                    {entry.improvementPct > 0 && (
                      <span className="bg-elevated border-hairline text-secondary inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-medium tabular-nums">
                        <TrendingUp className="h-2.5 w-2.5 text-emerald-500" />+{entry.improvementPct}%
                      </span>
                    )}
                  </div>
                  <div className="text-secondary mt-1 flex flex-wrap items-center gap-3 text-xs tabular-nums">
                    <span>
                      {formatMinutes(entry.member.weekCappedMinutes)} counted
                      {wasCappedThisWeek && (
                        <span className="text-muted ml-1">
                          ({formatMinutes(entry.member.weekRawMinutes)} raw · capped)
                        </span>
                      )}
                    </span>
                    <span className="text-muted inline-flex items-center gap-1">
                      <Flame className="h-3 w-3 text-orange-500" />
                      {entry.member.streakDays}d
                    </span>
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-primary text-sm font-bold tracking-[-0.02em] tabular-nums">
                    {entry.totalPts.toLocaleString()}
                  </div>
                  <div className="text-muted text-[10px] font-medium">pts</div>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
