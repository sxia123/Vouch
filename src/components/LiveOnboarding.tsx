import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Cloud,
  HardDrive,
  Loader2,
  ShieldCheck,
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
import { VouchEmoji } from './VouchEmoji';

interface LiveOnboardingProps {
  onComplete: (initialState: AppState, isCloudSynced?: boolean) => void;
  onSwitchToDemo: () => void;
  initialJoinCode?: string | null;
}

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50';

const INPUT_CLASS =
  'bg-elevated border-hairline text-primary placeholder:text-muted w-full rounded-xl border px-3 py-2 text-sm transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50';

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
  const submitLockRef = useRef(false);

  useEffect(() => {
    if (!normalizedInvite) return;
    setJoinCode(normalizedInvite);
    setSquadAction('join');
  }, [normalizedInvite]);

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
    if (sanitizedUsername.length < 2) {
      setError('Pick a username of at least 2 letters, numbers, dots, or underscores.');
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
    if (submitLockRef.current) return;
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
      submitLockRef.current = true;
      setSubmitting(true);
      completeLocally();
      return;
    }

    submitLockRef.current = true;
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
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-canvas flex min-h-screen flex-col items-center justify-center p-4">
      <div className="bg-surface border-hairline animate-fade-up w-full max-w-[440px] rounded-2xl border p-6 sm:p-8">
        {/* Header */}
        <div className="flex flex-col items-center text-center">
          <VouchLogoMark size={48} />
          <h1 className="font-display text-primary mt-4 text-2xl font-bold tracking-[-0.035em]">
            Welcome to Vouch
          </h1>
          <p className="text-secondary mt-2 text-xs leading-[1.55]">
            Live Mode · real timers, zero fake data,{' '}
            {supabaseStatus.configured ? 'ready for cloud sync.' : 'saved locally in your browser.'}
          </p>
          <div
            className="chip-stamp mt-4 inline-flex items-center gap-1.5"
            title={supabaseStatus.message}
          >
            {supabaseStatus.configured ? (
              <>
                <Cloud className="h-3 w-3 text-emerald-500" />
                <span className="text-primary">Cloud Sync Ready</span>
              </>
            ) : (
              <>
                <HardDrive className="text-muted h-3 w-3" />
                <span>Local Storage · see SUPABASE_SETUP.md</span>
              </>
            )}
          </div>
          {normalizedInvite && (
            <div className="bg-elevated border-hairline text-primary mt-4 w-full rounded-xl border px-4 py-2 text-xs leading-[1.55]">
              Invited to squad <span className="font-mono font-semibold">{normalizedInvite}</span> — finish setup to join.
            </div>
          )}
        </div>

        {/* Step dots */}
        <div className="mt-6 flex items-center justify-center gap-2">
          <span
            className={`h-1.5 rounded-full transition-all duration-200 ease-out ${
              step === 'profile' ? 'bg-zinc-900 w-8 dark:bg-zinc-100' : 'bg-elevated w-4'
            }`}
          />
          <span
            className={`h-1.5 rounded-full transition-all duration-200 ease-out ${
              step === 'squad' ? 'bg-zinc-900 w-8 dark:bg-zinc-100' : 'bg-elevated w-4'
            }`}
          />
        </div>

        {step === 'profile' ? (
          <form onSubmit={handleProfileNext} className="mt-6 space-y-4">
            {/* Avatar preview + swatch picker */}
            <div className="flex flex-col items-center gap-4 pb-2">
              <div className="story-ring-ig rounded-full p-[3px]">
                <div
                  className="flex h-16 w-16 items-center justify-center rounded-full text-xl font-bold text-white ring-2 ring-white dark:ring-[#111113]"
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
                    className={`flex h-6 w-6 items-center justify-center rounded-full transition duration-150 ease-out hover:scale-110 ${FOCUS_RING} ${
                      avatarGradient === grad
                        ? 'ring-2 ring-zinc-900 ring-offset-2 ring-offset-[var(--bg-surface)] dark:ring-zinc-100'
                        : ''
                    }`}
                    style={{ background: grad }}
                  >
                    {avatarGradient === grad && <Check className="h-3 w-3 stroke-[3] text-white" />}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="onboarding-display-name"
                  className="text-secondary mb-1.5 block text-xs font-medium"
                >
                  Name
                </label>
                <input
                  id="onboarding-display-name"
                  type="text"
                  maxLength={60}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Alex Rivera"
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label
                  htmlFor="onboarding-username"
                  className="text-secondary mb-1.5 block text-xs font-medium"
                >
                  @username
                </label>
                <input
                  id="onboarding-username"
                  type="text"
                  maxLength={40}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="alex.studies"
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="onboarding-major"
                className="text-secondary mb-1.5 block text-xs font-medium"
              >
                Major / Goal <span className="text-muted font-normal">(optional)</span>
              </label>
              <input
                id="onboarding-major"
                type="text"
                maxLength={80}
                value={major}
                onChange={(e) => setMajor(e.target.value)}
                placeholder="e.g., Biology · MCAT Prep"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label
                htmlFor="onboarding-bio"
                className="text-secondary mb-1.5 block text-xs font-medium"
              >
                Bio <span className="text-muted font-normal">(optional)</span>
              </label>
              <input
                id="onboarding-bio"
                type="text"
                maxLength={240}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Short motto for your squad profile"
                className={INPUT_CLASS}
              />
            </div>

            {error && <p className="text-xs font-medium text-rose-500">{error}</p>}

            <button
              type="submit"
              className="btn-primary w-full py-2.5 text-sm"
            >
              Continue to Squad <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        ) : (
          <form onSubmit={handleFinish} className="mt-6 space-y-4">
            <div className="bg-elevated border-hairline grid grid-cols-2 gap-1 rounded-xl border p-1">
              <button
                type="button"
                onClick={() => {
                  setSquadAction('create');
                  setError(null);
                  setAllowLocalFallback(false);
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition duration-150 ease-out ${FOCUS_RING} ${
                  squadAction === 'create'
                    ? 'bg-surface border-hairline text-primary border'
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
                  setAllowLocalFallback(false);
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition duration-150 ease-out ${FOCUS_RING} ${
                  squadAction === 'join'
                    ? 'bg-surface border-hairline text-primary border'
                    : 'text-secondary hover:text-primary'
                }`}
              >
                Join by Code
              </button>
            </div>

            {squadAction === 'create' ? (
              <>
                <div>
                  <label
                    htmlFor="onboarding-squad-name"
                    className="text-secondary mb-1.5 block text-xs font-medium"
                  >
                    Squad Name (up to 12 friends)
                  </label>
                  <input
                    id="onboarding-squad-name"
                    type="text"
                    maxLength={60}
                    value={squadName}
                    onChange={(e) => setSquadName(e.target.value)}
                    placeholder="e.g., Midterm Survivors"
                    className={`${INPUT_CLASS} py-2.5`}
                  />
                </div>

                <div>
                  <span
                    id="onboarding-cap-label"
                    className="text-secondary mb-2 flex items-center gap-1.5 text-xs font-medium"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                    Healthy Daily Cap
                  </span>
                  <div
                    role="group"
                    aria-labelledby="onboarding-cap-label"
                    className="grid grid-cols-3 gap-2"
                  >
                    {[360, 420, 480].map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        aria-pressed={dailyCapMinutes === mins}
                        onClick={() => setDailyCapMinutes(mins)}
                        className={`rounded-xl border py-2 font-mono text-xs font-semibold tabular-nums transition duration-150 ease-out ${FOCUS_RING} ${
                          dailyCapMinutes === mins
                            ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                            : 'border-hairline bg-elevated text-secondary hover:text-primary'
                        }`}
                      >
                        {mins / 60}h/day
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div>
                <label
                  htmlFor="onboarding-join-code"
                  className="text-secondary mb-1.5 block text-xs font-medium"
                >
                  Invite Code
                </label>
                <input
                  id="onboarding-join-code"
                  type="text"
                  maxLength={24}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="VOUCH-4K9M"
                  className={`${INPUT_CLASS} py-2.5 font-mono uppercase tabular-nums`}
                />
                <p className="text-muted mt-2 flex items-start gap-2 text-xs leading-[1.55]">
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
              <div className="space-y-2 rounded-xl border border-rose-500/25 bg-rose-500/10 p-4">
                <p className="text-xs font-medium leading-[1.55] text-rose-600 dark:text-rose-400">
                  {error}
                </p>
                {allowLocalFallback && (
                  <button
                    type="button"
                    onClick={completeLocally}
                    className={`text-primary rounded text-xs font-semibold underline transition duration-150 ease-out hover:opacity-80 ${FOCUS_RING}`}
                  >
                    Continue locally instead
                  </button>
                )}
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setStep('profile');
                  setError(null);
                  setAllowLocalFallback(false);
                }}
                className="btn-secondary px-4 py-2.5 text-xs"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="btn-primary flex-1 py-2.5 text-sm"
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
            className="btn-ghost text-secondary hover:text-primary px-3 py-1.5 text-xs font-medium"
          >
            <VouchEmoji name="spark" size={13} active />
            Preview with a sample squad in Demo Mode
          </button>
        </div>
      </div>
    </div>
  );
}
