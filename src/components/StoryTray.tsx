import { Plus } from 'lucide-react';
import type { Member, Receipt } from '../types';
import { Avatar } from './Avatar';

interface StoryTrayProps {
  members: Member[];
  receipts: Receipt[];
  viewedStoryIds: string[];
  onOpenStory: (memberId: string) => void;
  onStartFocus: () => void;
}

export function StoryTray({
  members,
  receipts,
  viewedStoryIds,
  onOpenStory,
  onStartFocus,
}: StoryTrayProps) {
  const currentUser = members.find((m) => m.isCurrentUser);
  const others = [...members.filter((m) => !m.isCurrentUser)].sort((a, b) => {
    if (a.isLive && !b.isLive) return -1;
    if (!a.isLive && b.isLive) return 1;
    return 0;
  });

  const hasReceipt = (memberId: string) => receipts.some((r) => r.authorId === memberId);

  return (
    <section
      aria-label="Squad Stories"
      className="bg-surface border-hairline no-scrollbar flex items-start gap-4 overflow-x-auto border-b p-4 sm:rounded-xl sm:border"
    >
      {/* Current user quick launch */}
      {currentUser && (
        <button
          type="button"
          onClick={onStartFocus}
          className="group flex w-[72px] shrink-0 flex-col items-center gap-2 rounded-xl py-1 text-center transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50"
        >
          <div className="relative">
            <Avatar
              member={currentUser}
              size="lg"
              ring={hasReceipt(currentUser.id) ? 'ig' : 'none'}
              className="transition-transform duration-150 ease-out group-hover:scale-[1.03]"
            />
            <span className="border-surface absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 bg-[#0095f6] text-white">
              <Plus className="h-3 w-3 stroke-[2.75]" />
            </span>
          </div>
          <span className="text-primary w-full truncate text-[11px] leading-tight font-medium">
            Your block
          </span>
        </button>
      )}

      {/* Squadmates */}
      {others.map((member) => {
        const posted = hasReceipt(member.id);
        const viewed = viewedStoryIds.includes(member.id);
        const ring = member.isLive ? 'live' : posted && !viewed ? 'ig' : 'muted';

        return (
          <button
            key={member.id}
            type="button"
            onClick={() => onOpenStory(member.id)}
            className="group flex w-[72px] shrink-0 flex-col items-center gap-2 rounded-xl py-1 text-center transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50"
          >
            <Avatar
              member={member}
              size="lg"
              ring={ring}
              showLiveBadge
              className="transition-transform duration-150 ease-out group-hover:scale-[1.03]"
            />
            <span
              className={`w-full truncate text-[11px] leading-tight ${
                member.isLive || (posted && !viewed)
                  ? 'text-primary font-semibold'
                  : 'text-muted font-normal'
              }`}
            >
              {member.username.split('.')[0]}
            </span>
          </button>
        );
      })}
    </section>
  );
}
