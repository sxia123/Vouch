import { useState } from 'react';
import {
  ArrowRight,
  Check,
  Cloud,
  HardDrive,
  Loader2,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import type { Member, SquadConfig } from '../types';
import {
  AVATAR_GRADIENTS,
  type AppState,
  generateInviteCode,
  getInitials,
} from '../lib/storage';
import { getSupabaseStatus } from '../lib/supabase';
import {
  createSquadRemote,
  fetchSquadStateRemote,
  getCurrentUserId,
  joinSquadByCodeRemote,
  signInAnonymously,
  updateProfileRemote,
} from '../lib/sync';
import { VouchLogoMark } from './VouchLogo';

interface LiveOnboardingProps {
  onComplete: (initialState: AppState, isCloudSynced?: boolean) => void;
  onSwitchToDemo: () => void;
  initialJoinCode?: string | null;
}

export function LiveOnboarding({
  onComplete,
  onSwitchToDemo,
  initialJoinCode,
}: LiveOnboardingProps) {
  const normalizedInvite = initialJoinCode?.trim().toUpperCase() ?? '';
  const supabaseStatus = getSupabaseStatus();
  const [step, setStep] = useState<'profile' | 'squad'>('profile');

  // Profile fields
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [major, setMajor] = useState('');
  const [bio, setBio] = useState('');
  const [avatarGradient, setAvatarGradient] = useState(AVATAR_GRADIENTS[0]);

  // Squad fields
  const [squadAction, setSquadAction] = useState<'create' | 'join'>(
    normalizedInvite ? 'join' : 'create'
  );
  const [squadName, setSquadName] = useState('');
  const [dailyCapMinutes, setDailyCapMinutes] = useState(360);
  const [joinCode, setJoinCode] = useState(normalizedInvite);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [allowLocalFallback, setAllowLocalFallback] = useState(false);

  const sanitizedUsername = username
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._]/g, '');

  const handleProfileNext = (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setError('Enter your name to get started.');
      return;
    }
    if (!sanitizedUsername) {
      setError('Pick a short username (letters, numbers, dots, or underscores).');
      return;
    }
    setError(null);
    setStep('squad');
  };

  const completeLocally = () => {
    const userId = `u-${Date.now()}`;
    const me: Member = {
      id: userId,
      username: sanitizedUsername,
      displayName: displayName.trim(),
      initials: getInitials(displayName),
      avatarGradient,
      major: major.trim() || 'Student',
      bio: bio.trim() || 'Showing up daily. No-cap receipts only.',
      isCurrentUser: true,
      isLive: false,
      streakDays: 0,
      baselineMinutesPerDay: 60,
      todayRawMinutes: 0,
      weekRawMinutes: 0,
      weekCappedMinutes: 0,
      daysActiveThisWeek: 0,
      weekBasePts: 0,
      weekFlatBonusPts: 0,
      sessionsCount: 0,
      dailyHistory: [0, 0, 0, 0, 0, 0, 0],
    };

    const resolvedCode =
      squadAction === 'create'
        ? generateInviteCode()
        : joinCode.trim().toUpperCase();

    const squad: SquadConfig = {
      id: `sq-${Date.now()}`,
      name:
        squadAction === 'create'
          ? squadName.trim()
          : `Squad ${resolvedCode}`,
      inviteCode: resolvedCode,
      maxMembers: 12,
      dailyCapMinutes,
      weeklyCoopTargetPts: 1500,
    };

    onComplete(
      {
        squad,
        members: [me],
        receipts: [],
        activities: [
          {
            id: `a-${Date.now()}`,
            actorId: userId,
            type: 'join',
            text:
              squadAction === 'create'
                ? `created ${squad.name} (code ${squad.inviteCode}).`
                : `joined squad ${squad.inviteCode} locally.`,
            timeLabel: 'now',
            bucket: 'Today',
          },
        ],
        viewedStoryIds: [],
      },
      false
    );
  };

  const handleFinish = async (e: React.FormEvent) => {
    e.preventDefault();
    setAllowLocalFallback(false);

    if (squadAction === 'create' && !squadName.trim()) {
      setError('Give your squad a name.');
      return;
    }
    if (squadAction === 'join' && joinCode.trim().length < 4) {
      setError('Enter a valid invite code (e.g., VOUCH-4K9M).');
      return;
    }

    if (!supabaseStatus.configured) {
      completeLocally();
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      let userId = await getCurrentUserId();
      if (!userId) {
        const authRes = await signInAnonymously(displayName.trim());
        if (authRes.error || !authRes.data) {
          setError(
            `${authRes.error ?? 'Sign-in failed.'} Make sure Anonymous Sign-Ins are enabled in Supabase Auth.`
          );
          setAllowLocalFallback(true);
          return;
        }
        userId = authRes.data.userId;
      }

      const profRes = await updateProfileRemote({
        displayName: displayName.trim(),
        username: sanitizedUsername,
        major: major.trim() || 'Student',
        bio: bio.trim() || 'Showing up daily. No-cap receipts only.',
        avatarGradient,
      });
      if (profRes.error) {
        setError(`Profile sync failed: ${profRes.error}`);
        setAllowLocalFallback(true);
        return;
      }

      const squadRes =
        squadAction === 'create'
          ? await createSquadRemote({
              name: squadName.trim(),
              dailyCapMinutes,
              weeklyCoopTargetPts: 2400,
            })
          : await joinSquadByCodeRemote(joinCode.trim().toUpperCase());

      if (squadRes.error || !squadRes.data) {
        setError(squadRes.error ?? 'Could not connect to squad.');
        setAllowLocalFallback(true);
        return;
      }

      const stateRes = await fetchSquadStateRemote(squadRes.data.id, userId);
      if (stateRes.error || !stateRes.data) {
        setError(stateRes.error ?? 'Squad created, but failed to load feed.');
        setAllowLocalFallback(true);
        return;
      }

      onComplete(stateRes.data, true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-canvas flex min-h-screen flex-col items-center justify-center p-4">
      <div className="bg-surface border-hairline w-full max-w-[440px] rounded-2xl border p-6 shadow-sm sm:p-8 animate-fade-up">
        {/* Header */}
        <div className="flex flex-col items-center text-center">
          <VouchLogoMark size={52} />
          <h1 className="font-display text-primary mt-3 text-2xl font-extrabold tracking-tight">
            Welcome to Vouch
          </h1>
          <p className="text-secondary mt-1 text-xs">
            Live Mode · real timers, zero fake data,{' '}
            {supabaseStatus.configured ? 'ready for cloud sync.' : 'saved locally in your browser.'}
          </p>
          <div
            className={`mt-2.5 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
              supabaseStatus.configured
                ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-hairline bg-elevated text-secondary'
            }`}
            title={supabaseStatus.message}
          >
            {supabaseStatus.configured ? (
              <>
                <Cloud className="h-3 w-3 text-emerald-500" />
                <span>Cloud Sync Ready</span>
              </>
            ) : (
              <>
                <HardDrive className="h-3 w-3 text-muted" />
                <span>Local Storage · see SUPABASE_SETUP.md</span>
              </>
            )}
          </div>
          {normalizedInvite && (
            <div className="mt-3 w-full rounded-xl border border-[#0095f6]/25 bg-[#0095f6]/10 px-3 py-2 text-xs font-semibold text-[#0095f6]">
              Invited to squad <span className="font-mono font-extrabold">{normalizedInvite}</span> — finish setup to join!
            </div>
          )}
        </div>

        {/* Step dots */}
        <div className="mt-5 flex items-center justify-center gap-2">
          <span
            className={`h-1.5 rounded-full transition-all ${
              step === 'profile' ? 'ig-btn-gradient w-8' : 'bg-elevated w-4'
            }`}
          />
          <span
            className={`h-1.5 rounded-full transition-all ${
              step === 'squad' ? 'ig-btn-gradient w-8' : 'bg-elevated w-4'
            }`}
          />
        </div>

        {step === 'profile' ? (
          <form onSubmit={handleProfileNext} className="mt-6 space-y-4">
            {/* Avatar preview + swatch picker */}
            <div className="flex flex-col items-center gap-3">
              <div className="story-ring-ig rounded-full p-[3px]">
                <div
                  className="flex h-16 w-16 items-center justify-center rounded-full text-xl font-extrabold text-white ring-2 ring-white dark:ring-[#121212]"
                  style={{ background: avatarGradient }}
                >
                  {getInitials(displayName)}
                </div>
              </div>
              <div className="flex gap-2">
                {AVATAR_GRADIENTS.map((grad) => (
                  <button
                    key={grad}
                    type="button"
                    onClick={() => setAvatarGradient(grad)}
                    aria-label="Choose avatar color"
                    className={`flex h-6 w-6 items-center justify-center rounded-full transition hover:scale-110 ${
                      avatarGradient === grad ? 'ring-2 ring-[#0095f6] ring-offset-2 ring-offset-[var(--bg-surface)]' : ''
                    }`}
                    style={{ background: grad }}
                  >
                    {avatarGradient === grad && <Check className="h-3 w-3 text-white stroke-[3]" />}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-secondary mb-1 block text-[11px] font-bold">Name</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="bg-elevated border-hairline text-primary placeholder:text-muted w-full rounded-xl border px-3 py-2 text-sm outline-none focus:border-[#0095f6]"
                />
              </div>
              <div>
                <label className="text-secondary mb-1 block text-[11px] font-bold">@username</label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="alex.studies"
                  className="bg-elevated border-hairline text-primary placeholder:text-muted w-full rounded-xl border px-3 py-2 text-sm outline-none focus:border-[#0095f6]"
                />
              </div>
            </div>

            <div>
              <label className="text-secondary mb-1 block text-[11px] font-bold">
                Major / Goal <span className="text-muted font-normal">(optional)</span>
              </label>
              <input
                type="text"
                value={major}
                onChange={(e) => setMajor(e.target.value)}
                placeholder="e.g., Biology · MCAT Prep"
                className="bg-elevated border-hairline text-primary placeholder:text-muted w-full rounded-xl border px-3 py-2 text-sm outline-none focus:border-[#0095f6]"
              />
            </div>

            <div>
              <label className="text-secondary mb-1 block text-[11px] font-bold">
                Bio <span className="text-muted font-normal">(optional)</span>
              </label>
              <input
                type="text"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Short motto for your squad profile"
                className="bg-elevated border-hairline text-primary placeholder:text-muted w-full rounded-xl border px-3 py-2 text-sm outline-none focus:border-[#0095f6]"
              />
            </div>

            {error && <p className="text-xs font-semibold text-rose-500">{error}</p>}

            <button
              type="submit"
              className="ig-btn-gradient inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-extrabold text-white shadow-sm transition hover:opacity-95 active:scale-[0.99]"
            >
              Continue to Squad <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        ) : (
          <form onSubmit={handleFinish} className="mt-6 space-y-4">
            <div className="bg-elevated grid grid-cols-2 gap-1 rounded-xl p-1">
              <button
                type="button"
                onClick={() => {
                  setSquadAction('create');
                  setError(null);
                }}
                className={`rounded-lg py-2 text-xs font-bold transition ${
                  squadAction === 'create'
                    ? 'bg-surface text-primary shadow-sm'
                    : 'text-secondary hover:text-primary'
                }`}
              >
                Create Squad
              </button>
              <button
                type="button"
                onClick={() => {
                  setSquadAction('join');
                  setError(null);
                }}
                className={`rounded-lg py-2 text-xs font-bold transition ${
                  squadAction === 'join'
                    ? 'bg-surface text-primary shadow-sm'
                    : 'text-secondary hover:text-primary'
                }`}
              >
                Join by Code
              </button>
            </div>

            {squadAction === 'create' ? (
              <>
                <div>
                  <label className="text-secondary mb-1 block text-[11px] font-bold">
                    Squad Name (up to 12 friends)
                  </label>
                  <input
                    type="text"
                    value={squadName}
                    onChange={(e) => setSquadName(e.target.value)}
                    placeholder="e.g., Midterm Survivors"
                    className="bg-elevated border-hairline text-primary placeholder:text-muted w-full rounded-xl border px-3 py-2.5 text-sm outline-none focus:border-[#0095f6]"
                  />
                </div>

                <div>
                  <label className="text-secondary mb-1.5 flex items-center gap-1.5 text-[11px] font-bold">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                    Healthy Daily Cap
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[360, 420, 480].map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => setDailyCapMinutes(mins)}
                        className={`rounded-xl border py-2 text-xs font-bold transition ${
                          dailyCapMinutes === mins
                            ? 'border-[#0095f6] bg-[#0095f6]/10 text-[#0095f6]'
                            : 'border-hairline bg-elevated text-secondary'
                        }`}
                      >
                        {mins / 60} hrs/day
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div>
                <label className="text-secondary mb-1 block text-[11px] font-bold">
                  Invite Code
                </label>
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="VOUCH-4K9M"
                  className="bg-elevated border-hairline text-primary placeholder:text-muted w-full rounded-xl border px-3 py-2.5 text-sm font-mono uppercase outline-none focus:border-[#0095f6]"
                />
                <p className="text-muted mt-2 flex items-start gap-1.5 text-[11px]">
                  <Users className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    {supabaseStatus.configured
                      ? 'Supabase is configured — your squad code is ready for cloud sync.'
                      : 'Saves locally in this browser for now. Multi-device friend syncing activates once Supabase is connected.'}
                  </span>
                </p>
              </div>
            )}

            {error && (
              <div className="space-y-2 rounded-xl border border-rose-500/25 bg-rose-500/10 p-3">
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{error}</p>
                {allowLocalFallback && (
                  <button
                    type="button"
                    onClick={completeLocally}
                    className="text-primary text-xs font-bold underline hover:opacity-80"
                  >
                    Continue locally instead
                  </button>
                )}
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setStep('profile')}
                className="bg-elevated text-primary rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-50"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="ig-btn-gradient inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-extrabold text-white shadow-sm transition hover:opacity-95 active:scale-[0.99] disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>
                  {submitting
                    ? 'Syncing with Supabase...'
                    : squadAction === 'create'
                    ? 'Launch My Squad'
                    : 'Join Squad'}
                </span>
              </button>
            </div>
          </form>
        )}

        <div className="border-subtle mt-6 border-t pt-4 text-center">
          <button
            type="button"
            onClick={onSwitchToDemo}
            className="text-secondary hover:text-primary inline-flex items-center gap-1.5 text-xs font-semibold transition"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#0095f6]" />
            Want to preview with sample squad? Switch to Demo Mode
          </button>
        </div>
      </div>
    </div>
  );
}
