import { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, Clock, Loader2, ShieldAlert, Trash2, X } from 'lucide-react';
import type { Receipt } from '../types';
import { compressProofImage } from '../lib/image';

export interface CapResolveModalProps {
  receipt: Receipt;
  onResolve: (receiptId: string, note: string, photoDataUrl?: string) => void;
  onClose: () => void;
}

export function CapResolveModal({ receipt, onResolve, onClose }: CapResolveModalProps) {
  const [note, setNote] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(undefined);
  const [fileName, setFileName] = useState<string | null>(null);
  const [photoMeta, setPhotoMeta] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const challengerCount = receipt.capIds.length;
  const canSubmit = note.trim().length > 0 || Boolean(photoDataUrl);

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setError(null);
    setCompressing(true);
    try {
      const result = await compressProofImage(file);
      const savedKB = Math.max(0, Math.round((result.originalKB - result.compressedKB) * 10) / 10);
      setPhotoDataUrl(result.dataUrl);
      setFileName(file.name);
      setPhotoMeta(
        savedKB > 0
          ? `${result.compressedKB} KB (saved ${savedKB} KB)`
          : `${result.compressedKB} KB`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not process that image. Try another photo.'
      );
      event.target.value = '';
    } finally {
      setCompressing(false);
    }
  };

  const handleRemovePhoto = () => {
    setPhotoDataUrl(undefined);
    setFileName(null);
    setPhotoMeta(null);
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    onResolve(receipt.id, note.trim(), photoDataUrl);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Resolve playful Cap challenge"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-fade-up bg-surface border-hairline text-primary flex max-h-[90vh] w-full max-w-[440px] flex-col overflow-hidden rounded-2xl border shadow-2xl"
      >
        {/* Header */}
        <div className="border-hairline flex items-center justify-between border-b px-5 py-3.5">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-amber-500/15 text-amber-500">
              <ShieldAlert className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-display text-base font-extrabold leading-tight tracking-tight">
                Resolve Cap?
              </h2>
              <p className="text-muted text-[11px] font-medium">
                {challengerCount === 1
                  ? '1 squadmate playfully called Cap?'
                  : `${challengerCount} squadmates playfully called Cap?`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Cap resolve modal"
            className="text-secondary hover:bg-elevated hover:text-primary flex h-8 w-8 items-center justify-center rounded-full transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto px-5 py-4">
          {/* Receipt summary */}
          <div className="bg-elevated border-hairline rounded-2xl border p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-primary truncate text-sm font-bold">{receipt.subject}</span>
              <span className="text-secondary inline-flex shrink-0 items-center gap-1 text-xs font-semibold tabular-nums">
                <Clock className="h-3 w-3" /> {receipt.durationMinutes}m · +{receipt.awardedPts}{' '}
                pts
              </span>
            </div>
            <p className="text-secondary mt-1 line-clamp-2 text-xs leading-relaxed">
              &ldquo;{receipt.recapText}&rdquo;
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-600 dark:text-amber-400">
                🧢 {challengerCount} challenger{challengerCount === 1 ? '' : 's'}
              </span>
              <span className="text-muted text-[11px]">{receipt.createdAtLabel}</span>
            </div>
          </div>

          {/* Clarification input */}
          <div className="mt-4">
            <div className="mb-1 flex items-center justify-between">
              <label htmlFor="cap-clarify-note" className="text-secondary text-xs font-semibold">
                Quick 1-sentence clarification
              </label>
              <span className="text-muted text-[11px] tabular-nums">{note.length}/180</span>
            </div>
            <textarea
              id="cap-clarify-note"
              rows={2}
              maxLength={180}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Knocked out problems 1–6 on p.142, whiteboard pic attached!"
              className="bg-elevated border-hairline text-primary placeholder:text-muted w-full resize-none rounded-xl border px-3.5 py-2.5 text-sm outline-none transition focus:border-amber-500"
            />
          </div>

          {/* Optional proof photo */}
          <div className="mt-4">
            <span className="text-secondary mb-1.5 block text-xs font-semibold">
              Or drop a proof photo (optional)
            </span>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />

            {photoDataUrl ? (
              <div className="border-hairline bg-elevated relative overflow-hidden rounded-xl border">
                <img
                  src={photoDataUrl}
                  alt="Proof preview"
                  className="max-h-48 w-full object-cover"
                />
                <div className="flex items-center justify-between gap-2 px-3 py-2">
                  <div className="min-w-0">
                    <span className="text-secondary block truncate text-xs font-medium">
                      {fileName ?? 'Proof photo ready'}
                    </span>
                    {photoMeta && (
                      <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                        Compressed · {photoMeta}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-rose-500/12 px-2 py-1 text-[11px] font-bold text-rose-600 transition hover:bg-rose-500/20 dark:text-rose-400"
                  >
                    <Trash2 className="h-3 w-3" /> Remove
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={compressing}
                onClick={() => fileInputRef.current?.click()}
                className="border-hairline bg-elevated text-secondary hover:text-primary flex w-full items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-4 text-sm font-semibold transition hover:border-amber-500 disabled:opacity-60"
              >
                {compressing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Compressing photo...
                  </>
                ) : (
                  <>
                    <Camera className="h-4 w-4" /> Upload notebook, screen, or whiteboard snap
                  </>
                )}
              </button>
            )}

            {error && (
              <p className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>
            )}
          </div>

          <p className="text-muted mt-3.5 text-[11px] leading-relaxed">
            Friendly accountability only — clearing a Cap? posts your reply to the receipt thread
            and locks in full trust with the squad.
          </p>

          {/* Actions */}
          <div className="mt-5 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="border-hairline text-secondary hover:bg-elevated hover:text-primary rounded-xl border px-4 py-2.5 text-sm font-semibold transition"
            >
              Not now
            </button>
            <button
              type="submit"
              disabled={!canSubmit || compressing}
              className="ig-btn-gradient inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:opacity-95 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <CheckCircle2 className="h-4 w-4" /> Clear Cap?
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
