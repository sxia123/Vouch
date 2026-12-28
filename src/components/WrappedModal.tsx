import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Flame,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Trophy,
  X,
} from 'lucide-react';
import type { LeaderboardEntry, Receipt, SquadConfig } from '../types';
import { Avatar } from './Avatar';
import { VouchLogoMark } from './VouchLogo';

export interface WrappedModalProps {
  squad: SquadConfig;
  entries: LeaderboardEntry[];
  receipts: Receipt[];
  onClose: () => void;
  onCopySummary?: (text: string) => void;
}

const SLIDE_COUNT = 4;

const SLIDE_BACKGROUNDS = [
  'linear-gradient(155deg, #3b46b8 0%, #962fbf 34%, #d62976 68%, #fa7e1e 100%)',
  'linear-gradient(155deg, #0f172a 0%, #0e7490 48%, #10b981 100%)',
  'linear-gradient(155deg, #431407 0%, #ea580c 46%, #d62976 100%)',
  'linear-gradient(155deg, #1e1b4b 0%, #7c3aed 52%, #ec4899 100%)',
];

export function WrappedModal({
  squad,
  entries,
  receipts,
  onClose,
  onCopySummary,
}: WrappedModalProps) {
  const [slideIndex, setSlideIndex] = useState(0);
  const [copied, setCopied] = useState(false);

  const stats = useMemo(() => {
    const totalPts = entries.reduce((sum, entry) => sum + entry.totalPts, 0);
    const totalMinutes = entries.reduce((sum, entry) => sum + entry.member.weekCappedMinutes, 0);
    const totalSessions = entries.reduce((sum, entry) => sum + entry.member.sessionsCount, 0);
    const targetPts = Math.max(1, squad.weeklyCoopTargetPts);
    const pctHit = Math.round((totalPts / targetPts) * 100);
    const coopHit = totalPts >= targetPts;

    const mostImproved =
      entries.length > 0
        ? [...entries].sort(
            (a, b) =>
              b.improvementPct - a.improvementPct ||
              b.improvementBonusPts - a.improvementBonusPts ||
              b.totalPts - a.totalPts
          )[0]
        : null;

    const streakKing =
      entries.length > 0
        ? [...entries].sort(
            (a, b) =>
              b.member.streakDays - a.member.streakDays ||
              b.member.daysActiveThisWeek - a.member.daysActiveThisWeek ||
              b.member.sessionsCount - a.member.sessionsCount
          )[0]
        : null;

    const capCounts = new Map<string, number>();
    let totalCaps = 0;
    let totalVouches = 0;

    for (const receipt of receipts) {
      totalCaps += receipt.capIds.length;
      totalVouches += receipt.vouchIds.length;
      if (receipt.capIds.length > 0) {
        capCounts.set(
          receipt.authorId,
          (capCounts.get(receipt.authorId) ?? 0) + receipt.capIds.length
        );
      }
    }

    let capSurvivor: { entry: LeaderboardEntry; capsReceived: number } | null = null;
    for (const entry of entries) {
      const count = capCounts.get(entry.member.id) ?? 0;
      if (count > 0 && (!capSurvivor || count > capSurvivor.capsReceived)) {
        capSurvivor = { entry, capsReceived: count };
      }
    }

    const lines = [
      `${squad.name} — Vouch Wrapped`,
      `Co-Op Target: ${totalPts.toLocaleString()} / ${squad.weeklyCoopTargetPts.toLocaleString()} pts (${pctHit}%${coopHit ? ' · +10% unlocked' : ''})`,
      `Squad: ${entries.length} members · ${totalSessions} receipts · ${(totalMinutes / 60).toFixed(1)}h focused`,
      mostImproved
        ? `Most Improved: ${mostImproved.member.displayName} (${mostImproved.improvementPct >= 0 ? '+' : ''}${mostImproved.improvementPct}%)`
        : null,
      streakKing
        ? `Streak King: ${streakKing.member.displayName} (${streakKing.member.streakDays}d streak)`
        : null,
      capSurvivor
        ? `Cap Survivor: ${capSurvivor.entry.member.displayName} (${capSurvivor.capsReceived} playful Cap? check${capSurvivor.capsReceived === 1 ? '' : 's'})`
        : `Clean Sweep: 0 Cap? checks · ${totalVouches} total vouches`,
    ].filter((line): line is string => Boolean(line));

    return {
      totalPts,
      totalHours: (totalMinutes / 60).toFixed(1),
      totalSessions,
      pctHit,
      coopHit,
      remainingPts: Math.max(0, squad.weeklyCoopTargetPts - totalPts),
      mostImproved,
      streakKing,
      capSurvivor,
      totalCaps,
      totalVouches,
      summaryText: lines.join('\n'),
    };
  }, [entries, receipts, squad.name, squad.weeklyCoopTargetPts]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      } else if (event.key === 'ArrowRight') {
        setSlideIndex((idx) => Math.min(SLIDE_COUNT - 1, idx + 1));
      } else if (event.key === 'ArrowLeft') {
        setSlideIndex((idx) => Math.max(0, idx - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const goPrev = () => setSlideIndex((idx) => Math.max(0, idx - 1));
  const goNext = () => {
    if (slideIndex < SLIDE_COUNT - 1) {
      setSlideIndex((idx) => idx + 1);
    } else {
      onClose();
    }
  };

  const handleCopySummary = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(stats.summaryText);
      }
    } catch {
      // Clipboard may be unavailable in restricted contexts; still notify parent
    }
    setCopied(true);
    onCopySummary?.(stats.summaryText);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const slideLabels = ['Co-Op', 'Comeback', 'Streak', 'Recap'];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Vouch Wrapped weekly squad recap"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/88 p-0 backdrop-blur-sm sm:p-6"
    >
      {/* Desktop prev button */}
      {slideIndex > 0 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            goPrev();
          }}
          aria-label="Previous slide"
          className="hidden h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 sm:mr-4 sm:flex"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
      )}

      {/* Story card */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-fade-up relative flex h-full w-full flex-col justify-between overflow-hidden text-white sm:h-[680px] sm:max-w-[400px] sm:rounded-3xl sm:border sm:border-white/15 sm:shadow-2xl"
        style={{ background: SLIDE_BACKGROUNDS[slideIndex] }}
      >
        {/* Subtle depth overlay */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/55" />
        <div className="pointer-events-none absolute -right-16 -top-16 h-52 w-52 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 -left-12 h-60 w-60 rounded-full bg-black/25 blur-3xl" />

        {/* Progress bars & header */}
        <div className="relative z-20 px-4 pt-4">
          <div className="mb-3 flex gap-1.5">
            {slideLabels.map((label, idx) => (
              <button
                key={label}
                type="button"
                onClick={() => setSlideIndex(idx)}
                aria-label={`Go to slide ${idx + 1}: ${label}`}
                className="group flex flex-1 flex-col gap-1 py-0.5 text-left"
              >
                <div className="h-[3px] w-full overflow-hidden rounded-full bg-white/30">
                  <div
                    className={`h-full rounded-full bg-white transition-all duration-300 ${
                      idx <= slideIndex ? 'w-full' : 'w-0'
                    }`}
                  />
                </div>
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <VouchLogoMark size={28} />
              <div>
                <p className="font-display text-sm font-extrabold leading-tight tracking-tight text-white">
                  Vouch Wrapped
                </p>
                <p className="text-[11px] font-medium text-white/80">
                  {squad.name} · {slideIndex + 1}/{SLIDE_COUNT}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close wrapped recap"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-black/30 text-white transition hover:bg-black/50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Slide body + tap navigation zones */}
        <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 text-center">
          {/* Left / Right tap zones */}
          <button
            type="button"
            onClick={goPrev}
            disabled={slideIndex === 0}
            aria-label="Tap left for previous slide"
            className="absolute inset-y-0 left-0 z-10 w-1/3 cursor-pointer disabled:cursor-default"
          />
          <button
            type="button"
            onClick={goNext}
            aria-label={slideIndex < SLIDE_COUNT - 1 ? 'Tap right for next slide' : 'Finish recap'}
            className="absolute inset-y-0 right-0 z-10 w-1/3 cursor-pointer"
          />

          {/* Slide 1: Squad Co-Op Result */}
          {slideIndex === 0 && (
            <div key="slide-0" className="animate-fade-up pointer-events-none relative z-20 w-full">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider backdrop-blur-md">
                <Trophy className="h-3.5 w-3.5" /> Squad Co-Op Result
              </span>

              <div className="mt-6 rounded-3xl border border-white/20 bg-black/25 p-6 shadow-xl backdrop-blur-md">
                <p className="text-xs font-semibold uppercase tracking-widest text-white/75">
                  Weekly Points Earned
                </p>
                <p className="font-display mt-2 text-5xl font-extrabold leading-none tracking-tight tabular-nums">
                  {stats.totalPts.toLocaleString()}
                </p>
                <p className="mt-1.5 text-sm font-medium text-white/80">
                  of {squad.weeklyCoopTargetPts.toLocaleString()} pt target
                </p>

                <div className="mt-5 h-3 w-full overflow-hidden rounded-full bg-white/20">
                  <div
                    className="bar-shimmer h-full rounded-full bg-white transition-all duration-500"
                    style={{ width: `${Math.min(100, stats.pctHit)}%` }}
                  />
                </div>

                <div className="mt-3 flex items-center justify-between text-xs font-bold">
                  <span className="rounded-full bg-white/20 px-2.5 py-0.5 tabular-nums">
                    {stats.pctHit}% hit
                  </span>
                  <span className="text-white/90">
                    {stats.coopHit
                      ? '+10% Co-Op Bonus!'
                      : `${stats.remainingPts.toLocaleString()} pts to go`}
                  </span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2.5">
                <div className="rounded-2xl border border-white/15 bg-white/12 px-2 py-3 backdrop-blur-sm">
                  <p className="font-display text-xl font-extrabold tabular-nums">
                    {entries.length}
                  </p>
                  <p className="text-[11px] font-medium text-white/80">Members</p>
                </div>
                <div className="rounded-2xl border border-white/15 bg-white/12 px-2 py-3 backdrop-blur-sm">
                  <p className="font-display text-xl font-extrabold tabular-nums">
                    {stats.totalSessions}
                  </p>
                  <p className="text-[11px] font-medium text-white/80">Receipts</p>
                </div>
                <div className="rounded-2xl border border-white/15 bg-white/12 px-2 py-3 backdrop-blur-sm">
                  <p className="font-display text-xl font-extrabold tabular-nums">
                    {stats.totalHours}h
                  </p>
                  <p className="text-[11px] font-medium text-white/80">Focused</p>
                </div>
              </div>
            </div>
          )}

          {/* Slide 2: Most Improved Comeback */}
          {slideIndex === 1 && (
            <div key="slide-1" className="animate-fade-up pointer-events-none relative z-20 w-full">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider backdrop-blur-md">
                <TrendingUp className="h-3.5 w-3.5" /> Most Improved Comeback
              </span>

              {stats.mostImproved ? (
                <div className="mt-6 flex flex-col items-center rounded-3xl border border-white/20 bg-black/25 p-6 shadow-xl backdrop-blur-md">
                  <Avatar member={stats.mostImproved.member} size="xl" ring="verified" />
                  <h3 className="font-display mt-4 text-2xl font-extrabold tracking-tight">
                    {stats.mostImproved.member.displayName}
                  </h3>
                  <p className="text-xs font-medium text-white/75">
                    @{stats.mostImproved.member.username} · {stats.mostImproved.member.major}
                  </p>

                  <p className="font-display mt-5 text-5xl font-extrabold leading-none tracking-tight text-emerald-300 tabular-nums">
                    {stats.mostImproved.improvementPct >= 0 ? '+' : ''}
                    {stats.mostImproved.improvementPct}%
                  </p>
                  <p className="mt-2 text-xs font-semibold text-white/85">
                    {stats.mostImproved.baselineFloorMinutes}m/day floor →{' '}
                    {stats.mostImproved.currentWeekAvgMinutes}m/day this week
                  </p>

                  <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-emerald-400 px-3.5 py-1 text-xs font-extrabold text-emerald-950">
                    <Sparkles className="h-3.5 w-3.5" />+
                    {stats.mostImproved.improvementBonusPts} Comeback pts
                  </div>
                </div>
              ) : (
                <div className="mt-6 rounded-3xl border border-white/20 bg-black/25 p-6 backdrop-blur-md">
                  <p className="text-sm font-medium text-white/85">
                    No squad entries yet this week. Log a focus block to start the comeback race!
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Slide 3: Most Consistent / Streak King */}
          {slideIndex === 2 && (
            <div key="slide-2" className="animate-fade-up pointer-events-none relative z-20 w-full">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider backdrop-blur-md">
                <Flame className="h-3.5 w-3.5" /> Most Consistent · Streak King
              </span>

              {stats.streakKing ? (
                <div className="mt-6 flex flex-col items-center rounded-3xl border border-white/20 bg-black/25 p-6 shadow-xl backdrop-blur-md">
                  <Avatar member={stats.streakKing.member} size="xl" ring="ig" />
                  <h3 className="font-display mt-4 text-2xl font-extrabold tracking-tight">
                    {stats.streakKing.member.displayName}
                  </h3>
                  <p className="text-xs font-medium text-white/75">
                    @{stats.streakKing.member.username}
                  </p>

                  <div className="mt-5 flex items-baseline gap-1.5">
                    <span className="font-display text-6xl font-extrabold leading-none tracking-tight text-amber-200 tabular-nums">
                      {stats.streakKing.member.streakDays}
                    </span>
                    <span className="font-display text-xl font-bold text-white/85">days</span>
                  </div>
                  <p className="mt-2 text-xs font-semibold text-white/85">
                    {stats.streakKing.member.daysActiveThisWeek}/7 active days ·{' '}
                    {stats.streakKing.member.sessionsCount} sessions
                  </p>

                  {stats.streakKing.consistencyQualified && (
                    <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-amber-300 px-3.5 py-1 text-xs font-extrabold text-amber-950">
                      <Flame className="h-3.5 w-3.5" /> +40 Consistency Bonus
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-6 rounded-3xl border border-white/20 bg-black/25 p-6 backdrop-blur-md">
                  <p className="text-sm font-medium text-white/85">
                    Build a 4-day streak this week to unlock the +40 Consistency Bonus.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Slide 4: Playful Cap Survivor + Copy Summary */}
          {slideIndex === 3 && (
            <div key="slide-3" className="animate-fade-up pointer-events-none relative z-20 w-full">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider backdrop-blur-md">
                <ShieldCheck className="h-3.5 w-3.5" /> Playful Cap Survivor
              </span>

              <div className="mt-6 flex flex-col items-center rounded-3xl border border-white/20 bg-black/25 p-6 shadow-xl backdrop-blur-md">
                {stats.capSurvivor ? (
                  <>
                    <Avatar member={stats.capSurvivor.entry.member} size="xl" ring="live" />
                    <h3 className="font-display mt-4 text-2xl font-extrabold tracking-tight">
                      {stats.capSurvivor.entry.member.displayName}
                    </h3>
                    <p className="text-xs font-medium text-white/75">
                      @{stats.capSurvivor.entry.member.username}
                    </p>

                    <div className="mt-4 rounded-2xl bg-white/15 px-4 py-2.5">
                      <p className="font-display text-3xl font-extrabold leading-none tabular-nums">
                        {stats.capSurvivor.capsReceived}
                      </p>
                      <p className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-white/80">
                        Playful Cap? Check{stats.capSurvivor.capsReceived === 1 ? '' : 's'}
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex h-20 w-20 items-center justify-center rounded-full border border-white/25 bg-white/15 text-4xl shadow-lg">
                      🛡️
                    </div>
                    <h3 className="font-display mt-4 text-2xl font-extrabold tracking-tight">
                      Clean Sweep!
                    </h3>
                    <p className="mt-1.5 text-sm text-white/80">
                      Zero playful Cap? checks across {receipts.length} squad receipt
                      {receipts.length === 1 ? '' : 's'}.
                    </p>
                  </>
                )}

                <div className="mt-4 flex flex-wrap justify-center gap-2 text-xs font-bold">
                  <span className="rounded-full bg-white/15 px-3 py-1 tabular-nums">
                    {stats.totalVouches} total vouches
                  </span>
                  <span className="rounded-full bg-white/15 px-3 py-1 tabular-nums">
                    {stats.totalCaps} total Cap?
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCopySummary}
                className="pointer-events-auto mt-5 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3.5 text-sm font-extrabold text-neutral-900 shadow-lg transition hover:scale-[1.01] hover:bg-white/95 active:scale-[0.98]"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-600" /> Summary copied!
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" /> Copy Shareable Summary
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Bottom slide hint / nav */}
        <div className="relative z-20 flex items-center justify-between px-5 pb-5 pt-2 text-[11px] font-semibold text-white/75">
          <button
            type="button"
            onClick={goPrev}
            disabled={slideIndex === 0}
            className="rounded-full bg-white/12 px-3 py-1.5 transition hover:bg-white/22 disabled:opacity-30"
          >
            Back
          </button>
          <span>Tap sides · Esc to close</span>
          <button
            type="button"
            onClick={goNext}
            className="rounded-full bg-white/18 px-3 py-1.5 text-white transition hover:bg-white/30"
          >
            {slideIndex < SLIDE_COUNT - 1 ? 'Next' : 'Done'}
          </button>
        </div>
      </div>

      {/* Desktop next button */}
      {slideIndex < SLIDE_COUNT - 1 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            goNext();
          }}
          aria-label="Next slide"
          className="hidden h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 sm:ml-4 sm:flex"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}
