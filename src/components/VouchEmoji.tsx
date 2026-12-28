import { useId } from 'react';

export type VouchEmojiName =
  | 'fire'
  | 'cap'
  | 'hundred'
  | 'clap'
  | 'spark'
  | 'coop'
  | 'vouch'
  | 'trophy';

export interface VouchEmojiProps {
  name: VouchEmojiName;
  size?: number;
  active?: boolean;
  className?: string;
  label?: string;
}

/**
 * Custom rounded-stroke duotone reaction glyphs for Vouch so reactions,
 * stamps, and badges render identically on Windows, iOS, and Android.
 */
export function VouchEmoji({
  name,
  size = 16,
  active = false,
  className = '',
  label,
}: VouchEmojiProps) {
  const gradId = useId().replace(/:/g, '');
  const a11y = label
    ? ({ role: 'img', 'aria-label': label } as const)
    : ({ 'aria-hidden': true } as const);

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={`shrink-0 transition-transform duration-150 ease-out ${className}`}
      {...a11y}
    >
      {name === 'fire' && (
        <>
          <path
            d="M12.6 2.8c.2 3.1-1.9 4.7-2.6 6.7-.4 1-.4 1.9.1 2.7.5-1.1 1.6-2 2.9-2.2-.3 1.7.7 3 2.1 4.1 1.2 1 1.9 2.3 1.9 3.7a5 5 0 0 1-10 0c0-2.9 1.6-5.2 2.9-7.1 1.2-1.8 2.4-4 2.7-7.9Z"
            fill={active ? '#fb923c' : 'currentColor'}
            fillOpacity={active ? 0.3 : 0.14}
            stroke={active ? '#f97316' : 'currentColor'}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M12 19.6a2.3 2.3 0 0 0 2.3-2.3c0-1.3-.9-2.2-1.9-3-.7.8-2.7 1.7-2.7 3a2.3 2.3 0 0 0 2.3 2.3Z"
            fill={active ? '#feda75' : 'currentColor'}
            fillOpacity={active ? 0.95 : 0.25}
          />
        </>
      )}

      {name === 'cap' && (
        <>
          <path
            d="M4.2 14.5C4.2 9.9 7.6 6.5 12 6.5s7.8 3.4 7.8 8H4.2Z"
            fill={active ? '#f59e0b' : 'currentColor'}
            fillOpacity={active ? 0.28 : 0.14}
            stroke={active ? '#d97706' : 'currentColor'}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M3.2 14.5h15.2c1.4 0 2.6.9 2.8 2.1.1.6-.4 1.1-1 1.1-3.1 0-5.4-1.2-8.2-1.2H4.2a1 1 0 0 1-1-1v-1Z"
            fill={active ? '#fbbf24' : 'currentColor'}
            fillOpacity={active ? 0.55 : 0.2}
            stroke={active ? '#d97706' : 'currentColor'}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="5.4" r="1.1" fill={active ? '#d97706' : 'currentColor'} />
        </>
      )}

      {name === 'hundred' && (
        <>
          <path
            d="M4.5 14V7.5L3 8.8"
            stroke={active ? '#f43f5e' : 'currentColor'}
            strokeWidth={2.1}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect
            x="8"
            y="7.4"
            width="4.6"
            height="6.6"
            rx="2.3"
            fill={active ? '#10b981' : 'currentColor'}
            fillOpacity={active ? 0.2 : 0.12}
            stroke={active ? '#10b981' : 'currentColor'}
            strokeWidth={2}
          />
          <rect
            x="15.4"
            y="7.4"
            width="4.6"
            height="6.6"
            rx="2.3"
            fill={active ? '#10b981' : 'currentColor'}
            fillOpacity={active ? 0.2 : 0.12}
            stroke={active ? '#10b981' : 'currentColor'}
            strokeWidth={2}
          />
          <path
            d="M3.8 17.6h16.4M5.8 20.4h12.4"
            stroke={active ? '#f43f5e' : 'currentColor'}
            strokeWidth={2}
            strokeLinecap="round"
          />
        </>
      )}

      {name === 'clap' && (
        <>
          <path
            d="M9.5 3.6v2.1M5.6 5.4l1.3 1.5M14.4 5.4l-1.3 1.5"
            stroke={active ? '#d946ef' : 'currentColor'}
            strokeWidth={2}
            strokeLinecap="round"
          />
          <path
            d="M11.6 10.2 8.7 7.3a1.6 1.6 0 1 0-2.3 2.2l2.1 2.1M9.2 12.3l-2.6-2.6a1.6 1.6 0 1 0-2.2 2.2l4.4 4.4c2 2 5.2 2 7.2 0l2.8-2.8a1.7 1.7 0 0 0-2.4-2.4l-1.1 1.1"
            fill={active ? '#8b5cf6' : 'currentColor'}
            fillOpacity={active ? 0.24 : 0.12}
            stroke={active ? '#7c3aed' : 'currentColor'}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="m13.5 9.1 2.3-2.3a1.6 1.6 0 0 1 2.3 2.2L15.4 12"
            stroke={active ? '#ec4899' : 'currentColor'}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}

      {name === 'spark' && (
        <path
          d="M13.2 2.8 5.8 13h5.4l-.8 8.2 7.8-10.2h-5.4l.4-8.2Z"
          fill={active ? '#fbbf24' : 'currentColor'}
          fillOpacity={active ? 0.35 : 0.14}
          stroke={active ? '#f59e0b' : 'currentColor'}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {name === 'coop' && (
        <>
          <circle
            cx="9"
            cy="8.5"
            r="3"
            fill={active ? '#38bdf8' : 'currentColor'}
            fillOpacity={active ? 0.3 : 0.14}
            stroke={active ? '#0ea5e9' : 'currentColor'}
            strokeWidth={2}
          />
          <path
            d="M3.5 18.6c0-2.8 2.4-4.8 5.5-4.8s5.5 2 5.5 4.8"
            stroke={active ? '#0ea5e9' : 'currentColor'}
            strokeWidth={2}
            strokeLinecap="round"
          />
          <circle
            cx="16.2"
            cy="9.2"
            r="2.4"
            fill={active ? '#818cf8' : 'currentColor'}
            fillOpacity={active ? 0.3 : 0.12}
            stroke={active ? '#6366f1' : 'currentColor'}
            strokeWidth={1.9}
          />
          <path
            d="M15.8 14.2c2.6.2 4.7 1.9 4.7 4.4"
            stroke={active ? '#6366f1' : 'currentColor'}
            strokeWidth={2}
            strokeLinecap="round"
          />
        </>
      )}

      {name === 'vouch' && (
        <>
          {active && (
            <defs>
              <linearGradient
                id={`vouch-em-${gradId}`}
                x1="3"
                y1="21"
                x2="21"
                y2="3"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor="#feda75" />
                <stop offset="35%" stopColor="#fa7e1e" />
                <stop offset="68%" stopColor="#d62976" />
                <stop offset="100%" stopColor="#4f5bd5" />
              </linearGradient>
            </defs>
          )}
          <rect
            x="2.8"
            y="2.8"
            width="18.4"
            height="18.4"
            rx="6"
            fill={active ? `url(#vouch-em-${gradId})` : 'currentColor'}
            fillOpacity={active ? 0.92 : 0.14}
            stroke={active ? `url(#vouch-em-${gradId})` : 'currentColor'}
            strokeWidth={active ? 0 : 1.9}
          />
          <path
            d="M7.6 10.6 10.9 15.8 16.8 8.2"
            stroke={active ? '#ffffff' : 'currentColor'}
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}

      {name === 'trophy' && (
        <>
          <path
            d="M7.5 4.2h9v5.2a4.5 4.5 0 0 1-9 0V4.2Z"
            fill={active ? '#fbbf24' : 'currentColor'}
            fillOpacity={active ? 0.34 : 0.14}
            stroke={active ? '#d97706' : 'currentColor'}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M7.5 6.4H5.3a1.8 1.8 0 0 0-1.8 1.8c0 2.1 1.6 3.5 4 3.5M16.5 6.4h2.2a1.8 1.8 0 0 1 1.8 1.8c0 2.1-1.6 3.5-4 3.5"
            stroke={active ? '#d97706' : 'currentColor'}
            strokeWidth={2}
            strokeLinecap="round"
          />
          <path
            d="M12 13.9v4.1M8.2 19.8h7.6M9.6 18h4.8"
            stroke={active ? '#d97706' : 'currentColor'}
            strokeWidth={2}
            strokeLinecap="round"
          />
        </>
      )}
    </svg>
  );
}
