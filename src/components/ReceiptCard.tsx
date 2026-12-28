import type { CSSProperties } from 'react';
import { useState } from 'react';
import {
  BadgeCheck,
  Bookmark,
  Flag,
  Heart,
  MessageCircle,
  Send,
  ShieldAlert,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react';
import type { Member, Receipt } from '../types';
import { Avatar } from './Avatar';
import { ProofCanvas } from './ProofCanvas';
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

  const hasVouched = receipt.vouchIds.includes(currentUserId);
  const hasCapped = receipt.capIds.includes(currentUserId);
  const isVerified = receipt.proofType !== 'honor_only';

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
    window.setTimeout(() => setShowBurst(false), 780);
  };

  const submitComment = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = commentText.trim();
    if (!cleaned) return;
    onAddComment(receipt.id, cleaned);
    setCommentText('');
    setShowComments(true);
  };

  return (
    <article className="bg-surface border-hairline border-b sm:rounded-xl sm:border animate-fade-up">
      {/* Header */}
      <header className="flex items-center justify-between gap-3 px-3.5 py-3">
        <button
          type="button"
          onClick={() => !author.isCurrentUser && onOpenStory(author.id)}
          className="flex min-w-0 items-center gap-2.5 text-left"
        >
          <Avatar
            member={author}
            size="sm"
            ring={author.isLive ? 'live' : isVerified ? 'ig' : 'muted'}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-primary truncate text-sm font-semibold">
                {author.username}
              </span>
              {isVerified && (
                <BadgeCheck className="h-4 w-4 shrink-0 fill-[#0095f6] text-white dark:text-[#121212]" />
              )}
              <span className="text-muted text-xs">· {receipt.createdAtLabel}</span>
            </div>
            <div className="text-secondary flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="truncate font-medium">{receipt.goalText}</span>
            </div>
          </div>
        </button>

        {/* Proof multiplier chip */}
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
            isVerified
              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
          }`}
        >
          {isVerified ? '1.0× Verified' : '0.5× Honor'}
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
      <div className="flex items-center justify-between px-3.5 pt-3 pb-2">
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={triggerVouch}
            aria-label="Vouch for session"
            className="flex items-center gap-1 transition active:scale-90"
          >
            <Heart
              key={vouchAnimKey}
              className={`h-6 w-6 transition ${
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
            className="text-primary hover:text-secondary transition hover:scale-105 active:scale-90"
          >
            <MessageCircle className="h-6 w-6" />
          </button>

          <button
            key={capAnimKey}
            type="button"
            onClick={triggerCap}
            aria-label="Flag Cap?"
            title="Playful doubt button — ask your friend to drop extra proof"
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold transition active:scale-95 ${
              capAnimKey > 0 ? 'animate-cap-wiggle' : ''
            } ${
              hasCapped
                ? 'bg-amber-500 text-white shadow-sm'
                : 'bg-elevated text-secondary hover:text-primary'
            }`}
          >
            <Flag className="h-3.5 w-3.5" />
            <span>{hasCapped ? 'Capped!' : 'Cap?'}</span>
            {receipt.capIds.length > 0 && (
              <span className="ml-0.5 text-[11px] opacity-90">{receipt.capIds.length}</span>
            )}
          </button>

          {receipt.capIds.length > 0 && receipt.authorId === currentUserId && onResolveCap && (
            <button
              type="button"
              onClick={() => onResolveCap(receipt)}
              className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-extrabold text-amber-700 transition hover:bg-amber-500/25 active:scale-95 dark:text-amber-300"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Resolve Cap?
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={triggerBookmark}
          aria-label="Save receipt"
          className="text-primary hover:text-secondary transition active:scale-90"
        >
          <Bookmark
            key={saveAnimKey}
            className={`h-6 w-6 ${saveAnimKey > 0 ? 'animate-bookmark-snap' : ''} ${
              receipt.bookmarked ? 'fill-current' : ''
            }`}
          />
        </button>
      </div>

      {/* Caption, Badges, Metadata & Comments */}
      <div className="space-y-2 px-3.5 pb-3.5">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span key={receipt.vouchIds.length} className="text-primary animate-number-pop">
            {receipt.vouchIds.length} {receipt.vouchIds.length === 1 ? 'vouch' : 'vouches'}
          </span>
          {receipt.startedFastBonus && (
            <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/10 px-2 py-0.5 text-[11px] font-bold text-orange-600 dark:text-orange-400">
              <Zap className="h-3 w-3" /> Fast Start +30
            </span>
          )}
          {receipt.coopVerified && (
            <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/10 px-2 py-0.5 text-[11px] font-bold text-violet-600 dark:text-violet-400">
              <Users className="h-3 w-3" /> Co-Op{receipt.coopPartner ? ` w/ ${receipt.coopPartner.split('.')[0]}` : ''}
            </span>
          )}
        </div>

        <p className="text-primary text-sm leading-relaxed">
          <span className="mr-1.5 font-semibold">{author.username}</span>
          {receipt.recapText}
        </p>

        {/* Subtle AI verification note */}
        <p className="text-secondary flex items-center gap-1.5 text-[11px]">
          <Sparkles className="h-3 w-3 shrink-0 text-[#0095f6]" />
          <span>{receipt.aiFeedback}</span>
        </p>

        {/* Comments */}
        {receipt.comments.length > 0 && (
          <div className="space-y-1 pt-0.5">
            {!showComments && (
              <button
                type="button"
                onClick={() => setShowComments(true)}
                className="text-muted hover:text-secondary text-xs font-medium"
              >
                View all {receipt.comments.length} comments
              </button>
            )}
            {showComments &&
              receipt.comments.map((comment) => {
                const commenter = membersById[comment.authorId];
                return (
                  <p key={comment.id} className="text-primary text-xs leading-snug">
                    <span className="mr-1.5 font-semibold">
                      {commenter?.username ?? 'member'}
                    </span>
                    <span>{comment.text}</span>
                    <span className="text-muted ml-2 text-[10px]">{comment.createdAt}</span>
                  </p>
                );
              })}
          </div>
        )}
      </div>

      {/* Inline Add Comment */}
      <form
        onSubmit={submitComment}
        className="border-subtle flex items-center gap-2 border-t px-3.5 py-2.5"
      >
        <input
          type="text"
          value={commentText}
          onChange={(e) => setCommentText(e.target.value)}
          placeholder="Add a cheer or comment..."
          className="text-primary placeholder:text-muted flex-1 bg-transparent text-xs outline-none"
        />
        <button
          type="submit"
          disabled={!commentText.trim()}
          className="inline-flex items-center gap-1 text-xs font-bold text-[#0095f6] transition hover:text-[#1877f2] disabled:opacity-35"
        >
          <Send className="h-3.5 w-3.5" />
          Post
        </button>
      </form>
    </article>
  );
}
