import { useId } from 'react';

interface VouchLogoMarkProps {
  size?: number;
  variant?: 'gradient' | 'mono' | 'outline';
  className?: string;
}

export function VouchLogoMark({
  size = 34,
  variant = 'gradient',
  className = '',
}: VouchLogoMarkProps) {
  const instanceId = useId().replace(/:/g, '');
  const gradId = `vouch-grad-${variant}-${instanceId}`;
  const sheenId = `vouch-sheen-${variant}-${instanceId}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`group shrink-0 select-none transition-transform duration-150 ease-out hover:scale-105 hover:-rotate-3 active:scale-95 ${className}`}
      aria-label="Vouch logo"
    >
      <defs>
        <linearGradient id={gradId} x1="6" y1="58" x2="58" y2="6" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#feda75" />
          <stop offset="28%" stopColor="#fa7e1e" />
          <stop offset="56%" stopColor="#d62976" />
          <stop offset="82%" stopColor="#962fbf" />
          <stop offset="100%" stopColor="#4f5bd5" />
        </linearGradient>
        <linearGradient id={sheenId} x1="12" y1="6" x2="52" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>

      {variant === 'gradient' && (
        <>
          <rect x="4" y="4" width="56" height="56" rx="17" fill={`url(#${gradId})`} />
          <rect x="4" y="4" width="56" height="56" rx="17" fill={`url(#${sheenId})`} />
          <path
            d="M17.5 23.5L28.2 42.2C28.8 43.3 30.4 43.4 31.1 42.3L47.5 19.5"
            stroke="#ffffff"
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="48" cy="12.5" r="2.8" fill="#ffffff" fillOpacity="0.92" />
        </>
      )}

      {variant === 'mono' && (
        <>
          <rect x="4" y="4" width="56" height="56" rx="17" className="fill-neutral-900 dark:fill-white" />
          <path
            d="M17.5 23.5L28.2 42.2C28.8 43.3 30.4 43.4 31.1 42.3L47.5 19.5"
            className="stroke-white dark:stroke-neutral-950"
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="48" cy="12.5" r="2.8" className="fill-white/90 dark:fill-neutral-950/90" />
        </>
      )}

      {variant === 'outline' && (
        <>
          <rect
            x="6"
            y="6"
            width="52"
            height="52"
            rx="16"
            stroke={`url(#${gradId})`}
            strokeWidth="4.5"
          />
          <path
            d="M18 24L28.4 41.8C29 42.8 30.5 42.9 31.2 41.9L46.5 20.5"
            stroke={`url(#${gradId})`}
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
    </svg>
  );
}

interface VouchWordmarkProps {
  markSize?: number;
  showTagline?: boolean;
  hideTextClass?: string;
}

export function VouchWordmark({
  markSize = 34,
  showTagline = false,
  hideTextClass = '',
}: VouchWordmarkProps) {
  return (
    <div className="inline-flex items-center gap-2.5">
      <VouchLogoMark size={markSize} />
      <div className={hideTextClass}>
        <span className="font-display text-primary block text-[22px] font-extrabold leading-none tracking-[-0.04em]">
          Vouch
        </span>
        {showTagline && (
          <span className="font-mono text-muted mt-0.5 block text-[10px] font-medium uppercase tracking-[0.04em]">
            No-cap proof
          </span>
        )}
      </div>
    </div>
  );
}
