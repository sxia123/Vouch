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
        return <MessageCircle className="h-4 w-4 text-[#0095f6]" />;
      case 'join':
        return <UserPlus className="h-4 w-4 text-violet-500" />;
      default:
        return <Sparkles className="h-4 w-4 text-emerald-500" />;
    }
  };

  const renderGroup = (title: string, items: ActivityItem[]) => (
    <div className="space-y-1">
      <h3 className="text-primary px-4 pt-3 pb-1 text-xs font-extrabold uppercase tracking-wider">
        {title}
      </h3>
      {items.length === 0 ? (
        <p className="text-muted px-4 py-3 text-xs">No activity yet — start a focus block to kick things off.</p>
      ) : (
        items.map((item) => {
          const actor = membersById[item.actorId];
          if (!actor) return null;
          return (
            <button
              key={item.id}
              type="button"
              onClick={onJumpToFeed}
              className="hover:bg-elevated flex w-full items-center gap-3 px-4 py-2.5 text-left transition"
            >
              <Avatar member={actor} size="sm" ring={actor.isLive ? 'live' : 'none'} />
              <p className="text-primary flex-1 text-xs leading-snug">
                <span className="mr-1 font-bold">{actor.username}</span>
                {item.text}
                <span className="text-muted ml-1.5">{item.timeLabel}</span>
              </p>
              <span className="shrink-0">{renderIcon(item.type)}</span>
            </button>
          );
        })
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Invite Slot Card */}
      <section className="bg-surface border-hairline flex items-center justify-between gap-3 border-b p-4 sm:rounded-xl sm:border">
        <div>
          <p className="text-primary text-sm font-bold">
            Invite friends ({memberCount}/{squad.maxMembers} slots filled)
          </p>
          <p className="text-secondary text-xs">
            Small squads keep accountability friendly & honest.
          </p>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#0095f6] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#1877f2]"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copied' : squad.inviteCode}
        </button>
      </section>

      <section className="bg-surface border-hairline border-y pb-3 sm:rounded-xl sm:border">
        {renderGroup('Today', today)}
        <div className="border-subtle my-2 border-t" />
        {renderGroup('This Week', week)}
      </section>
    </div>
  );
}
