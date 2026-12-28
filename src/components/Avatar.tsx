import type { Member } from '../types';

export type RingVariant = 'live' | 'ig' | 'verified' | 'muted' | 'none';

interface AvatarProps {
  member: Pick<Member, 'initials' | 'avatarGradient' | 'displayName' | 'isLive'>;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  ring?: RingVariant;
  showLiveBadge?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, { outer: string; inner: string; text: string; pad: string }> = {
  xs: { outer: 'h-7 w-7', inner: 'h-full w-full', text: 'text-[10px]', pad: 'p-[1.5px]' },
  sm: { outer: 'h-9 w-9', inner: 'h-full w-full', text: 'text-xs', pad: 'p-[2px]' },
  md: { outer: 'h-11 w-11', inner: 'h-full w-full', text: 'text-sm', pad: 'p-[2px]' },
  lg: { outer: 'h-16 w-16', inner: 'h-full w-full', text: 'text-lg', pad: 'p-[2.5px]' },
  xl: { outer: 'h-24 w-24', inner: 'h-full w-full', text: 'text-2xl', pad: 'p-[3px]' },
};

const RING_CLASS: Record<RingVariant, string> = {
  live: 'story-ring-live animate-live-pulse',
  ig: 'story-ring-ig',
  verified: 'story-ring-verified',
  muted: 'bg-zinc-200 dark:bg-zinc-800',
  none: 'bg-transparent',
};

export function Avatar({
  member,
  size = 'md',
  ring = 'none',
  showLiveBadge = false,
  className = '',
}: AvatarProps) {
  const dims = SIZE_CLASSES[size];
  const hasRing = ring !== 'none';

  return (
    <div className={`relative inline-flex shrink-0 flex-col items-center ${className}`}>
      <div
        className={`${dims.outer} ${hasRing ? `${dims.pad} ${RING_CLASS[ring]}` : ''} rounded-full transition-transform duration-150 ease-out`}
      >
        <div
          className={`${dims.inner} ${hasRing ? 'ring-2 ring-white dark:ring-[#111113]' : ''} flex items-center justify-center rounded-full font-semibold tracking-[-0.02em] text-white select-none ${dims.text}`}
          style={{ background: member.avatarGradient }}
          aria-label={member.displayName}
        >
          {member.initials}
        </div>
      </div>

      {showLiveBadge && member.isLive && (
        <span className="absolute -bottom-1.5 rounded-sm border-2 border-white bg-rose-500 px-1.5 py-[1px] text-[9px] font-bold tracking-wider text-white uppercase dark:border-[#111113]">
          LIVE
        </span>
      )}
    </div>
  );
}
