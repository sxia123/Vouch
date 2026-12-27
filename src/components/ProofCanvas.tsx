import { BookOpen, CheckCircle2, Code2, FlaskConical, PenLine, Layers } from 'lucide-react';
import type { ProofVisual } from '../types';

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
  if (visual.photoDataUrl) {
    return (
      <div className={`relative w-full overflow-hidden bg-neutral-900 ${compact ? 'aspect-square' : 'aspect-[4/3]'}`}>
        <img
          src={visual.photoDataUrl}
          alt={visual.title}
          className="h-full w-full object-cover"
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent p-3">
          <div className="flex items-center justify-between gap-2 text-white">
            <span className="truncate text-xs font-semibold">{visual.title}</span>
            <span className="shrink-0 rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-bold backdrop-blur-sm">
              {durationMinutes}m · +{awardedPts} pts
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
        compact ? 'aspect-square p-3.5' : 'aspect-[4/3] p-5 sm:p-6'
      } ${theme.bg}`}
    >
      {/* Decorative grid/paper texture */}
      {visual.style === 'notebook' && (
        <div
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            backgroundImage:
              'repeating-linear-gradient(to bottom, transparent, transparent 25px, rgba(59,130,246,0.22) 26px)',
          }}
        />
      )}
      {visual.style === 'whiteboard' && (
        <div
          className="pointer-events-none absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              'radial-gradient(circle, rgba(16,185,129,0.5) 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        />
      )}
      {visual.style === 'code' && (
        <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-violet-500/20 blur-3xl" />
      )}
      {visual.style === 'flashcards' && (
        <div className="pointer-events-none absolute -bottom-10 -right-10 h-40 w-40 rounded-full bg-pink-500/20 blur-2xl" />
      )}

      {/* Top metadata bar */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${theme.badge}`}>
          {theme.icon}
          <span>{subject}</span>
        </span>
        <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${theme.pill}`}>
          {durationMinutes}m{wasCapped ? ' (capped)' : ''}
        </span>
      </div>

      {/* Main proof artifact content */}
      <div className="relative z-10 my-auto py-3">
        <h3 className={`font-display font-extrabold tracking-tight ${compact ? 'text-sm leading-snug' : 'text-xl sm:text-2xl leading-tight'} ${theme.title}`}>
          {visual.title}
        </h3>
        {!compact && (
          <p className={`mt-1 text-xs font-medium ${theme.subtitle}`}>{visual.subtitle}</p>
        )}

        {!compact && (
          <div className={`mt-4 space-y-2 rounded-2xl p-3.5 ${theme.card}`}>
            {visual.snippets.slice(0, 3).map((line, i) => (
              <div
                key={i}
                className={`flex items-start gap-2 text-xs sm:text-[13px] ${
                  visual.style === 'code' ? 'font-mono' : 'font-medium'
                } ${theme.line}`}
              >
                <span
                  className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: visual.accentColor }}
                />
                <span>{line}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom score stamp */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <span className={`inline-flex items-center gap-1 text-[11px] font-semibold ${theme.subtitle}`}>
          <CheckCircle2 className="h-3.5 w-3.5" style={{ color: visual.accentColor }} />
          Proof Snapshot
        </span>
        <span
          className="rounded-full px-2.5 py-1 text-xs font-extrabold text-white shadow-sm"
          style={{ backgroundColor: visual.accentColor }}
        >
          +{awardedPts} pts
        </span>
      </div>
    </div>
  );
}

function getTheme(style: ProofVisual['style']) {
  switch (style) {
    case 'code':
      return {
        bg: 'bg-gradient-to-br from-[#0f1020] via-[#17162e] to-[#0d1424]',
        badge: 'bg-violet-500/20 text-violet-200 border border-violet-400/20',
        pill: 'bg-white/10 text-slate-200 backdrop-blur-sm',
        title: 'text-white',
        subtitle: 'text-slate-400',
        card: 'bg-black/40 border border-white/10 backdrop-blur-sm',
        line: 'text-emerald-200',
        icon: <Code2 className="h-3 w-3" />,
      };
    case 'notebook':
      return {
        bg: 'bg-gradient-to-br from-[#fffdf7] via-[#f8fbff] to-[#eef5ff]',
        badge: 'bg-blue-100 text-blue-700',
        pill: 'bg-slate-900/5 text-slate-700',
        title: 'text-slate-900',
        subtitle: 'text-slate-500',
        card: 'bg-white/85 border border-blue-200/70 shadow-sm',
        line: 'text-slate-800',
        icon: <BookOpen className="h-3 w-3" />,
      };
    case 'whiteboard':
      return {
        bg: 'bg-gradient-to-br from-[#f2fff9] via-[#ffffff] to-[#ecfeff]',
        badge: 'bg-emerald-100 text-emerald-700',
        pill: 'bg-emerald-900/5 text-emerald-800',
        title: 'text-slate-900',
        subtitle: 'text-slate-500',
        card: 'bg-white/90 border border-emerald-200/70 shadow-sm',
        line: 'text-slate-800',
        icon: <Layers className="h-3 w-3" />,
      };
    case 'flashcards':
      return {
        bg: 'bg-gradient-to-br from-[#fff1f6] via-[#fdf4ff] to-[#eef2ff]',
        badge: 'bg-pink-100 text-pink-700',
        pill: 'bg-pink-900/5 text-pink-800',
        title: 'text-slate-900',
        subtitle: 'text-slate-500',
        card: 'bg-white/90 border border-pink-200/70 shadow-sm',
        line: 'text-slate-800',
        icon: <Layers className="h-3 w-3" />,
      };
    case 'essay':
      return {
        bg: 'bg-gradient-to-br from-[#fffbeb] via-[#fff7ed] to-[#fef3c7]',
        badge: 'bg-amber-100 text-amber-800',
        pill: 'bg-amber-900/10 text-amber-900',
        title: 'text-slate-900',
        subtitle: 'text-amber-800/70',
        card: 'bg-white/85 border border-amber-200/80 shadow-sm',
        line: 'text-slate-800',
        icon: <PenLine className="h-3 w-3" />,
      };
    default:
      return {
        bg: 'bg-gradient-to-br from-[#f0f9ff] via-[#ffffff] to-[#eef2ff]',
        badge: 'bg-sky-100 text-sky-700',
        pill: 'bg-sky-900/5 text-sky-800',
        title: 'text-slate-900',
        subtitle: 'text-slate-500',
        card: 'bg-white/90 border border-sky-200/70 shadow-sm',
        line: 'text-slate-800',
        icon: <FlaskConical className="h-3 w-3" />,
      };
  }
}
