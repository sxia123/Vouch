import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, Send, X } from 'lucide-react';
import type { Member, Receipt } from '../types';
import { Avatar } from './Avatar';
import { VouchEmoji, type VouchEmojiName } from './VouchEmoji';

interface StoryViewerProps {
  members: Member[];
  receipts: Receipt[];
  initialMemberId: string;
  onClose: () => void;
  onSendReaction: (memberId: string, emoji: string, receiptId?: string) => void;
  onSendReply: (receiptId: string, text: string) => void;
  onJoinBlock?: (member: Member) => void;
}

const QUICK_REACTIONS: { name: VouchEmojiName; emoji: string; label: string }[] = [
  { name: 'fire', emoji: '🔥', label: 'Fire reaction' },
  { name: 'hundred', emoji: '💯', label: '100 reaction' },
  { name: 'clap', emoji: '👏', label: 'Clap reaction' },
  { name: 'cap', emoji: '🧢', label: 'Call Cap?' },
];
const STORY_DURATION_MS = 6000;

export function StoryViewer({
  members,
  receipts,
  initialMemberId,
  onClose,
  onSendReaction,
  onSendReply,
  onJoinBlock,
}: StoryViewerProps) {
  const storyQueue = members.filter((m) => !m.isCurrentUser);
  const startIdx = Math.max(
    0,
    storyQueue.findIndex((m) => m.id === initialMemberId)
  );
  const [currentIndex, setCurrentIndex] = useState(startIdx);
  const [manualPaused, setManualPaused] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const paused = manualPaused || inputFocused;
  const [replyText, setReplyText] = useState('');
  const [floatingReaction, setFloatingReaction] = useState<{ name: VouchEmojiName; key: number } | null>(null);
  const [progressPct, setProgressPct] = useState(0);
  const [activeTransitionMs, setActiveTransitionMs] = useState(0);

  const remainingMsRef = useRef(STORY_DURATION_MS);
  const startedAtRef = useRef<number | null>(null);
  const reactionSeqRef = useRef(0);
  const reactionTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (reactionTimerRef.current !== null) {
        window.clearTimeout(reactionTimerRef.current);
      }
    };
  }, []);

  const safeIndex = storyQueue.length === 0 ? -1 : Math.min(currentIndex, storyQueue.length - 1);
  const activeMember = safeIndex >= 0 ? storyQueue[safeIndex] : undefined;
  const latestReceipt = activeMember
    ? receipts.find((r) => r.authorId === activeMember.id)
    : undefined;

  // Auto-close cleanly if the story queue becomes empty
  useEffect(() => {
    if (storyQueue.length === 0) {
      onClose();
    } else if (currentIndex >= storyQueue.length) {
      setCurrentIndex(storyQueue.length - 1);
    }
  }, [storyQueue.length, currentIndex, onClose]);

  // Reset progress & draft reply when switching stories
  useEffect(() => {
    remainingMsRef.current = STORY_DURATION_MS;
    startedAtRef.current = null;
    setActiveTransitionMs(0);
    setProgressPct(0);
    setReplyText('');
    setInputFocused(false);
  }, [safeIndex]);

  // Track exact elapsed time across pause/resume so progress bar never jumps or resets
  useEffect(() => {
    if (!activeMember) return;
    if (paused) {
      if (startedAtRef.current !== null) {
        const elapsed = Date.now() - startedAtRef.current;
        const nextRemaining = Math.max(0, remainingMsRef.current - elapsed);
        remainingMsRef.current = nextRemaining;
        startedAtRef.current = null;
        setActiveTransitionMs(0);
        setProgressPct(
          Math.min(100, Math.round(((STORY_DURATION_MS - nextRemaining) / STORY_DURATION_MS) * 1000) / 10)
        );
      }
      return;
    }

    const remaining = Math.max(50, remainingMsRef.current);
    const startPct = Math.min(
      100,
      Math.max(0, Math.round(((STORY_DURATION_MS - remaining) / STORY_DURATION_MS) * 1000) / 10)
    );
    setActiveTransitionMs(0);
    setProgressPct(startPct);

    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setActiveTransitionMs(remaining);
        setProgressPct(100);
      });
    });

    startedAtRef.current = Date.now();
    const timer = window.setTimeout(() => {
      remainingMsRef.current = 0;
      startedAtRef.current = null;
      if (safeIndex < storyQueue.length - 1) {
        setCurrentIndex((i) => Math.min(i + 1, storyQueue.length - 1));
      } else {
        onClose();
      }
    }, remaining);

    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
      window.clearTimeout(timer);
      if (startedAtRef.current !== null) {
        const elapsed = Date.now() - startedAtRef.current;
        remainingMsRef.current = Math.max(0, remainingMsRef.current - elapsed);
        startedAtRef.current = null;
      }
    };
  }, [activeMember, safeIndex, paused, storyQueue.length, onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      const target = e.target as HTMLElement | null;
      const isTyping =
        target !== null &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isTyping) return;
      if (e.key === 'ArrowRight' && safeIndex < storyQueue.length - 1) {
        setCurrentIndex((i) => Math.min(i + 1, storyQueue.length - 1));
      }
      if (e.key === 'ArrowLeft' && safeIndex > 0) {
        setCurrentIndex((i) => Math.max(i - 1, 0));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [safeIndex, storyQueue.length, onClose]);

  if (!activeMember) return null;

  const goPrev = () => {
    if (safeIndex > 0) setCurrentIndex((i) => Math.max(i - 1, 0));
  };
  const goNext = () => {
    if (safeIndex < storyQueue.length - 1) {
      setCurrentIndex((i) => Math.min(i + 1, storyQueue.length - 1));
    } else {
      onClose();
    }
  };

  const handleReplySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = replyText.trim().slice(0, 500);
    if (!cleaned || !latestReceipt) return;
    onSendReply(latestReceipt.id, cleaned);
    setReplyText('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Squad stories"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#09090b]/95 p-0 backdrop-blur-md sm:p-6"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close story"
        className="absolute right-4 top-4 z-20 rounded-full border border-white/10 bg-white/10 p-2 text-white transition-colors duration-150 ease-out hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50"
      >
        <X className="h-5 w-5" />
      </button>

      {/* Desktop prev/next arrows */}
      {currentIndex > 0 && (
        <button
          type="button"
          onClick={goPrev}
          aria-label="Previous story"
          className="hidden h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/10 text-white transition-colors duration-150 ease-out hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 sm:mr-4 sm:flex"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
      )}

      {/* Story card */}
      <div
        className="relative flex h-full w-full flex-col justify-between overflow-hidden bg-[#111113] sm:h-[680px] sm:max-w-[390px] sm:rounded-2xl sm:border sm:border-white/10 sm:shadow-2xl"
        style={{ background: activeMember.avatarGradient }}
      >
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#09090b]/60 via-[#09090b]/25 to-[#09090b]/85" />

        {/* Progress bars + Header */}
        <div className="relative z-10 px-4 pt-4">
          <div className="mb-4 flex gap-1.5">
            {storyQueue.map((item, idx) => (
              <div key={item.id} className="h-[2px] flex-1 overflow-hidden rounded-full bg-white/25">
                {idx < safeIndex && <div className="h-full w-full bg-white" />}
                {idx === safeIndex && (
                  <div
                    className="h-full bg-white"
                    style={{
                      width: `${progressPct}%`,
                      transition:
                        activeTransitionMs > 0 ? `width ${activeTransitionMs}ms linear` : 'none',
                    }}
                  />
                )}
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Avatar member={activeMember} size="sm" ring={activeMember.isLive ? 'live' : 'none'} />
              <div>
                <div className="flex items-center gap-1.5 text-sm font-semibold tracking-[-0.015em] text-white">
                  <span>{activeMember.username}</span>
                  {activeMember.isLive && (
                    <span className="rounded bg-rose-500 px-1.5 py-[1px] font-mono text-[9px] font-bold uppercase tracking-wider">
                      Live
                    </span>
                  )}
                </div>
                <p className="font-mono text-[11px] tabular-nums text-white/75">
                  {activeMember.isLive
                    ? `${activeMember.liveSubject ?? 'Focusing'}${
                        typeof activeMember.liveMinutes === 'number'
                          ? ` · ${activeMember.liveMinutes}m`
                          : ''
                      }`
                    : latestReceipt?.createdAtLabel ?? activeMember.major}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setManualPaused((p) => !p)}
              aria-label={paused ? 'Play story' : 'Pause story'}
              className="rounded-full border border-white/10 bg-[#09090b]/35 p-2 text-white transition-colors duration-150 ease-out hover:bg-[#09090b]/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50"
            >
              {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Center content sticker */}
        <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 text-center">
          {/* Invisible tap zones */}
          <button
            type="button"
            onClick={goPrev}
            aria-label="Tap previous"
            className="absolute inset-y-0 left-0 w-1/3 focus-visible:outline-none"
          />
          <button
            type="button"
            onClick={goNext}
            aria-label="Tap next"
            className="absolute inset-y-0 right-0 w-1/3 focus-visible:outline-none"
          />

          <div className="pointer-events-auto relative z-20 w-full max-w-[304px] rounded-2xl border border-white/15 bg-[#111113]/65 p-6 text-white backdrop-blur-md">
            {activeMember.isLive ? (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-white/95">
                  <VouchEmoji name="spark" size={13} active /> In Deep Work
                </span>
                <h3 className="font-display mt-4 text-2xl font-extrabold tracking-[-0.03em] leading-tight">
                  {activeMember.liveSubject ?? 'Focusing'}
                </h3>
                <p className="mt-2 font-mono text-xs leading-[1.55] tabular-nums text-white/75">
                  {typeof activeMember.liveMinutes === 'number'
                    ? `${activeMember.liveMinutes}m in block · `
                    : ''}
                  {activeMember.streakDays}d streak
                </p>
                {onJoinBlock && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onJoinBlock(activeMember);
                    }}
                    className="btn-stamp mt-6 w-full justify-center gap-2 border-white/25 bg-white py-2.5 text-xs font-bold text-[#09090b] hover:bg-zinc-100 dark:bg-white dark:text-[#09090b]"
                  >
                    <VouchEmoji name="coop" size={14} active />
                    <span className="tabular-nums">Join Block · +10% Co-Op</span>
                  </button>
                )}
              </>
            ) : latestReceipt ? (
              <>
                <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-3 py-1 font-mono text-[11px] font-medium tabular-nums text-white/90">
                  {latestReceipt.subject} · {latestReceipt.durationMinutes}m
                </span>
                <h3 className="font-display mt-4 text-xl font-extrabold tracking-[-0.03em] leading-snug">
                  {latestReceipt.visual.title}
                </h3>
                <p className="mt-2 text-sm leading-[1.55] text-white/85">
                  &ldquo;{latestReceipt.recapText}&rdquo;
                </p>
                <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/15 px-3 py-1 font-mono text-xs font-semibold tabular-nums text-emerald-300">
                  <VouchEmoji name="vouch" size={13} active />
                  +{latestReceipt.awardedPts} PTS
                </div>
              </>
            ) : (
              <>
                <h3 className="font-display text-xl font-extrabold tracking-[-0.03em]">
                  {activeMember.displayName}
                </h3>
                <p className="mt-2 text-sm leading-[1.55] text-white/80">{activeMember.bio}</p>
                <p className="mt-4 inline-flex items-center gap-1.5 font-mono text-xs font-medium tabular-nums text-white/75">
                  <VouchEmoji name="fire" size={14} active />
                  {activeMember.streakDays}-day streak
                </p>
              </>
            )}
          </div>
        </div>

        {/* Bottom reply + quick reactions */}
        <div className="relative z-10 space-y-4 p-4">
          {floatingReaction && (
            <span
              key={floatingReaction.key}
              className="animate-emoji-float pointer-events-none absolute -top-6 left-1/2 flex h-14 w-14 items-center justify-center rounded-full border border-white/20 bg-[#111113]/85 backdrop-blur-md"
            >
              <VouchEmoji name={floatingReaction.name} size={30} active />
            </span>
          )}
          <div className="flex justify-center gap-2">
            {QUICK_REACTIONS.map((item) => (
              <button
                key={item.name}
                type="button"
                aria-label={item.label}
                onClick={() => {
                  reactionSeqRef.current += 1;
                  setFloatingReaction({ name: item.name, key: reactionSeqRef.current });
                  if (reactionTimerRef.current !== null) {
                    window.clearTimeout(reactionTimerRef.current);
                  }
                  reactionTimerRef.current = window.setTimeout(() => {
                    reactionTimerRef.current = null;
                    setFloatingReaction(null);
                  }, 900);
                  onSendReaction(activeMember.id, item.emoji, latestReceipt?.id);
                }}
                className="reaction-pill h-10 w-10 border-white/15 bg-white/12 p-0 text-white backdrop-blur-sm hover:scale-105 hover:bg-white/22 dark:border-white/15 dark:bg-white/12 dark:hover:bg-white/22"
              >
                <VouchEmoji name={item.name} size={20} active />
              </button>
            ))}
          </div>

          <form onSubmit={handleReplySubmit} className="flex items-center gap-2">
            <input
              type="text"
              maxLength={500}
              disabled={!latestReceipt}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              onFocus={() => setInputFocused(true)}
              onBlur={() => setInputFocused(false)}
              placeholder={
                latestReceipt
                  ? `Reply to ${activeMember.username}...`
                  : 'No receipt yet — tap a reaction!'
              }
              className="flex-1 rounded-full border border-white/20 bg-[#09090b]/45 px-4 py-2 text-sm text-white placeholder-white/60 outline-none backdrop-blur-sm transition-colors duration-150 ease-out focus:border-white/50 focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 disabled:cursor-not-allowed disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={!replyText.trim() || !latestReceipt}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/15 text-white transition-colors duration-150 ease-out hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 disabled:opacity-40"
              aria-label="Send reply"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>

      {safeIndex < storyQueue.length - 1 && (
        <button
          type="button"
          onClick={goNext}
          aria-label="Next story"
          className="hidden h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/10 text-white transition-colors duration-150 ease-out hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 sm:ml-4 sm:flex"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}
