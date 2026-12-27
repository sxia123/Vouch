import type { CSSProperties } from 'react';

const COLORS = ['#feda75', '#fa7e1e', '#d62976', '#962fbf', '#4f5bd5', '#10b981'];

const PIECES = Array.from({ length: 22 }, (_, i) => {
  const angle = (i / 22) * Math.PI * 2;
  const dist = 70 + (i % 4) * 38;
  return {
    id: i,
    color: COLORS[i % COLORS.length],
    tx: `${Math.round(Math.cos(angle) * dist)}px`,
    ty: `${Math.round(Math.sin(angle) * dist + 25)}px`,
    rot: `${(i % 2 === 0 ? 1 : -1) * (140 + i * 18)}deg`,
    size: i % 3 === 0 ? 9 : 6,
    delay: `${(i % 5) * 28}ms`,
  };
});

export function ConfettiBurst() {
  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center overflow-hidden">
      {PIECES.map((piece) => (
        <span
          key={piece.id}
          className="animate-confetti-fall absolute rounded-sm"
          style={
            {
              width: `${piece.size}px`,
              height: `${piece.size * 0.65}px`,
              backgroundColor: piece.color,
              animationDelay: piece.delay,
              '--tx': piece.tx,
              '--ty': piece.ty,
              '--rot': piece.rot,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
