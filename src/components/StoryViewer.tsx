import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, Send, Users, X, Zap } from 'lucide-react';
import type { Member, Receipt } from '../types';
import { Avatar } from './Avatar';

interface StoryViewerProps {
  members: Member[];
  receipts: Receipt[];
  initialMemberId: string;
  onClose: () => void;
  onSendReaction: (memberId: string, emoji: string, receiptId?: string) => void;
  onSendReply: (receiptId: string, text: string) => void;
  onJoinBlock?: (member: Member) => void;
}

const QUICK_EMOJIS = ['🔥', '💯', '👏', '🧢'];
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
  const [paused, setPaused] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [floatingEmoji, setFloatingEmoji] = useState<{ emoji: string; key: number } | null>(null);

  const activeMember = storyQueue[currentIndex];
  const latestReceipt = receipts.find((r) => r.authorId === activeMember?.id);

  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => {
      if (currentIndex < storyQueue.length - 1) {
        setCurrentIndex((i) => i + 1);
      } else {
        onClose();
      }
    }, STORY_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [currentIndex, paused, storyQueue.length, onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && currentIndex < storyQueue.length - 1) setCurrentIndex((i) => i + 1);
      if (e.key === 'ArrowLeft' && currentIndex > 0) setCurrentIndex((i) => i - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentIndex, storyQueue.length, onClose]);

  if (!activeMember) return null;

  const goPrev = () => {
    if (currentIndex > 0) setCurrentIndex((i) => i - 1);
  };
  const goNext = () => {
    if (currentIndex < storyQueue.length - 1) {
      setCurrentIndex((i) => i + 1);
    } else {
      onClose();
    }
  };

  const handleReplySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = replyText.trim();
    if (!cleaned || !latestReceipt) return;
    onSendReply(latestReceipt.id, cleaned);
    setReplyText('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#09090b]/95 p-0 backdrop-blur-md sm:p-6">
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
                {idx < currentIndex && <div className="h-full w-full bg-white" />}
                {idx === currentIndex && (
                  <div
                    key={`${activeMember.id}-${paused ? 'p' : 'r'}`}
                    className="h-full bg-white"
                    style={
                      paused
                        ? { width: '50%' }
                        : { animation: `story-progress ${STORY_DURATION_MS}ms linear forwards` }
                    }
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
                    <span className="rounded bg-rose-500 px-1.5 py-[1px] text-[9px] font-bold uppercase tracking-wider">
                      Live
                    </span>
                  )}
                </div>
                <p className="text-[11px] tabular-nums text-white/75">
                  {activeMember.isLive
                    ? `Focusing on ${activeMember.liveSubject} · ${activeMember.liveMinutes}m`
                    : latestReceipt?.createdAtLabel ?? activeMember.major}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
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
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-white/95">
                  <Zap className="h-3 w-3 text-rose-400" /> In Deep Work
                </span>
                <h3 className="font-display mt-4 text-2xl font-bold tracking-[-0.03em] leading-tight">
                  {activeMember.liveSubject}
                </h3>
                <p className="mt-2 text-sm leading-[1.55] tabular-nums text-white/75">
                  {activeMember.liveMinutes}m into current block · {activeMember.streakDays}d streak
                </p>
                {onJoinBlock && (
                  <button
                    type="button"
                    onClick={() => onJoinBlock(activeMember)}
                    className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 text-xs font-semibold text-[#09090b] transition-all duration-150 ease-out hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 active:scale-[0.98]"
                  >
                    <Users className="h-3.5 w-3.5 text-[#09090b]" />
                    <span className="tabular-nums">Join Block (+10% Co-Op)</span>
                  </button>
                )}
              </>
            ) : latestReceipt ? (
              <>
                <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-medium tabular-nums text-white/90">
                  {latestReceipt.subject} · {latestReceipt.durationMinutes}m
                </span>
                <h3 className="font-display mt-4 text-xl font-bold tracking-[-0.03em] leading-snug">
                  {latestReceipt.visual.title}
                </h3>
                <p className="mt-2 text-sm leading-[1.55] text-white/85">
                  &ldquo;{latestReceipt.recapText}&rdquo;
                </p>
                <div className="mt-4 inline-flex rounded-full border border-emerald-400/25 bg-emerald-500/15 px-3 py-1 text-xs font-semibold tabular-nums text-emerald-300">
                  +{latestReceipt.awardedPts} pts verified
                </div>
              </>
            ) : (
              <>
                <h3 className="font-display text-xl font-bold tracking-[-0.03em]">
                  {activeMember.displayName}
                </h3>
                <p className="mt-2 text-sm leading-[1.55] text-white/80">{activeMember.bio}</p>
                <p className="mt-4 text-xs font-medium tabular-nums text-white/75">
                  {activeMember.streakDays}-day streak
                </p>
              </>
            )}
          </div>
        </div>

        {/* Bottom reply + quick reactions */}
        <div className="relative z-10 space-y-4 p-4">
          {floatingEmoji && (
            <span
              key={floatingEmoji.key}
              className="animate-emoji-float pointer-events-none absolute -top-4 left-1/2 text-5xl"
            >
              {floatingEmoji.emoji}
            </span>
          )}
          <div className="flex justify-center gap-2">
            {QUICK_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  setFloatingEmoji({ emoji, key: Date.now() });
                  onSendReaction(activeMember.id, emoji, latestReceipt?.id);
                }}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/10 text-lg transition-all duration-150 ease-out hover:scale-110 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 active:scale-95"
              >
                {emoji}
              </button>
            ))}
          </div>

          <form onSubmit={handleReplySubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              onFocus={() => setPaused(true)}
              onBlur={() => setPaused(false)}
              placeholder={latestReceipt ? `Reply to ${activeMember.username}...` : 'Send a cheer...'}
              className="flex-1 rounded-full border border-white/20 bg-[#09090b]/45 px-4 py-2 text-sm text-white placeholder-white/60 outline-none backdrop-blur-sm transition-colors duration-150 ease-out focus:border-white/50 focus-visible:ring-2 focus-visible:ring-[#0095f6]/50"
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

      {currentIndex < storyQueue.length - 1 && (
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
