import { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, Clock, Loader2, ShieldAlert, Trash2, X } from 'lucide-react';
import type { Receipt } from '../types';
import { compressProofImage, isSafePhotoUrl } from '../lib/image';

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
  const safePhotoUrl = photoDataUrl && isSafePhotoUrl(photoDataUrl) ? photoDataUrl : undefined;
  const canSubmit = note.trim().length > 0 || Boolean(safePhotoUrl);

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
    onResolve(receipt.id, note.trim(), safePhotoUrl);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Resolve playful Cap challenge"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-fade-up bg-surface border-hairline text-primary flex max-h-[90vh] w-full max-w-[460px] flex-col overflow-hidden rounded-2xl border shadow-lg"
      >
        {/* Header */}
        <div className="border-hairline flex items-center justify-between border-b px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="bg-elevated border-hairline text-secondary flex h-8 w-8 items-center justify-center rounded-full border">
              <ShieldAlert className="h-4 w-4 text-amber-500" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold leading-tight tracking-[-0.025em]">
                Resolve Cap?
              </h2>
              <p className="text-muted text-[11px] font-medium tabular-nums">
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
            className="text-secondary hover:bg-elevated hover:text-primary flex h-8 w-8 items-center justify-center rounded-full transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form body */}
        <form onSubmit={handleSubmit} className="space-y-6 overflow-y-auto p-6">
          {/* Receipt summary */}
          <div className="bg-elevated border-hairline space-y-2 rounded-2xl border p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-primary truncate text-sm font-semibold tracking-[-0.015em]">
                {receipt.subject}
              </span>
              <span className="text-secondary inline-flex shrink-0 items-center gap-1 text-xs font-medium tabular-nums">
                <Clock className="h-3 w-3" /> {receipt.durationMinutes}m · +{receipt.awardedPts}{' '}
                pts
              </span>
            </div>
            <p className="text-secondary line-clamp-2 text-xs leading-[1.55]">
              &ldquo;{receipt.recapText}&rdquo;
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="bg-surface border-hairline text-primary inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tabular-nums">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                {challengerCount} challenger{challengerCount === 1 ? '' : 's'}
              </span>
              <span className="text-muted text-[11px] tabular-nums">{receipt.createdAtLabel}</span>
            </div>
          </div>

          <div className="space-y-4">
            {/* Clarification input */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="cap-clarify-note" className="text-secondary text-xs font-medium">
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
                placeholder="e.g. Knocked out problems 1–6 on p.142, whiteboard pic attached."
                className="bg-elevated border-hairline text-primary placeholder:text-muted w-full resize-none rounded-xl border px-3.5 py-2.5 text-sm leading-[1.55] transition duration-150 ease-out focus:border-[#0095f6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/35"
              />
            </div>

            {/* Optional proof photo */}
            <div>
              <span className="text-secondary mb-1.5 block text-xs font-medium">
                Or drop a proof photo (optional)
              </span>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                onChange={handleFileChange}
                className="hidden"
              />

              {safePhotoUrl ? (
                <div className="border-hairline bg-elevated relative overflow-hidden rounded-xl border">
                  <img
                    src={safePhotoUrl}
                    alt="Proof preview"
                    className="max-h-48 w-full object-cover"
                  />
                  <div className="border-hairline flex items-center justify-between gap-2 border-t px-4 py-2.5">
                    <div className="min-w-0">
                      <span className="text-primary block truncate text-xs font-medium">
                        {fileName ?? 'Proof photo ready'}
                      </span>
                      {photoMeta && (
                        <span className="text-secondary text-[11px] font-medium tabular-nums">
                          Compressed · {photoMeta}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleRemovePhoto}
                      className="text-secondary hover:bg-surface hover:text-primary inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50"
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
                  className="border-hairline bg-elevated text-secondary hover:text-primary flex w-full items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-4 text-sm font-medium transition duration-150 ease-out hover:border-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 disabled:opacity-60 dark:hover:border-zinc-600"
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

            <p className="text-muted text-xs leading-[1.55]">
              Friendly accountability only — clearing a Cap? posts your reply to the receipt
              thread and locks in full trust with the squad.
            </p>
          </div>

          {/* Actions */}
          <div className="border-hairline flex items-center justify-end gap-2 border-t pt-4">
            <button
              type="button"
              onClick={onClose}
              className="border-hairline text-secondary hover:bg-elevated hover:text-primary rounded-xl border px-4 py-2.5 text-sm font-semibold transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50"
            >
              Not now
            </button>
            <button
              type="submit"
              disabled={!canSubmit || compressing}
              className="ig-btn-gradient inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition duration-150 ease-out hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <CheckCircle2 className="h-4 w-4" /> Clear Cap?
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
