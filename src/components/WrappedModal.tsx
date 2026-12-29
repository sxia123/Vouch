import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Copy, X } from 'lucide-react';
import type { LeaderboardEntry, Receipt, SquadConfig } from '../types';
import { CONSISTENCY_BONUS_PTS, CONSISTENCY_MIN_DAYS } from '../lib/scoring';
import { Avatar } from './Avatar';
import { VouchEmoji } from './VouchEmoji';
import { VouchLogoMark } from './VouchLogo';

export interface WrappedModalProps {
  squad: SquadConfig;
  entries: LeaderboardEntry[];
  receipts: Receipt[];
  onClose: () => void;
  onCopySummary?: (text: string, copied: boolean) => void;
}

const SLIDE_COUNT = 4;

const SLIDE_BACKGROUNDS = [
  'linear-gradient(155deg, #2e3485 0%, #6d28d9 38%, #be185d 74%, #c2410c 100%)',
  'linear-gradient(155deg, #09090b 0%, #155e75 52%, #065f46 100%)',
  'linear-gradient(155deg, #18181b 0%, #9a3412 52%, #9d174d 100%)',
  'linear-gradient(155deg, #09090b 0%, #3f3f46 42%, #4c1d95 100%)',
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
  const [copyFailed, setCopyFailed] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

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
      if (
        count > 0 &&
        (!capSurvivor ||
          count > capSurvivor.capsReceived ||
          (count === capSurvivor.capsReceived &&
            (entry.totalPts > capSurvivor.entry.totalPts ||
              (entry.totalPts === capSurvivor.entry.totalPts &&
                entry.member.displayName.localeCompare(capSurvivor.entry.member.displayName) < 0))))
      ) {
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
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    if (!navigator.clipboard?.writeText) {
      setCopied(false);
      setCopyFailed(true);
      onCopySummary?.(stats.summaryText, false);
      copyTimerRef.current = window.setTimeout(() => {
        setCopyFailed(false);
        copyTimerRef.current = null;
      }, 2500);
      return;
    }
    try {
      await navigator.clipboard.writeText(stats.summaryText);
      setCopyFailed(false);
      setCopied(true);
      onCopySummary?.(stats.summaryText, true);
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 2000);
    } catch {
      setCopied(false);
      setCopyFailed(true);
      onCopySummary?.(stats.summaryText, false);
      copyTimerRef.current = window.setTimeout(() => {
        setCopyFailed(false);
        copyTimerRef.current = null;
      }, 2500);
    }
  };

  const slideLabels = ['Co-Op', 'Comeback', 'Streak', 'Recap'];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Vouch Wrapped weekly squad recap"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#09090b]/92 p-0 backdrop-blur-sm sm:p-6"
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
          className="btn-ghost hidden h-10 w-10 rounded-full border border-white/10 bg-white/10 p-0 text-white hover:bg-white/20 hover:text-white focus-visible:ring-white/60 sm:mr-4 sm:flex"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
      )}

      {/* Story card */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-fade-up relative flex h-full w-full flex-col justify-between overflow-hidden text-white sm:h-[680px] sm:max-w-[400px] sm:rounded-3xl sm:border sm:border-white/10 sm:shadow-lg"
        style={{ background: SLIDE_BACKGROUNDS[slideIndex] }}
      >
        {/* Subtle tonal depth overlay */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/60" />

        {/* Progress bars & header */}
        <div className="relative z-20 px-6 pt-4">
          <div className="mb-4 flex gap-2">
            {slideLabels.map((label, idx) => (
              <button
                key={label}
                type="button"
                onClick={() => setSlideIndex(idx)}
                aria-label={`Go to slide ${idx + 1}: ${label}`}
                className="flex flex-1 rounded-full py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                <div className="h-[2.5px] w-full overflow-hidden rounded-full bg-white/25">
                  <div
                    className={`h-full rounded-full bg-white transition-all duration-200 ease-out ${
                      idx <= slideIndex ? 'w-full' : 'w-0'
                    }`}
                  />
                </div>
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <VouchLogoMark size={28} />
              <div>
                <p className="font-display text-sm font-extrabold leading-tight tracking-[-0.03em] text-white">
                  Vouch Wrapped
                </p>
                <p className="font-mono text-[11px] font-medium text-white/75 tabular-nums">
                  {squad.name} · {slideIndex + 1}/{SLIDE_COUNT}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close wrapped recap"
              className="btn-ghost h-8 w-8 rounded-full border border-white/10 bg-black/30 p-0 text-white hover:bg-black/50 hover:text-white focus-visible:ring-white/60"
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
            <div
              key="slide-0"
              className="animate-fade-up pointer-events-none relative z-20 w-full space-y-4"
            >
              <span className="font-mono inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/25 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-white/90 backdrop-blur-sm">
                <VouchEmoji name="trophy" size={14} active /> Squad Co-Op Result
              </span>

              <div className="rounded-2xl border border-white/12 bg-black/30 p-6 backdrop-blur-md">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-white/70">
                  Weekly Points Earned
                </p>
                <p className="font-mono mt-2 text-5xl font-bold leading-none tracking-[-0.04em] tabular-nums">
                  {stats.totalPts.toLocaleString()}
                </p>
                <p className="font-mono mt-2 text-xs font-medium text-white/75 tabular-nums">
                  OF {squad.weeklyCoopTargetPts.toLocaleString()} PT TARGET
                </p>

                <div className="mt-6 h-2 w-full overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-white transition-all duration-200 ease-out"
                    style={{ width: `${Math.min(100, stats.pctHit)}%` }}
                  />
                </div>

                <div className="mt-3 flex items-center justify-between text-xs font-semibold">
                  <span className="font-mono rounded-full bg-white/15 px-2.5 py-0.5 tabular-nums">
                    {stats.pctHit}% hit
                  </span>
                  <span className="font-mono text-white/85 tabular-nums">
                    {stats.coopHit
                      ? '+10% Co-Op Bonus'
                      : `${stats.remainingPts.toLocaleString()} pts left`}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-2xl border border-white/12 bg-black/25 p-4 backdrop-blur-sm">
                  <p className="font-mono text-xl font-bold tracking-[-0.025em] tabular-nums">
                    {entries.length}
                  </p>
                  <p className="font-mono mt-0.5 text-[10px] font-medium uppercase tracking-[0.05em] text-white/70">
                    Members
                  </p>
                </div>
                <div className="rounded-2xl border border-white/12 bg-black/25 p-4 backdrop-blur-sm">
                  <p className="font-mono text-xl font-bold tracking-[-0.025em] tabular-nums">
                    {stats.totalSessions}
                  </p>
                  <p className="font-mono mt-0.5 text-[10px] font-medium uppercase tracking-[0.05em] text-white/70">
                    Receipts
                  </p>
                </div>
                <div className="rounded-2xl border border-white/12 bg-black/25 p-4 backdrop-blur-sm">
                  <p className="font-mono text-xl font-bold tracking-[-0.025em] tabular-nums">
                    {stats.totalHours}h
                  </p>
                  <p className="font-mono mt-0.5 text-[10px] font-medium uppercase tracking-[0.05em] text-white/70">
                    Focused
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Slide 2: Most Improved Comeback */}
          {slideIndex === 1 && (
            <div
              key="slide-1"
              className="animate-fade-up pointer-events-none relative z-20 w-full space-y-4"
            >
              <span className="font-mono inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/25 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-white/90 backdrop-blur-sm">
                <VouchEmoji name="spark" size={14} active /> Most Improved Comeback
              </span>

              {stats.mostImproved ? (
                <div className="flex flex-col items-center rounded-2xl border border-white/12 bg-black/30 p-6 backdrop-blur-md">
                  <Avatar member={stats.mostImproved.member} size="xl" ring="verified" />
                  <h3 className="font-display mt-4 text-2xl font-extrabold tracking-[-0.03em]">
                    {stats.mostImproved.member.displayName}
                  </h3>
                  <p className="text-xs font-medium text-white/70">
                    @{stats.mostImproved.member.username} · {stats.mostImproved.member.major}
                  </p>

                  <p className="font-mono mt-6 text-5xl font-bold leading-none tracking-[-0.04em] text-emerald-300 tabular-nums">
                    {stats.mostImproved.improvementPct >= 0 ? '+' : ''}
                    {stats.mostImproved.improvementPct}%
                  </p>
                  <p className="font-mono mt-2 text-[11px] font-medium text-white/80 tabular-nums">
                    {stats.mostImproved.baselineFloorMinutes}m/d →{' '}
                    {Math.round(stats.mostImproved.currentWeekAvgMinutes)}m/d this week
                  </p>

                  <div className="font-mono mt-4 inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-400/15 px-3 py-1 text-xs font-semibold text-emerald-200 tabular-nums">
                    <VouchEmoji name="spark" size={13} active />+
                    {stats.mostImproved.improvementBonusPts} Comeback pts
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-white/12 bg-black/30 p-6 backdrop-blur-md">
                  <p className="text-sm font-medium leading-[1.55] text-white/80">
                    No squad entries yet this week. Log a focus block to start the comeback race.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Slide 3: Most Consistent / Streak King */}
          {slideIndex === 2 && (
            <div
              key="slide-2"
              className="animate-fade-up pointer-events-none relative z-20 w-full space-y-4"
            >
              <span className="font-mono inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/25 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-white/90 backdrop-blur-sm">
                <VouchEmoji name="fire" size={14} active /> Most Consistent · Streak King
              </span>

              {stats.streakKing ? (
                <div className="flex flex-col items-center rounded-2xl border border-white/12 bg-black/30 p-6 backdrop-blur-md">
                  <Avatar member={stats.streakKing.member} size="xl" ring="ig" />
                  <h3 className="font-display mt-4 text-2xl font-extrabold tracking-[-0.03em]">
                    {stats.streakKing.member.displayName}
                  </h3>
                  <p className="text-xs font-medium text-white/70">
                    @{stats.streakKing.member.username}
                  </p>

                  <div className="mt-6 flex items-baseline gap-2">
                    <span className="font-mono text-6xl font-bold leading-none tracking-[-0.04em] text-white tabular-nums">
                      {stats.streakKing.member.streakDays}
                    </span>
                    <span className="font-mono text-sm font-semibold uppercase tracking-[0.06em] text-white/75">
                      days
                    </span>
                  </div>
                  <p className="font-mono mt-2 text-[11px] font-medium text-white/80 tabular-nums">
                    {stats.streakKing.member.daysActiveThisWeek}/7 active days ·{' '}
                    {stats.streakKing.member.sessionsCount} sessions
                  </p>

                  {stats.streakKing.consistencyQualified && (
                    <div className="font-mono mt-4 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/12 px-3 py-1 text-xs font-semibold text-white tabular-nums">
                      <VouchEmoji name="fire" size={13} active /> +{CONSISTENCY_BONUS_PTS} Consistency Bonus
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-2xl border border-white/12 bg-black/30 p-6 backdrop-blur-md">
                  <p className="text-sm font-medium leading-[1.55] text-white/80">
                    Build a {CONSISTENCY_MIN_DAYS}-day streak this week to unlock the +{CONSISTENCY_BONUS_PTS} Consistency Bonus.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Slide 4: Playful Cap Survivor + Copy Summary */}
          {slideIndex === 3 && (
            <div
              key="slide-3"
              className="animate-fade-up pointer-events-none relative z-20 w-full space-y-4"
            >
              <span className="font-mono inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/25 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-white/90 backdrop-blur-sm">
                <VouchEmoji name="cap" size={14} active /> Playful Cap Survivor
              </span>

              <div className="flex flex-col items-center rounded-2xl border border-white/12 bg-black/30 p-6 backdrop-blur-md">
                {stats.capSurvivor ? (
                  <>
                    <Avatar member={stats.capSurvivor.entry.member} size="xl" ring="live" />
                    <h3 className="font-display mt-4 text-2xl font-extrabold tracking-[-0.03em]">
                      {stats.capSurvivor.entry.member.displayName}
                    </h3>
                    <p className="text-xs font-medium text-white/70">
                      @{stats.capSurvivor.entry.member.username}
                    </p>

                    <div className="mt-4 rounded-xl border border-white/10 bg-white/10 px-4 py-2.5">
                      <p className="font-mono text-3xl font-bold leading-none tracking-[-0.03em] tabular-nums">
                        {stats.capSurvivor.capsReceived}
                      </p>
                      <p className="font-mono mt-1 text-[10px] font-medium uppercase tracking-[0.06em] text-white/75">
                        Playful Cap? Check{stats.capSurvivor.capsReceived === 1 ? '' : 's'}
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex h-20 w-20 items-center justify-center rounded-full border border-white/15 bg-white/10">
                      <VouchEmoji name="vouch" size={38} active />
                    </div>
                    <h3 className="font-display mt-4 text-2xl font-extrabold tracking-[-0.03em]">
                      {stats.totalCaps === 0 ? 'Clean Sweep' : 'All Clear'}
                    </h3>
                    <p className="mt-2 text-sm leading-[1.55] text-white/75">
                      {stats.totalCaps === 0 ? (
                        <>
                          Zero playful Cap? checks across{' '}
                          <span className="font-mono tabular-nums">{receipts.length}</span> squad
                          receipt{receipts.length === 1 ? '' : 's'}.
                        </>
                      ) : (
                        <>
                          No active squad members received Cap? checks across{' '}
                          <span className="font-mono tabular-nums">{receipts.length}</span> receipt
                          {receipts.length === 1 ? '' : 's'}.
                        </>
                      )}
                    </p>
                  </>
                )}

                <div className="mt-4 flex flex-wrap justify-center gap-2 text-xs font-medium text-white/85">
                  <span className="font-mono inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/10 px-3 py-1 tabular-nums">
                    <VouchEmoji name="vouch" size={12} active /> {stats.totalVouches} vouches
                  </span>
                  <span className="font-mono inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/10 px-3 py-1 tabular-nums">
                    <VouchEmoji name="cap" size={12} active /> {stats.totalCaps} Cap?
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCopySummary}
                className="btn-primary pointer-events-auto w-full bg-white text-[#09090b] [background-image:none] hover:bg-zinc-100 hover:brightness-100 focus-visible:shadow-[0_0_0_2px_rgba(255,255,255,0.7)]"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-600" /> Summary copied
                  </>
                ) : copyFailed ? (
                  <>
                    <Copy className="h-4 w-4 text-rose-600" /> Copy failed — retry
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
        <div className="relative z-20 flex items-center justify-between px-6 pb-6 pt-2 text-xs font-medium text-white/75">
          <button
            type="button"
            onClick={goPrev}
            disabled={slideIndex === 0}
            className="btn-stamp border-white/12 bg-white/10 px-3 py-1.5 text-white hover:border-white/25 hover:bg-white/20 hover:text-white focus-visible:shadow-[0_0_0_2px_rgba(255,255,255,0.6)]"
          >
            Back
          </button>
          <span className="font-mono text-[10px] uppercase tracking-[0.04em] text-white/60">
            Tap sides · Esc
          </span>
          <button
            type="button"
            onClick={goNext}
            className="btn-stamp border-white/15 bg-white/18 px-3 py-1.5 text-white hover:border-white/30 hover:bg-white/25 hover:text-white focus-visible:shadow-[0_0_0_2px_rgba(255,255,255,0.6)]"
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
          className="btn-ghost hidden h-10 w-10 rounded-full border border-white/10 bg-white/10 p-0 text-white hover:bg-white/20 hover:text-white focus-visible:ring-white/60 sm:ml-4 sm:flex"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}
