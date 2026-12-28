import { Check, Copy, MessageCircle, UserPlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ActivityItem, Member, SquadConfig } from '../types';
import { Avatar } from './Avatar';
import { VouchEmoji } from './VouchEmoji';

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
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const today = activities.filter((a) => a.bucket === 'Today');
  const week = activities.filter((a) => a.bucket === 'This Week');

  const handleCopy = () => {
    onCopyInvite();
    setCopied(true);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      setCopied(false);
    }, 1800);
  };

  const renderIcon = (type: ActivityItem['type']) => {
    switch (type) {
      case 'vouch':
        return <VouchEmoji name="vouch" size={16} active />;
      case 'cap':
        return <VouchEmoji name="cap" size={16} active />;
      case 'comment':
        return <MessageCircle className="text-secondary h-4 w-4" />;
      case 'join':
        return <UserPlus className="text-secondary h-4 w-4" />;
      default:
        return <VouchEmoji name="spark" size={16} active />;
    }
  };

  const renderGroup = (title: string, items: ActivityItem[]) => {
    const validItems = items.filter((item) => Boolean(membersById[item.actorId]));
    return (
      <div className="space-y-1">
        <h3 className="text-secondary px-4 pt-4 pb-2 text-[11px] font-semibold uppercase tracking-[0.06em] sm:px-6">
          {title}
        </h3>
        {validItems.length === 0 ? (
          <div className="text-muted px-4 py-6 text-center text-xs leading-[1.55] sm:px-6">
            No activity yet — start a focus block to kick things off.
          </div>
        ) : (
          validItems.map((item) => {
            const actor = membersById[item.actorId];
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
                  <span className="text-muted ml-2 font-mono text-[11px] tabular-nums">{item.timeLabel}</span>
                </p>
                <span className="shrink-0">{renderIcon(item.type)}</span>
              </button>
            );
          })
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Invite Slot Card */}
      <section className="bg-surface border-hairline flex flex-wrap items-center justify-between gap-4 border-b p-6 sm:rounded-2xl sm:border">
        <div className="space-y-1">
          <h2 className="font-display text-primary text-base font-bold tracking-[-0.025em]">
            Invite friends{' '}
            <span className="text-muted font-mono text-xs font-medium tabular-nums">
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
          className="btn-primary shrink-0 text-xs"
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
