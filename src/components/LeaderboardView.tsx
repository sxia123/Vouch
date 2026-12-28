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
    <div className="space-y-4 px-0 pb-6 sm:px-0">
      {/* Squad Header + Co-Op Weekly Goal */}
      <section className="bg-surface border-hairline border-b p-5 sm:rounded-xl sm:border">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-primary text-lg font-extrabold tracking-tight">
                {squad.name}
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/10 px-2 py-0.5 text-[11px] font-bold text-violet-600 dark:text-violet-400">
                <Users className="h-3 w-3" /> {entries.length}/{squad.maxMembers}
              </span>
            </div>
            <p className="text-secondary mt-0.5 text-xs">
              Weekly reset Monday · daily cap stops grinding past {Math.round(squad.dailyCapMinutes / 60)}h
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenWrapped}
              className="ig-btn-gradient inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold text-white shadow-sm transition hover:opacity-95 active:scale-95"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Weekly Wrapped</span>
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="bg-elevated text-primary hover:opacity-90 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied!' : squad.inviteCode}</span>
            </button>
          </div>
        </div>

        {/* Shared Co-Op Bar */}
        <div className="mt-4 rounded-xl bg-gradient-to-r from-orange-500/10 via-pink-500/10 to-violet-500/10 p-3.5">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-primary flex items-center gap-1.5">
              <Trophy className="h-4 w-4 text-amber-500" />
              Squad Co-Op Goal
            </span>
            <span className="ig-text-gradient font-extrabold">
              {squadTotalPts.toLocaleString()} / {squad.weeklyCoopTargetPts.toLocaleString()} pts ({coopPct}%)
            </span>
          </div>
          <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
            <div
              className="ig-btn-gradient bar-shimmer h-full rounded-full transition-all duration-700"
              style={{ width: `${coopPct}%` }}
            />
          </div>
          <p className="text-secondary mt-2 text-[11px]">
            Everyone keeps the Squad Streak when the bar hits 100% — #1 cheers for #{entries.length}.
          </p>
        </div>

        {/* Healthy Daily Cap selector */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <span className="text-secondary flex items-center gap-1.5 text-xs font-medium">
            <ShieldCheck className="h-4 w-4 text-emerald-500" />
            Healthy Daily Cap (anti-burnout)
          </span>
          <div className="bg-elevated inline-flex rounded-lg p-0.5">
            {[360, 420, 480].map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => onChangeDailyCap(mins)}
                className={`rounded-md px-2.5 py-1 text-xs font-bold transition ${
                  squad.dailyCapMinutes === mins
                    ? 'bg-surface text-primary shadow-sm'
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
        <section className="grid grid-cols-3 gap-2.5 px-3 sm:px-0">
          {[top3[1], top3[0], top3[2]].map((entry, visualIdx) => {
            if (!entry) return null;
            const isFirst = visualIdx === 1;
            return (
              <button
                key={entry.member.id}
                type="button"
                onClick={() => !entry.member.isCurrentUser && onOpenStory(entry.member.id)}
                className={`bg-surface border-hairline flex flex-col items-center rounded-xl border p-3 text-center transition duration-200 hover:-translate-y-1 hover:shadow-md active:scale-[0.98] ${
                  isFirst ? 'ring-2 ring-amber-400/70' : ''
                }`}
              >
                <span
                  className={`mb-2 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                    entry.rank === 1
                      ? 'bg-amber-400 text-amber-950'
                      : entry.rank === 2
                      ? 'bg-slate-200 text-slate-800'
                      : 'bg-orange-200 text-orange-900'
                  }`}
                >
                  #{entry.rank}
                </span>
                <Avatar
                  member={entry.member}
                  size={isFirst ? 'lg' : 'md'}
                  ring={entry.member.isLive ? 'live' : 'ig'}
                />
                <p className="text-primary mt-2 w-full truncate text-xs font-bold">
                  {entry.member.displayName.split(' ')[0]}
                </p>
                <p className="text-primary text-sm font-extrabold tabular-nums">
                  {entry.totalPts.toLocaleString()}
                </p>
                <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                  {entry.improvementPct > 0 ? `+${entry.improvementPct}% boost` : `${entry.member.streakDays}d streak`}
                </p>
              </button>
            );
          })}
        </section>
      ) : (
        <section className="bg-surface border-hairline mx-3 flex flex-col items-center rounded-xl border p-5 text-center sm:mx-0">
          <p className="text-primary text-sm font-bold">
            Share <span className="font-mono text-[#0095f6]">{squad.inviteCode}</span> to fill your podium
          </p>
          <p className="text-secondary mt-1 max-w-sm text-xs">
            Invite up to {squad.maxMembers - entries.length} more friends to unlock head-to-head rankings and shared streak bonuses.
          </p>
        </section>
      )}

      {/* Filter Tabs */}
      <section className="bg-surface border-hairline overflow-hidden border-y sm:rounded-xl sm:border">
        <div className="border-subtle flex items-center gap-1 border-b px-3 py-2">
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
              className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                sortMode === tab.id
                  ? 'bg-primary text-white bg-neutral-900 dark:bg-white dark:text-black'
                  : 'text-secondary hover:bg-elevated'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Full Squad List */}
        <ul className="divide-y divide-[var(--border-subtle)]">
          {sorted.map((entry, idx) => {
            const wasCappedThisWeek = entry.member.weekRawMinutes > entry.member.weekCappedMinutes;
            return (
              <li
                key={entry.member.id}
                className={`flex items-center gap-3 px-4 py-3 ${
                  entry.member.isCurrentUser ? 'bg-[#0095f6]/5' : ''
                }`}
              >
                <span className="text-muted w-5 text-center text-xs font-extrabold tabular-nums">
                  {idx + 1}
                </span>

                <Avatar
                  member={entry.member}
                  size="sm"
                  ring={entry.member.isLive ? 'live' : entry.improvementPct >= 15 ? 'verified' : 'muted'}
                />

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-primary truncate text-sm font-semibold">
                      {entry.member.username}
                    </span>
                    {entry.member.isCurrentUser && (
                      <span className="rounded bg-[#0095f6]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#0095f6]">
                        You
                      </span>
                    )}
                    {entry.improvementPct > 0 && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                        <TrendingUp className="h-2.5 w-2.5" />+{entry.improvementPct}%
                      </span>
                    )}
                  </div>
                  <div className="text-secondary mt-0.5 flex flex-wrap items-center gap-2 text-[11px]">
                    <span>
                      {formatMinutes(entry.member.weekCappedMinutes)} counted
                      {wasCappedThisWeek && (
                        <span className="ml-1 text-amber-600 dark:text-amber-400">
                          ({formatMinutes(entry.member.weekRawMinutes)} raw · capped)
                        </span>
                      )}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-orange-500">
                      <Flame className="h-3 w-3" />
                      {entry.member.streakDays}d
                    </span>
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-primary text-sm font-extrabold tabular-nums">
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
