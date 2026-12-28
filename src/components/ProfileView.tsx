import { Bookmark, Flame, Grid3X3, Pencil, ShieldCheck, TrendingUp } from 'lucide-react';
import { useState } from 'react';
import type { LeaderboardEntry, Member, Receipt, SquadConfig } from '../types';
import { formatMinutes } from '../lib/scoring';
import { Avatar } from './Avatar';
import { ProofCanvas } from './ProofCanvas';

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
  const [selectedReceipt, setSelectedReceipt] = useState<Receipt | null>(null);

  const myReceipts = receipts.filter((r) => r.authorId === member.id);
  const savedReceipts = receipts.filter((r) => r.bookmarked);
  const displayed = gridTab === 'posts' ? myReceipts : savedReceipts;

  const capPct = Math.min(100, Math.round((member.todayRawMinutes / squad.dailyCapMinutes) * 100));
  const maxDay = Math.max(squad.dailyCapMinutes, ...member.dailyHistory, 1);

  return (
    <div className="space-y-4">
      {/* Classic IG Profile Header */}
      <section className="bg-surface border-hairline border-b p-5 sm:rounded-xl sm:border">
        <div className="flex items-center gap-6">
          <Avatar member={member} size="xl" ring="ig" />

          <div className="flex-1 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-primary text-xl font-extrabold">{member.username}</h2>
              {entry && entry.improvementPct > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                  <TrendingUp className="h-3 w-3" />+{entry.improvementPct}% comeback
                </span>
              )}
            </div>

            <div className="flex gap-6 text-center sm:text-left">
              <div>
                <p className="text-primary text-base font-extrabold tabular-nums">
                  {member.sessionsCount}
                </p>
                <p className="text-secondary text-[11px]">blocks</p>
              </div>
              <div>
                <p className="text-primary inline-flex items-center gap-0.5 text-base font-extrabold tabular-nums">
                  {member.streakDays}
                  <Flame className="h-4 w-4 text-orange-500" />
                </p>
                <p className="text-secondary text-[11px]">streak</p>
              </div>
              <div>
                <p className="text-primary text-base font-extrabold tabular-nums">
                  {entry ? entry.totalPts.toLocaleString() : member.weekBasePts}
                </p>
                <p className="text-secondary text-[11px]">week pts</p>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 space-y-1">
          <p className="text-primary text-sm font-bold">
            {member.displayName} · <span className="text-secondary font-medium">{member.major}</span>
          </p>
          <p className="text-secondary text-xs leading-relaxed">{member.bio}</p>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onStartFocus}
            className="min-w-[130px] flex-1 rounded-lg bg-[#0095f6] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#1877f2] active:scale-[0.98]"
          >
            Start Focus Block
          </button>
          <button
            type="button"
            onClick={onEditProfile}
            className="bg-elevated text-primary inline-flex min-w-[110px] items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition hover:opacity-90 active:scale-[0.98]"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit Profile
          </button>
          <button
            type="button"
            onClick={onCopyInvite}
            className="bg-elevated text-primary min-w-[120px] flex-1 rounded-lg px-3 py-2 text-xs font-bold transition hover:opacity-90 active:scale-[0.98]"
          >
            Invite ({squad.inviteCode})
          </button>
        </div>

        {/* Daily Cap + Weekly Sparkline */}
        <div className="border-subtle mt-5 grid gap-4 border-t pt-4 sm:grid-cols-2">
          <div>
            <div className="flex items-center justify-between text-[11px] font-semibold">
              <span className="text-secondary flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> Today's Cap
              </span>
              <span className="text-primary">
                {formatMinutes(member.todayRawMinutes)} / {formatMinutes(squad.dailyCapMinutes)}
              </span>
            </div>
            <div className="bg-elevated mt-2 h-2 w-full overflow-hidden rounded-full">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${capPct}%` }}
              />
            </div>
            <p className="text-muted mt-1.5 text-[10px]">
              14-day baseline floor: {formatMinutes(Math.max(60, member.baselineMinutesPerDay))}/day
            </p>
          </div>

          <div className="flex items-end justify-between gap-1.5 pt-2">
            {member.dailyHistory.map((mins, idx) => (
              <div key={DAYS[idx]} className="flex flex-1 flex-col items-center gap-1">
                <div className="bg-elevated flex h-12 w-full items-end overflow-hidden rounded-md">
                  <div
                    className={`w-full rounded-md ${
                      mins >= squad.dailyCapMinutes ? 'bg-amber-400' : 'ig-btn-gradient'
                    }`}
                    style={{ height: `${Math.round((mins / maxDay) * 100)}%` }}
                    title={`${DAYS[idx]}: ${formatMinutes(mins)}`}
                  />
                </div>
                <span className="text-muted text-[9px] font-semibold">{DAYS[idx]}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* IG 3-Column Grid */}
      <section className="bg-surface border-hairline overflow-hidden border-y sm:rounded-xl sm:border">
        <div className="border-subtle flex border-b">
          <button
            type="button"
            onClick={() => setGridTab('posts')}
            className={`flex flex-1 items-center justify-center gap-1.5 py-3 text-xs font-bold uppercase tracking-wider transition ${
              gridTab === 'posts'
                ? 'border-b-2 border-neutral-900 text-primary dark:border-white'
                : 'text-muted'
            }`}
          >
            <Grid3X3 className="h-4 w-4" /> Receipts
          </button>
          <button
            type="button"
            onClick={() => setGridTab('saved')}
            className={`flex flex-1 items-center justify-center gap-1.5 py-3 text-xs font-bold uppercase tracking-wider transition ${
              gridTab === 'saved'
                ? 'border-b-2 border-neutral-900 text-primary dark:border-white'
                : 'text-muted'
            }`}
          >
            <Bookmark className="h-4 w-4" /> Saved
          </button>
        </div>

        {displayed.length === 0 ? (
          <div className="text-secondary p-10 text-center text-xs">
            {gridTab === 'posts'
              ? 'No receipts posted yet — finish your first focus block!'
              : 'Bookmark study receipts from your squad to save them here.'}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-0.5 sm:gap-1 sm:p-1">
            {displayed.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedReceipt(r)}
                className="overflow-hidden focus:outline-none hover:opacity-90"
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setSelectedReceipt(null)}
        >
          <div
            className="bg-surface border-hairline w-full max-w-md overflow-hidden rounded-2xl border shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <ProofCanvas
              visual={selectedReceipt.visual}
              subject={selectedReceipt.subject}
              durationMinutes={selectedReceipt.durationMinutes}
              awardedPts={selectedReceipt.awardedPts}
              wasCapped={selectedReceipt.wasCapped}
            />
            <div className="space-y-2 p-4">
              <p className="text-primary text-sm font-bold">{selectedReceipt.goalText}</p>
              <p className="text-secondary text-xs leading-relaxed">{selectedReceipt.recapText}</p>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="bg-elevated text-primary mt-2 w-full rounded-lg py-2 text-xs font-bold"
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
