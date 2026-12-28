import { useEffect, useState } from 'react';
import { Check, Users, X } from 'lucide-react';
import type { Member, SquadConfig } from '../types';
import { AVATAR_GRADIENTS, getInitials } from '../lib/storage';
import { Avatar } from './Avatar';

export interface EditProfileUpdates {
  displayName: string;
  major: string;
  bio: string;
  avatarGradient: string;
  squadName: string;
  dailyCapMinutes: number;
}

export interface EditProfileModalProps {
  member: Member;
  squad: SquadConfig;
  onSave: (updates: EditProfileUpdates) => void;
  onClose: () => void;
}

const CAP_OPTIONS = [
  { minutes: 360, label: '6h', hint: '360m / day' },
  { minutes: 420, label: '7h', hint: '420m / day' },
  { minutes: 480, label: '8h', hint: '480m / day' },
];

export function EditProfileModal({ member, squad, onSave, onClose }: EditProfileModalProps) {
  const [displayName, setDisplayName] = useState(member.displayName);
  const [major, setMajor] = useState(member.major);
  const [bio, setBio] = useState(member.bio);
  const [avatarGradient, setAvatarGradient] = useState(member.avatarGradient);
  const [squadName, setSquadName] = useState(squad.name);
  const [dailyCapMinutes, setDailyCapMinutes] = useState(squad.dailyCapMinutes);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const previewName = displayName.trim() || member.displayName;
  const canSave = displayName.trim().length > 0 && squadName.trim().length > 0;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSave) return;
    onSave({
      displayName: displayName.trim(),
      major: major.trim(),
      bio: bio.trim(),
      avatarGradient,
      squadName: squadName.trim(),
      dailyCapMinutes,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Edit profile and squad settings"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-fade-up bg-surface border-hairline text-primary flex max-h-[90vh] w-full max-w-[460px] flex-col overflow-hidden rounded-2xl border shadow-lg"
      >
        {/* Header */}
        <div className="border-hairline flex items-center justify-between border-b px-6 py-4">
          <h2 className="font-display text-base font-bold tracking-[-0.025em]">Edit profile</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit profile modal"
            className="text-secondary hover:bg-elevated hover:text-primary flex h-8 w-8 items-center justify-center rounded-full transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form body */}
        <form onSubmit={handleSubmit} className="space-y-6 overflow-y-auto p-6">
          {/* Live avatar preview */}
          <div className="bg-elevated border-hairline flex items-center gap-4 rounded-2xl border p-4">
            <Avatar
              member={{
                displayName: previewName,
                initials: getInitials(previewName),
                avatarGradient,
                isLive: member.isLive,
              }}
              size="lg"
              ring="ig"
            />
            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <p className="font-display truncate text-base font-bold leading-tight tracking-[-0.02em]">
                  {previewName}
                </p>
                <p className="text-secondary truncate text-xs">@{member.username}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {AVATAR_GRADIENTS.map((grad, idx) => {
                  const selected = grad === avatarGradient;
                  return (
                    <button
                      key={grad}
                      type="button"
                      onClick={() => setAvatarGradient(grad)}
                      aria-label={`Select avatar theme ${idx + 1}`}
                      aria-pressed={selected}
                      className={`flex h-6 w-6 items-center justify-center rounded-full transition duration-150 ease-out hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 ${
                        selected
                          ? 'ring-2 ring-zinc-900 ring-offset-2 ring-offset-[#f4f4f5] dark:ring-zinc-100 dark:ring-offset-[#18181b]'
                          : ''
                      }`}
                      style={{ background: grad }}
                    >
                      {selected && <Check className="h-3.5 w-3.5 text-white drop-shadow" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Profile fields */}
          <div className="space-y-4">
            <div>
              <label
                htmlFor="edit-display-name"
                className="text-secondary mb-1.5 block text-xs font-medium"
              >
                Display name
              </label>
              <input
                id="edit-display-name"
                type="text"
                maxLength={40}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your name"
                className="bg-elevated border-hairline text-primary placeholder:text-muted w-full rounded-xl border px-3.5 py-2.5 text-sm leading-[1.55] transition duration-150 ease-out focus:border-[#0095f6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/35"
              />
            </div>

            <div>
              <label
                htmlFor="edit-major"
                className="text-secondary mb-1.5 block text-xs font-medium"
              >
                Major / Focus track
              </label>
              <input
                id="edit-major"
                type="text"
                maxLength={60}
                value={major}
                onChange={(e) => setMajor(e.target.value)}
                placeholder="e.g. CS · Pre-Med · Architecture"
                className="bg-elevated border-hairline text-primary placeholder:text-muted w-full rounded-xl border px-3.5 py-2.5 text-sm leading-[1.55] transition duration-150 ease-out focus:border-[#0095f6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/35"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="edit-bio" className="text-secondary text-xs font-medium">
                  Bio
                </label>
                <span className="text-muted text-[11px] tabular-nums">{bio.length}/160</span>
              </div>
              <textarea
                id="edit-bio"
                rows={3}
                maxLength={160}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="What are you locking in on this semester?"
                className="bg-elevated border-hairline text-primary placeholder:text-muted w-full resize-none rounded-xl border px-3.5 py-2.5 text-sm leading-[1.55] transition duration-150 ease-out focus:border-[#0095f6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/35"
              />
            </div>
          </div>

          {/* Squad settings */}
          <div className="border-hairline space-y-4 border-t pt-6">
            <div className="text-secondary flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.06em]">
              <Users className="h-3.5 w-3.5" /> Squad settings
            </div>

            <div>
              <label
                htmlFor="edit-squad-name"
                className="text-secondary mb-1.5 block text-xs font-medium"
              >
                Squad name
              </label>
              <input
                id="edit-squad-name"
                type="text"
                maxLength={48}
                value={squadName}
                onChange={(e) => setSquadName(e.target.value)}
                placeholder="Squad name"
                className="bg-elevated border-hairline text-primary placeholder:text-muted w-full rounded-xl border px-3.5 py-2.5 text-sm leading-[1.55] transition duration-150 ease-out focus:border-[#0095f6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/35"
              />
            </div>

            <div>
              <span className="text-secondary mb-2 block text-xs font-medium">
                Daily billable cap
              </span>
              <div className="grid grid-cols-3 gap-2">
                {CAP_OPTIONS.map((opt) => {
                  const active = dailyCapMinutes === opt.minutes;
                  return (
                    <button
                      key={opt.minutes}
                      type="button"
                      onClick={() => setDailyCapMinutes(opt.minutes)}
                      aria-pressed={active}
                      className={`rounded-xl border px-3 py-2.5 text-center transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 ${
                        active
                          ? 'border-transparent bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                          : 'bg-elevated border-hairline text-primary hover:bg-zinc-200/70 dark:hover:bg-zinc-800/80'
                      }`}
                    >
                      <span className="font-display block text-sm font-bold leading-tight tabular-nums">
                        {opt.label}
                      </span>
                      <span
                        className={`mt-0.5 block text-[11px] font-medium tabular-nums ${
                          active ? 'text-white/75 dark:text-zinc-600' : 'text-muted'
                        }`}
                      >
                        {opt.hint}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Footer actions */}
          <div className="border-hairline flex items-center justify-end gap-2 border-t pt-4">
            <button
              type="button"
              onClick={onClose}
              className="border-hairline text-secondary hover:bg-elevated hover:text-primary rounded-xl border px-4 py-2.5 text-sm font-semibold transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSave}
              className="ig-btn-gradient rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition duration-150 ease-out hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Save changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
