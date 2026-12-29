import { Bookmark, Grid3X3, Pencil, ShieldCheck, TrendingUp, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { LeaderboardEntry, Member, Receipt, SquadConfig } from '../types';
import { formatMinutes } from '../lib/scoring';
import { Avatar } from './Avatar';
import { ProofCanvas } from './ProofCanvas';
import { VouchEmoji } from './VouchEmoji';

interface ProfileViewProps {
  member: Member;
  entry?: LeaderboardEntry;
  squad: SquadConfig;
  receipts: Receipt[];
  onStartFocus: () => void;
  onEditProfile: () => void;
  onCopyInvite: () => void;
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50';

export function ProfileView({
  member,
  entry,
  squad,
  receipts,
  onStartFocus,
  onEditProfile,
  onCopyInvite,
}: ProfileViewProps) {
  const [gridTab, setGridTab] = useState<'posts' | 'saved'>('posts');
  const [selectedReceiptId, setSelectedReceiptId] = useState<string | null>(null);

  const selectedReceipt = selectedReceiptId
    ? receipts.find((r) => r.id === selectedReceiptId) ?? null
    : null;

  useEffect(() => {
    if (!selectedReceipt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedReceiptId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedReceipt]);

  const myReceipts = receipts.filter((r) => r.authorId === member.id);
  const savedReceipts = receipts.filter((r) => r.bookmarked);
  const displayed = gridTab === 'posts' ? myReceipts : savedReceipts;

  const safeCap = Math.max(1, squad.dailyCapMinutes);
  const capPct = Math.min(100, Math.max(0, Math.round((member.todayRawMinutes / safeCap) * 100)));
  const maxDay = Math.max(safeCap, ...member.dailyHistory, 1);

  return (
    <div className="space-y-6 pb-8">
      {/* Classic IG Profile Header */}
      <section className="bg-surface border-hairline border-b p-6 sm:rounded-2xl sm:border">
        <div className="flex items-center gap-6">
          <Avatar member={member} size="xl" ring="ig" />

          <div className="min-w-0 flex-1 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-primary truncate text-xl font-bold tracking-[-0.03em]">
                {member.username}
              </h2>
              {entry && entry.improvementPct > 0 && (
                <span className="chip-stamp inline-flex items-center gap-1 tabular-nums">
                  <TrendingUp className="h-3 w-3 text-emerald-500" />+{entry.improvementPct}% comeback
                </span>
              )}
            </div>

            <div className="flex gap-6 text-left">
              <div>
                <p className="text-primary font-mono text-base font-bold tracking-[-0.02em] tabular-nums">
                  {member.sessionsCount}
                </p>
                <p className="text-muted text-xs">blocks</p>
              </div>
              <div>
                <p className="text-primary inline-flex items-center gap-1 font-mono text-base font-bold tracking-[-0.02em] tabular-nums">
                  {member.streakDays}
                  <VouchEmoji name="fire" size={14} active />
                </p>
                <p className="text-muted text-xs">streak</p>
              </div>
              <div>
                <p className="text-primary font-mono text-base font-bold tracking-[-0.02em] tabular-nums">
                  {entry ? entry.totalPts.toLocaleString() : member.weekBasePts.toLocaleString()}
                </p>
                <p className="text-muted text-xs">week pts</p>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 space-y-1">
          <p className="text-primary text-sm font-semibold">
            {member.displayName}{' '}
            <span className="text-muted font-normal">· {member.major}</span>
          </p>
          <p className="text-secondary text-xs leading-[1.55]">{member.bio}</p>
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onStartFocus}
            className="btn-primary min-w-[140px] flex-1 text-xs"
          >
            Start Focus Block
          </button>
          <button
            type="button"
            onClick={onEditProfile}
            className="btn-secondary min-w-[120px] text-xs"
          >
            <Pencil className="text-secondary h-3.5 w-3.5" />
            Edit Profile
          </button>
          <button
            type="button"
            onClick={onCopyInvite}
            className="btn-stamp min-w-[120px] flex-1 justify-center py-2 tabular-nums"
          >
            Invite · {squad.inviteCode}
          </button>
        </div>

        {/* Daily Cap + Weekly Sparkline */}
        <div className="border-subtle mt-6 grid gap-6 border-t pt-6 sm:grid-cols-2">
          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-secondary flex items-center gap-1.5 font-medium">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> Today&apos;s Cap
              </span>
              <span className="text-primary font-mono font-semibold tabular-nums">
                {formatMinutes(member.todayRawMinutes)}{' '}
                <span className="text-muted font-normal">/ {formatMinutes(squad.dailyCapMinutes)}</span>
              </span>
            </div>
            <div className="bg-elevated mt-2 h-2 w-full overflow-hidden rounded-full">
              <div
                className={`h-full rounded-full transition-all duration-200 ease-out ${
                  capPct >= 100 ? 'bg-amber-400' : 'bg-emerald-500'
                }`}
                style={{ width: `${capPct}%` }}
              />
            </div>
            <p className="text-muted mt-2 font-mono text-[11px] tabular-nums">
              14d baseline: {formatMinutes(Math.max(60, member.baselineMinutesPerDay))}/day
            </p>
          </div>

          <div className="flex items-end justify-between gap-2 pt-2">
            {member.dailyHistory.map((mins, idx) => (
              <div key={DAYS[idx]} className="flex flex-1 flex-col items-center gap-2">
                <div className="bg-elevated flex h-12 w-full items-end overflow-hidden rounded-md">
                  <div
                    className={`w-full rounded-md transition-all duration-200 ease-out ${
                      mins >= squad.dailyCapMinutes
                        ? 'bg-amber-400'
                        : 'bg-zinc-900 dark:bg-zinc-100'
                    }`}
                    style={{ height: `${Math.round((mins / maxDay) * 100)}%` }}
                    title={`${DAYS[idx]}: ${formatMinutes(mins)}`}
                  />
                </div>
                <span className="text-muted font-mono text-[10px] font-medium tabular-nums">{DAYS[idx]}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* IG 3-Column Grid */}
      <section className="bg-surface border-hairline overflow-hidden border-y sm:rounded-2xl sm:border">
        <div className="border-subtle flex border-b">
          <button
            type="button"
            onClick={() => setGridTab('posts')}
            aria-pressed={gridTab === 'posts'}
            className={`flex flex-1 items-center justify-center gap-2 py-3 text-xs font-semibold uppercase tracking-[0.06em] transition duration-150 ease-out ${FOCUS_RING} ${
              gridTab === 'posts'
                ? 'text-primary border-b-2 border-zinc-900 dark:border-zinc-100'
                : 'text-muted hover:text-primary'
            }`}
          >
            <Grid3X3 className="h-3.5 w-3.5" /> Receipts
          </button>
          <button
            type="button"
            onClick={() => setGridTab('saved')}
            aria-pressed={gridTab === 'saved'}
            className={`flex flex-1 items-center justify-center gap-2 py-3 text-xs font-semibold uppercase tracking-[0.06em] transition duration-150 ease-out ${FOCUS_RING} ${
              gridTab === 'saved'
                ? 'text-primary border-b-2 border-zinc-900 dark:border-zinc-100'
                : 'text-muted hover:text-primary'
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" /> Saved
          </button>
        </div>

        {displayed.length === 0 ? (
          <div className="text-secondary p-12 text-center text-xs leading-[1.55]">
            {gridTab === 'posts'
              ? 'No receipts posted yet — finish your first focus block.'
              : 'Bookmark study receipts from your squad to save them here.'}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-0.5 sm:gap-2 sm:p-2">
            {displayed.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedReceiptId(r.id)}
                className={`overflow-hidden rounded-sm transition duration-150 ease-out hover:opacity-90 sm:rounded-lg ${FOCUS_RING}`}
              >
                <ProofCanvas
                  visual={r.visual}
                  subject={r.subject}
                  durationMinutes={r.durationMinutes}
                  awardedPts={r.awardedPts}
                  wasCapped={r.wasCapped}
                  compact
                />
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Lightweight Receipt Preview Modal */}
      {selectedReceipt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Receipt preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#09090b]/80 p-4 backdrop-blur-sm"
          onClick={() => setSelectedReceiptId(null)}
        >
          <div
            className="bg-surface border-hairline relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSelectedReceiptId(null)}
              aria-label="Close receipt preview"
              className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-[#09090b]/60 text-white backdrop-blur-sm transition duration-150 ease-out hover:bg-[#09090b]/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/60"
            >
              <X className="h-4 w-4" />
            </button>
            <ProofCanvas
              visual={selectedReceipt.visual}
              subject={selectedReceipt.subject}
              durationMinutes={selectedReceipt.durationMinutes}
              awardedPts={selectedReceipt.awardedPts}
              wasCapped={selectedReceipt.wasCapped}
            />
            <div className="space-y-4 p-6">
              <div className="space-y-2">
                <p className="text-primary text-sm font-semibold tracking-[-0.015em]">
                  {selectedReceipt.goalText}
                </p>
                <p className="text-secondary text-xs leading-[1.55]">{selectedReceipt.recapText}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReceiptId(null)}
                className="btn-secondary w-full text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
