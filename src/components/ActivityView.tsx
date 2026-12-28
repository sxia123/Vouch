import { Check, Copy, Flag, Heart, MessageCircle, Sparkles, UserPlus } from 'lucide-react';
import { useState } from 'react';
import type { ActivityItem, Member, SquadConfig } from '../types';
import { Avatar } from './Avatar';

interface ActivityViewProps {
  activities: ActivityItem[];
  membersById: Record<string, Member>;
  squad: SquadConfig;
  memberCount: number;
  onCopyInvite: () => void;
  onJumpToFeed: () => void;
}

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50';

export function ActivityView({
  activities,
  membersById,
  squad,
  memberCount,
  onCopyInvite,
  onJumpToFeed,
}: ActivityViewProps) {
  const [copied, setCopied] = useState(false);

  const today = activities.filter((a) => a.bucket === 'Today');
  const week = activities.filter((a) => a.bucket === 'This Week');

  const handleCopy = () => {
    onCopyInvite();
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const renderIcon = (type: ActivityItem['type']) => {
    switch (type) {
      case 'vouch':
        return <Heart className="h-4 w-4 fill-rose-500 text-rose-500" />;
      case 'cap':
        return <Flag className="h-4 w-4 text-amber-500" />;
      case 'comment':
        return <MessageCircle className="text-secondary h-4 w-4" />;
      case 'join':
        return <UserPlus className="text-secondary h-4 w-4" />;
      default:
        return <Sparkles className="h-4 w-4 text-emerald-500" />;
    }
  };

  const renderGroup = (title: string, items: ActivityItem[]) => (
    <div className="space-y-1">
      <h3 className="text-secondary px-4 pt-4 pb-2 text-[11px] font-semibold uppercase tracking-[0.06em] sm:px-6">
        {title}
      </h3>
      {items.length === 0 ? (
        <div className="text-muted px-4 py-6 text-center text-xs leading-[1.55] sm:px-6">
          No activity yet — start a focus block to kick things off.
        </div>
      ) : (
        items.map((item) => {
          const actor = membersById[item.actorId];
          if (!actor) return null;
          return (
            <button
              key={item.id}
              type="button"
              onClick={onJumpToFeed}
              className={`hover:bg-elevated flex w-full items-center gap-4 px-4 py-3 text-left transition duration-150 ease-out sm:px-6 ${FOCUS_RING}`}
            >
              <Avatar member={actor} size="sm" ring={actor.isLive ? 'live' : 'none'} />
              <p className="text-primary flex-1 text-xs leading-[1.55]">
                <span className="mr-1 font-semibold">{actor.username}</span>
                <span className="text-secondary">{item.text}</span>
                <span className="text-muted ml-2 tabular-nums">{item.timeLabel}</span>
              </p>
              <span className="shrink-0">{renderIcon(item.type)}</span>
            </button>
          );
        })
      )}
    </div>
  );

  return (
    <div className="space-y-6 pb-8">
      {/* Invite Slot Card */}
      <section className="bg-surface border-hairline flex flex-wrap items-center justify-between gap-4 border-b p-6 sm:rounded-2xl sm:border">
        <div className="space-y-1">
          <h2 className="font-display text-primary text-base font-bold tracking-[-0.025em]">
            Invite friends{' '}
            <span className="text-muted font-medium tabular-nums">
              ({memberCount}/{squad.maxMembers})
            </span>
          </h2>
          <p className="text-secondary text-xs leading-[1.55]">
            Small squads keep accountability friendly &amp; honest.
          </p>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className={`inline-flex shrink-0 items-center gap-2 rounded-lg bg-[#0095f6] px-4 py-2 text-xs font-semibold text-white transition duration-150 ease-out hover:bg-[#1877f2] active:scale-[0.98] ${FOCUS_RING}`}
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          <span className="font-mono tabular-nums">{copied ? 'Copied' : squad.inviteCode}</span>
        </button>
      </section>

      <section className="bg-surface border-hairline overflow-hidden border-y pb-4 sm:rounded-2xl sm:border">
        {renderGroup('Today', today)}
        <div className="border-subtle mx-4 my-2 border-t sm:mx-6" />
        {renderGroup('This Week', week)}
      </section>
    </div>
  );
}
