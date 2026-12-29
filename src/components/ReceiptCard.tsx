import type { CSSProperties } from 'react';
import { useEffect, useRef, useState } from 'react';
import {
  BadgeCheck,
  Bookmark,
  Heart,
  MessageCircle,
  Send,
  Sparkles,
} from 'lucide-react';
import type { Member, Receipt } from '../types';
import { IGNITION_BONUS_PTS } from '../lib/scoring';
import { Avatar } from './Avatar';
import { ProofCanvas } from './ProofCanvas';
import { VouchEmoji } from './VouchEmoji';
import { VouchLogoMark } from './VouchLogo';

const SPARK_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

interface ReceiptCardProps {
  receipt: Receipt;
  author: Member;
  membersById: Record<string, Member>;
  currentUserId: string;
  onToggleVouch: (receiptId: string) => void;
  onToggleCap: (receiptId: string) => void;
  onToggleBookmark: (receiptId: string) => void;
  onAddComment: (receiptId: string, text: string) => void;
  onOpenStory: (memberId: string) => void;
  onResolveCap?: (receipt: Receipt) => void;
}

export function ReceiptCard({
  receipt,
  author,
  membersById,
  currentUserId,
  onToggleVouch,
  onToggleCap,
  onToggleBookmark,
  onAddComment,
  onOpenStory,
  onResolveCap,
}: ReceiptCardProps) {
  const [commentText, setCommentText] = useState('');
  const [showComments, setShowComments] = useState(receipt.comments.length <= 2);
  const [showBurst, setShowBurst] = useState(false);
  const [vouchAnimKey, setVouchAnimKey] = useState(0);
  const [capAnimKey, setCapAnimKey] = useState(0);
  const [saveAnimKey, setSaveAnimKey] = useState(0);
  const [submittingComment, setSubmittingComment] = useState(false);
  const commentSubmitLockRef = useRef(false);
  const burstTimerRef = useRef<number | null>(null);
  const commentLockTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (burstTimerRef.current !== null) window.clearTimeout(burstTimerRef.current);
      if (commentLockTimerRef.current !== null) window.clearTimeout(commentLockTimerRef.current);
    };
  }, []);

  const hasVouched = receipt.vouchIds.includes(currentUserId);
  const hasCapped = receipt.capIds.includes(currentUserId);
  const isVerified = receipt.proofType !== 'honor_only' && receipt.verificationMultiplier >= 1;

  const triggerVouch = () => {
    onToggleVouch(receipt.id);
    setVouchAnimKey((k) => k + 1);
  };

  const triggerCap = () => {
    onToggleCap(receipt.id);
    setCapAnimKey((k) => k + 1);
  };

  const triggerBookmark = () => {
    onToggleBookmark(receipt.id);
    setSaveAnimKey((k) => k + 1);
  };

  const handleDoubleTap = () => {
    if (!hasVouched) triggerVouch();
    setShowBurst(true);
    if (burstTimerRef.current !== null) window.clearTimeout(burstTimerRef.current);
    burstTimerRef.current = window.setTimeout(() => {
      burstTimerRef.current = null;
      setShowBurst(false);
    }, 780);
  };

  const submitComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (commentSubmitLockRef.current) return;
    const cleaned = commentText.trim().slice(0, 500);
    if (!cleaned) return;
    commentSubmitLockRef.current = true;
    setSubmittingComment(true);
    try {
      onAddComment(receipt.id, cleaned);
      setCommentText('');
      setShowComments(true);
    } finally {
      if (commentLockTimerRef.current !== null) window.clearTimeout(commentLockTimerRef.current);
      commentLockTimerRef.current = window.setTimeout(() => {
        commentLockTimerRef.current = null;
        commentSubmitLockRef.current = false;
        setSubmittingComment(false);
      }, 250);
    }
  };

  return (
    <article className="bg-surface border-hairline border-b sm:rounded-xl sm:border animate-fade-up">
      {/* Header */}
      <header className="flex items-center justify-between gap-4 px-5 py-4">
        <button
          type="button"
          disabled={author.isCurrentUser}
          onClick={() => !author.isCurrentUser && onOpenStory(author.id)}
          className={`flex min-w-0 items-center gap-3 rounded-lg text-left transition-opacity duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 ${
            author.isCurrentUser ? 'cursor-default' : 'hover:opacity-85'
          }`}
        >
          <Avatar
            member={author}
            size="sm"
            ring={author.isLive ? 'live' : isVerified ? 'ig' : 'muted'}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-primary truncate text-sm font-semibold tracking-[-0.015em]">
                {author.username}
              </span>
              {isVerified && (
                <BadgeCheck className="h-4 w-4 shrink-0 fill-[#0095f6] text-white dark:text-[#111113]" />
              )}
              <span className="text-muted font-mono text-[11px] tabular-nums">· {receipt.createdAtLabel}</span>
            </div>
            <div className="text-secondary mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="truncate font-normal">{receipt.goalText}</span>
            </div>
          </div>
        </button>

        {/* Proof multiplier stamp */}
        <span
          className={`chip-stamp shrink-0 tabular-nums ${
            isVerified ? 'text-secondary' : 'text-muted'
          }`}
        >
          {isVerified ? '1.0× VERIFIED' : '0.5× HONOR'}
        </span>
      </header>

      {/* Proof Visual (Double-tap to Vouch!) */}
      <div
        className="relative cursor-pointer select-none"
        onDoubleClick={handleDoubleTap}
        title="Double-tap to Vouch"
      >
        <ProofCanvas
          visual={receipt.visual}
          subject={receipt.subject}
          durationMinutes={receipt.durationMinutes}
          awardedPts={receipt.awardedPts}
          wasCapped={receipt.wasCapped}
        />

        {showBurst && (
          <div className="pointer-events-none absolute left-1/2 top-1/2">
            {SPARK_ANGLES.map((deg, idx) => (
              <span
                key={deg}
                className="animate-spark-fly absolute left-0 top-0 h-2.5 w-2.5 rounded-full"
                style={
                  {
                    backgroundColor: idx % 2 === 0 ? '#feda75' : '#ffffff',
                    '--angle': `${deg}deg`,
                  } as CSSProperties
                }
              />
            ))}
            <div className="animate-heart-burst relative drop-shadow-2xl">
              <VouchLogoMark size={86} />
            </div>
          </div>
        )}
      </div>

      {/* Action Bar (Instagram layout) */}
      <div className="flex items-center justify-between px-5 pt-4 pb-2">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={triggerVouch}
            aria-label="Vouch for session"
            aria-pressed={hasVouched}
            className="flex items-center gap-1 rounded-md p-0.5 transition-transform duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 active:scale-90"
          >
            <Heart
              key={vouchAnimKey}
              className={`h-[22px] w-[22px] transition-colors duration-150 ease-out ${
                vouchAnimKey > 0 ? 'animate-vouch-pop' : ''
              } ${
                hasVouched
                  ? 'fill-rose-500 text-rose-500'
                  : 'text-primary hover:text-secondary'
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => setShowComments((s) => !s)}
            aria-label="Toggle comments"
            aria-expanded={showComments}
            className="text-primary hover:text-secondary rounded-md p-0.5 transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 active:scale-90"
          >
            <MessageCircle className="h-[22px] w-[22px]" />
          </button>

          <button
            key={capAnimKey}
            type="button"
            onClick={triggerCap}
            aria-label="Flag Cap?"
            aria-pressed={hasCapped}
            title="Playful doubt button — ask your friend to drop extra proof"
            className={`btn-stamp ${capAnimKey > 0 ? 'animate-cap-wiggle' : ''} ${
              hasCapped
                ? 'border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                : ''
            }`}
          >
            <VouchEmoji name="cap" size={14} active={hasCapped || receipt.capIds.length > 0} />
            <span>{hasCapped ? 'CAPPED' : 'CAP?'}</span>
            {receipt.capIds.length > 0 && (
              <span className="font-mono text-[11px] tabular-nums opacity-85">
                {receipt.capIds.length}
              </span>
            )}
          </button>

          {receipt.capIds.length > 0 && receipt.authorId === currentUserId && onResolveCap && (
            <button
              type="button"
              onClick={() => onResolveCap(receipt)}
              className="btn-primary rounded-full px-3 py-1.5 font-mono text-[11px] tracking-[0.02em]"
            >
              <VouchEmoji name="vouch" size={13} className="text-white" />
              RESOLVE CAP?
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={triggerBookmark}
          aria-label="Save receipt"
          aria-pressed={receipt.bookmarked}
          className="text-primary hover:text-secondary rounded-md p-0.5 transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 active:scale-90"
        >
          <Bookmark
            key={saveAnimKey}
            className={`h-[22px] w-[22px] ${saveAnimKey > 0 ? 'animate-bookmark-snap' : ''} ${
              receipt.bookmarked ? 'fill-current' : ''
            }`}
          />
        </button>
      </div>

      {/* Caption, Badges, Metadata & Comments */}
      <div className="space-y-3 px-5 pb-5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            key={receipt.vouchIds.length}
            className="text-primary font-mono text-[11px] font-semibold tabular-nums animate-number-pop"
          >
            {receipt.vouchIds.length} {receipt.vouchIds.length === 1 ? 'vouch' : 'vouches'}
          </span>
          {receipt.startedFastBonus && receipt.billableMinutes > 0 && (
            <span className="chip-stamp tabular-nums">
              <VouchEmoji name="spark" size={12} active /> FAST START +
              {Math.round(IGNITION_BONUS_PTS * receipt.verificationMultiplier)}
            </span>
          )}
          {receipt.coopVerified && (
            <span className="chip-stamp">
              <VouchEmoji name="coop" size={12} active /> CO-OP
              {receipt.coopPartner ? ` W/ ${receipt.coopPartner.split('.')[0].toUpperCase()}` : ''}
            </span>
          )}
        </div>

        <p className="text-primary text-sm leading-[1.55]">
          <span className="mr-1.5 font-semibold tracking-[-0.01em]">{author.username}</span>
          {receipt.recapText}
        </p>

        {/* Subtle AI verification note */}
        <p className="text-muted flex items-center gap-1.5 text-xs leading-[1.5]">
          <Sparkles className="h-3 w-3 shrink-0 text-zinc-400" />
          <span>{receipt.aiFeedback}</span>
        </p>

        {/* Comments */}
        {receipt.comments.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {!showComments && (
              <button
                type="button"
                onClick={() => setShowComments(true)}
                className="btn-ghost px-1.5 py-0.5 text-xs font-medium text-muted hover:text-primary tabular-nums"
              >
                View all {receipt.comments.length} comments
              </button>
            )}
            {showComments &&
              receipt.comments.map((comment) => {
                const commenter = membersById[comment.authorId];
                return (
                  <p key={comment.id} className="text-primary text-xs leading-[1.55]">
                    <span className="mr-1.5 font-semibold">
                      {commenter?.username ?? 'member'}
                    </span>
                    <span className="text-secondary">{comment.text}</span>
                    <span className="text-muted ml-2 font-mono text-[10px] tabular-nums">{comment.createdAt}</span>
                  </p>
                );
              })}
          </div>
        )}
      </div>

      {/* Inline Add Comment */}
      <form
        onSubmit={submitComment}
        className="border-hairline flex items-center gap-3 border-t px-5 py-3"
      >
        <input
          type="text"
          maxLength={500}
          value={commentText}
          onChange={(e) => setCommentText(e.target.value)}
          placeholder="Add a cheer or comment..."
          className="text-primary placeholder:text-muted flex-1 rounded bg-transparent text-xs outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/40"
        />
        <button
          type="submit"
          disabled={!commentText.trim() || submittingComment}
          className="btn-ghost px-2 py-1 text-xs font-semibold"
        >
          <Send className="h-3.5 w-3.5" />
          Post
        </button>
      </form>
    </article>
  );
}
