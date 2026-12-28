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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-fade-up bg-surface border-hairline text-primary flex max-h-[90vh] w-full max-w-[440px] flex-col overflow-hidden rounded-2xl border shadow-2xl"
      >
        {/* Header */}
        <div className="border-hairline flex items-center justify-between border-b px-5 py-3.5">
          <h2 className="font-display text-base font-extrabold tracking-tight">Edit profile</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit profile modal"
            className="text-secondary hover:bg-elevated hover:text-primary flex h-8 w-8 items-center justify-center rounded-full transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form body */}
        <form id="edit-profile-form" onSubmit={handleSubmit} className="overflow-y-auto px-5 py-4">
          {/* Live avatar preview */}
          <div className="bg-elevated border-hairline flex items-center gap-3.5 rounded-2xl border p-3.5">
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
            <div className="min-w-0 flex-1">
              <p className="font-display truncate text-base font-extrabold leading-tight">
                {previewName}
              </p>
              <p className="text-secondary truncate text-xs">@{member.username}</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {AVATAR_GRADIENTS.map((grad, idx) => {
                  const selected = grad === avatarGradient;
                  return (
                    <button
                      key={grad}
                      type="button"
                      onClick={() => setAvatarGradient(grad)}
                      aria-label={`Select avatar theme ${idx + 1}`}
                      aria-pressed={selected}
                      className={`flex h-6 w-6 items-center justify-center rounded-full transition hover:scale-110 ${
                        selected
                          ? 'ring-2 ring-neutral-900 ring-offset-2 ring-offset-neutral-100 dark:ring-white dark:ring-offset-[#1e1e1e]'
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
          <div className="mt-4 space-y-3.5">
            <div>
              <label
                htmlFor="edit-display-name"
                className="text-secondary mb-1 block text-xs font-semibold"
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
                className="bg-elevated border-hairline text-primary placeholder:text-muted w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition focus:border-[#0095f6]"
              />
            </div>

            <div>
              <label
                htmlFor="edit-major"
                className="text-secondary mb-1 block text-xs font-semibold"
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
                className="bg-elevated border-hairline text-primary placeholder:text-muted w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition focus:border-[#0095f6]"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="edit-bio" className="text-secondary text-xs font-semibold">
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
                className="bg-elevated border-hairline text-primary placeholder:text-muted w-full resize-none rounded-xl border px-3.5 py-2.5 text-sm outline-none transition focus:border-[#0095f6]"
              />
            </div>
          </div>

          {/* Squad settings divider */}
          <div className="border-hairline mt-5 border-t pt-4">
            <div className="text-secondary mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider">
              <Users className="h-3.5 w-3.5" /> Squad settings
            </div>

            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="edit-squad-name"
                  className="text-secondary mb-1 block text-xs font-semibold"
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
                  className="bg-elevated border-hairline text-primary placeholder:text-muted w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition focus:border-[#0095f6]"
                />
              </div>

              <div>
                <span className="text-secondary mb-1.5 block text-xs font-semibold">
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
                        className={`rounded-xl border px-3 py-2 text-center transition ${
                          active
                            ? 'ig-btn-gradient border-transparent text-white shadow-sm'
                            : 'bg-elevated border-hairline text-primary hover:opacity-90'
                        }`}
                      >
                        <span className="font-display block text-sm font-extrabold leading-tight">
                          {opt.label}
                        </span>
                        <span
                          className={`block text-[10px] font-medium ${
                            active ? 'text-white/85' : 'text-muted'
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
          </div>
        </form>

        {/* Sticky footer actions */}
        <div className="border-hairline bg-surface flex shrink-0 items-center justify-end gap-2.5 border-t px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="border-hairline text-secondary hover:bg-elevated hover:text-primary rounded-xl border px-4 py-2 text-sm font-semibold transition"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="edit-profile-form"
            disabled={!canSave}
            className="ig-btn-gradient rounded-xl px-5 py-2 text-sm font-bold text-white shadow-sm transition hover:opacity-95 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Save changes
          </button>
        </div>
      </div>
    </div>
  );
}
