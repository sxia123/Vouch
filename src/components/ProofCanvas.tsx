import { BookOpen, CheckCircle2, Code2, FlaskConical, PenLine, Layers } from 'lucide-react';
import type { ProofVisual } from '../types';
import { isSafePhotoUrl } from '../lib/image';

interface ProofCanvasProps {
  visual: ProofVisual;
  subject: string;
  durationMinutes: number;
  awardedPts: number;
  wasCapped: boolean;
  compact?: boolean;
}

export function ProofCanvas({
  visual,
  subject,
  durationMinutes,
  awardedPts,
  wasCapped,
  compact = false,
}: ProofCanvasProps) {
  if (visual.photoDataUrl && isSafePhotoUrl(visual.photoDataUrl)) {
    return (
      <div className={`relative w-full overflow-hidden bg-[#111113] ${compact ? 'aspect-square' : 'aspect-[4/3]'}`}>
        <img
          src={visual.photoDataUrl}
          alt={visual.title}
          className="h-full w-full object-cover"
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#09090b]/80 via-[#09090b]/30 to-transparent p-3 sm:p-4">
          <div className="flex min-w-0 items-center justify-between gap-2 text-white">
            <span className="font-display min-w-0 truncate text-xs font-bold tracking-[-0.02em] sm:text-sm">
              {visual.title}
            </span>
            <span className="shrink-0 rounded-full border border-white/15 bg-[#09090b]/50 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tabular-nums backdrop-blur-sm sm:px-2.5">
              {compact ? `+${awardedPts}` : `${durationMinutes}M · +${awardedPts} PTS`}
            </span>
          </div>
        </div>
      </div>
    );
  }

  const theme = getTheme(visual.style);

  return (
    <div
      className={`relative flex w-full flex-col justify-between overflow-hidden select-none ${
        compact ? 'aspect-square p-4' : 'aspect-[4/3] p-5 sm:p-6'
      } ${theme.bg}`}
    >
      {/* Subtle tonal paper/grid texture */}
      {visual.style === 'notebook' && (
        <div
          className="pointer-events-none absolute inset-0 opacity-45"
          style={{
            backgroundImage:
              'repeating-linear-gradient(to bottom, transparent, transparent 25px, rgba(113,113,122,0.12) 26px)',
          }}
        />
      )}
      {visual.style === 'whiteboard' && (
        <div
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            backgroundImage:
              'radial-gradient(circle, rgba(113,113,122,0.22) 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        />
      )}
      {visual.style === 'code' && (
        <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-white/[0.04] blur-3xl" />
      )}
      {visual.style === 'flashcards' && (
        <div className="pointer-events-none absolute -bottom-10 -right-10 h-40 w-40 rounded-full bg-zinc-400/10 blur-2xl" />
      )}

      {/* Top metadata bar */}
      <div className="relative z-10 flex min-w-0 items-center justify-between gap-2">
        <span
          className={`inline-flex min-w-0 max-w-[68%] items-center gap-1.5 rounded-full px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.04em] sm:px-2.5 ${theme.badge}`}
          title={subject}
        >
          <span className="shrink-0">{theme.icon}</span>
          <span className="truncate">{subject}</span>
        </span>
        <span className={`shrink-0 rounded-full px-2 py-1 font-mono text-[10px] font-semibold uppercase tabular-nums sm:px-2.5 ${theme.pill}`}>
          {durationMinutes}M{wasCapped && !compact ? ' · CAP' : ''}
        </span>
      </div>

      {/* Main proof artifact content */}
      <div className="relative z-10 my-auto min-w-0 py-3 sm:py-4">
        <h3
          className={`font-display break-words font-extrabold tracking-[-0.035em] ${
            compact ? 'line-clamp-3 text-xs leading-snug sm:text-sm' : 'line-clamp-2 text-xl sm:text-[26px] leading-[1.12]'
          } ${theme.title}`}
        >
          {visual.title}
        </h3>
        {!compact && (
          <p className={`mt-1.5 truncate font-mono text-[11px] font-medium uppercase tracking-[0.04em] leading-[1.5] ${theme.subtitle}`}>
            {visual.subtitle}
          </p>
        )}

        {!compact && (
          <div className={`mt-4 space-y-2 rounded-xl p-4 ${theme.card}`}>
            {visual.snippets.slice(0, 3).map((line, i) => (
              <div
                key={i}
                className={`flex min-w-0 items-start gap-2.5 text-xs leading-[1.55] sm:text-[13px] ${
                  visual.style === 'code' ? 'font-mono' : 'font-medium'
                } ${theme.line}`}
              >
                <span
                  className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: visual.accentColor }}
                />
                <span className="min-w-0 break-words line-clamp-2">{line}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom score stamp */}
      <div className="relative z-10 flex min-w-0 items-center justify-between gap-2">
        <span className={`inline-flex min-w-0 items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.04em] ${theme.subtitle}`}>
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" style={{ color: visual.accentColor }} />
          <span className="truncate">{compact ? 'Receipt' : 'Proof Receipt'}</span>
        </span>
        <span className={`shrink-0 rounded-full px-2 py-1 font-mono text-[10px] font-bold tabular-nums sm:px-2.5 sm:text-[11px] ${theme.stamp}`}>
          +{awardedPts} PTS
        </span>
      </div>
    </div>
  );
}

function getTheme(style: ProofVisual['style']) {
  switch (style) {
    case 'code':
      return {
        bg: 'bg-[#111113] border-y border-white/[0.06]',
        badge: 'bg-white/[0.06] text-zinc-300 border border-white/[0.08]',
        pill: 'bg-white/[0.06] text-zinc-300 border border-white/[0.08]',
        title: 'text-zinc-50',
        subtitle: 'text-zinc-400',
        card: 'bg-[#18181b] border border-white/[0.08]',
        line: 'text-zinc-200',
        stamp: 'bg-white/[0.08] text-zinc-100 border border-white/[0.1]',
        icon: <Code2 className="h-3 w-3" />,
      };
    case 'notebook':
      return {
        bg: 'bg-[#fafafa] border-y border-zinc-200/70',
        badge: 'bg-zinc-900/[0.05] text-zinc-700 border border-zinc-200',
        pill: 'bg-zinc-900/[0.04] text-zinc-600 border border-zinc-200/80',
        title: 'text-zinc-950',
        subtitle: 'text-zinc-500',
        card: 'bg-white border border-zinc-200/90',
        line: 'text-zinc-800',
        stamp: 'bg-zinc-900 text-zinc-50',
        icon: <BookOpen className="h-3 w-3" />,
      };
    case 'whiteboard':
      return {
        bg: 'bg-[#f4f4f5] border-y border-zinc-200/70',
        badge: 'bg-white text-zinc-700 border border-zinc-200',
        pill: 'bg-white text-zinc-600 border border-zinc-200/80',
        title: 'text-zinc-950',
        subtitle: 'text-zinc-500',
        card: 'bg-white border border-zinc-200/90',
        line: 'text-zinc-800',
        stamp: 'bg-zinc-900 text-zinc-50',
        icon: <Layers className="h-3 w-3" />,
      };
    case 'flashcards':
      return {
        bg: 'bg-[#fafafa] border-y border-zinc-200/70',
        badge: 'bg-zinc-100 text-zinc-700 border border-zinc-200',
        pill: 'bg-zinc-100 text-zinc-600 border border-zinc-200/80',
        title: 'text-zinc-950',
        subtitle: 'text-zinc-500',
        card: 'bg-white border border-zinc-200/90',
        line: 'text-zinc-800',
        stamp: 'bg-zinc-900 text-zinc-50',
        icon: <Layers className="h-3 w-3" />,
      };
    case 'essay':
      return {
        bg: 'bg-[#f8f7f4] border-y border-zinc-200/70',
        badge: 'bg-zinc-900/[0.05] text-zinc-700 border border-zinc-200',
        pill: 'bg-zinc-900/[0.04] text-zinc-600 border border-zinc-200/80',
        title: 'text-zinc-950',
        subtitle: 'text-zinc-500',
        card: 'bg-white/95 border border-zinc-200/90',
        line: 'text-zinc-800',
        stamp: 'bg-zinc-900 text-zinc-50',
        icon: <PenLine className="h-3 w-3" />,
      };
    default:
      return {
        bg: 'bg-[#f4f4f5] border-y border-zinc-200/70',
        badge: 'bg-white text-zinc-700 border border-zinc-200',
        pill: 'bg-white text-zinc-600 border border-zinc-200/80',
        title: 'text-zinc-950',
        subtitle: 'text-zinc-500',
        card: 'bg-white border border-zinc-200/90',
        line: 'text-zinc-800',
        stamp: 'bg-zinc-900 text-zinc-50',
        icon: <FlaskConical className="h-3 w-3" />,
      };
  }
}
