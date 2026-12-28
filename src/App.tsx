import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Home,
  Moon,
  Plus,
  PlusSquare,
  RotateCcw,
  Sun,
  Trophy,
  User,
} from 'lucide-react';
import type { Member, Receipt, TabKey } from './types';
import {
  INITIAL_ACTIVITIES,
  INITIAL_MEMBERS,
  INITIAL_RECEIPTS,
  INITIAL_SQUAD,
} from './data/seed';
import { calculateWeeklyLeaderboard } from './lib/scoring';
import {
  type AppMode,
  type AppState,
  clearLiveState,
  DEMO_STORAGE_KEY,
  getInitials,
  getTodayWeekdayIndex,
  LIVE_STORAGE_KEY,
  loadLiveState,
  MODE_STORAGE_KEY,
} from './lib/storage';
import { StoryTray } from './components/StoryTray';
import { StoryViewer } from './components/StoryViewer';
import { ReceiptCard } from './components/ReceiptCard';
import { LeaderboardView } from './components/LeaderboardView';
import { FocusStudio } from './components/FocusStudio';
import { ActivityView } from './components/ActivityView';
import { ProfileView } from './components/ProfileView';
import { RightRail } from './components/RightRail';
import { Avatar } from './components/Avatar';
import { VouchLogoMark, VouchWordmark } from './components/VouchLogo';
import { ConfettiBurst } from './components/ConfettiBurst';
import { LiveOnboarding } from './components/LiveOnboarding';
import { WrappedModal } from './components/WrappedModal';
import { EditProfileModal, type EditProfileUpdates } from './components/EditProfileModal';
import { CapResolveModal } from './components/CapResolveModal';
import { isSupabaseConfigured } from './lib/supabase';
import {
  addCommentRemote,
  fetchSquadStateRemote,
  publishReceiptRemote,
  signOutRemote,
  subscribeToSquad,
  toggleReactionRemote,
  updateProfileRemote,
  uploadProofPhotoRemote,
} from './lib/sync';

const THEME_KEY = 'vouch_theme';
const CLOUD_SQUAD_KEY = 'vouch_cloud_squad_id_v1';

function loadCloudSquadId(): string | null {
  try {
    return window.localStorage.getItem(CLOUD_SQUAD_KEY);
  } catch {
    return null;
  }
}

function readJoinCodeFromUrl(): string | null {
  try {
    const raw = new URLSearchParams(window.location.search).get('join');
    const cleaned = raw?.trim().toUpperCase() ?? '';
    return cleaned.length > 0 ? cleaned : null;
  } catch {
    return null;
  }
}

function isQuotaError(err: unknown): boolean {
  if (!(err instanceof DOMException)) return false;
  return (
    err.name === 'QuotaExceededError' ||
    err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    err.code === 22 ||
    err.code === 1014
  );
}

function loadDemoState(): AppState {
  try {
    const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppState;
      if (parsed?.members?.length && parsed?.receipts && parsed?.squad) {
        return parsed;
      }
    }
  } catch {
    // Fallback to seed data
  }
  return {
    squad: INITIAL_SQUAD,
    members: INITIAL_MEMBERS,
    receipts: INITIAL_RECEIPTS,
    activities: INITIAL_ACTIVITIES,
    viewedStoryIds: [],
  };
}

function loadInitialMode(hasJoinInvite: boolean): AppMode {
  if (hasJoinInvite && !loadLiveState()) {
    return 'live';
  }
  try {
    const saved = window.localStorage.getItem(MODE_STORAGE_KEY);
    if (saved === 'live' || saved === 'demo') return saved;
  } catch {
    // Ignore storage failures
  }
  return 'demo';
}

export default function App() {
  const [inviteJoinCode, setInviteJoinCode] = useState<string | null>(() => readJoinCodeFromUrl());
  const [mode, setMode] = useState<AppMode>(() => loadInitialMode(Boolean(readJoinCodeFromUrl())));
  const [demoState, setDemoState] = useState<AppState>(() => loadDemoState());
  const [liveState, setLiveState] = useState<AppState | null>(() => loadLiveState());
  const [cloudSquadId, setCloudSquadId] = useState<string | null>(() => loadCloudSquadId());

  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [storyMemberId, setStoryMemberId] = useState<string | null>(null);
  const [showWrapped, setShowWrapped] = useState(false);
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [resolvingReceipt, setResolvingReceipt] = useState<Receipt | null>(null);
  const [coopPartnerId, setCoopPartnerId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);
  const quotaWarnedRef = useRef(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(THEME_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((curr) => (curr === message ? null : curr));
    }, 2800);
  };

  const persistStateSafely = (key: string, payload: AppState) => {
    try {
      window.localStorage.setItem(key, JSON.stringify(payload));
      quotaWarnedRef.current = false;
    } catch (err) {
      if (!quotaWarnedRef.current) {
        quotaWarnedRef.current = true;
        showToast(
          isQuotaError(err)
            ? 'Storage full — delete old photos or connect Supabase for cloud sync.'
            : 'Could not save locally — check browser storage settings.'
        );
      }
    }
  };

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      window.localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage failures
    }
  }, [darkMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem(MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore storage failures
    }
  }, [mode]);

  useEffect(() => {
    persistStateSafely(DEMO_STORAGE_KEY, demoState);
  }, [demoState]);

  useEffect(() => {
    if (liveState) persistStateSafely(LIVE_STORAGE_KEY, liveState);
  }, [liveState]);

  // Keep Live Mode synced in real time when connected to Supabase
  useEffect(() => {
    if (mode !== 'live' || !cloudSquadId || !isSupabaseConfigured()) return;
    let cancelled = false;
    let timer: number | undefined;

    const refresh = async () => {
      const res = await fetchSquadStateRemote(cloudSquadId);
      if (!cancelled && res.data) {
        setLiveState(res.data);
      }
    };

    void refresh();
    const unsubscribe = subscribeToSquad(cloudSquadId, () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void refresh();
      }, 350);
    });

    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
      unsubscribe();
    };
  }, [mode, cloudSquadId]);

  const switchMode = (nextMode: AppMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setStoryMemberId(null);
    setActiveTab('home');
    showToast(
      nextMode === 'live'
        ? 'Switched to Live Mode (real timers, no demo data).'
        : 'Switched to Demo Mode (sample squad loaded).'
    );
  };

  const state: AppState = mode === 'live' && liveState ? liveState : demoState;
  const daysElapsed = mode === 'live' ? getTodayWeekdayIndex() + 1 : 5;

  const leaderboardEntries = useMemo(
    () => calculateWeeklyLeaderboard(state.members, daysElapsed),
    [state.members, daysElapsed]
  );

  // Show onboarding when in Live Mode with no created workspace yet
  if (mode === 'live' && !liveState) {
    return (
      <LiveOnboarding
        initialJoinCode={inviteJoinCode}
        onComplete={(initial, isCloudSynced) => {
          setLiveState(initial);
          persistStateSafely(LIVE_STORAGE_KEY, initial);
          if (isCloudSynced) {
            setCloudSquadId(initial.squad.id);
            try {
              window.localStorage.setItem(CLOUD_SQUAD_KEY, initial.squad.id);
            } catch {
              // Ignore storage errors
            }
          } else {
            setCloudSquadId(null);
            try {
              window.localStorage.removeItem(CLOUD_SQUAD_KEY);
            } catch {
              // Ignore storage errors
            }
          }
          if (inviteJoinCode) {
            setInviteJoinCode(null);
            try {
              const url = new URL(window.location.href);
              url.searchParams.delete('join');
              window.history.replaceState({}, '', url.pathname + url.search + url.hash);
            } catch {
              // Ignore history errors
            }
          }
          setActiveTab('home');
          setShowConfetti(true);
          window.setTimeout(() => setShowConfetti(false), 1100);
          showToast(
            isCloudSynced
              ? `Synced to cloud! Share ${initial.squad.inviteCode} to invite friends.`
              : `Welcome, ${initial.members[0].displayName}! Share ${initial.squad.inviteCode} to invite friends.`
          );
        }}
        onSwitchToDemo={() => switchMode('demo')}
      />
    );
  }

  const updateState = (updater: (prev: AppState) => AppState) => {
    if (mode === 'live') {
      setLiveState((prev) => (prev ? updater(prev) : prev));
    } else {
      setDemoState(updater);
    }
  };

  const membersById: Record<string, Member> = {};
  for (const m of state.members) membersById[m.id] = m;

  const currentUser = state.members.find((m) => m.isCurrentUser) ?? state.members[0];
  const liveSquadmates = state.members.filter((m) => m.isLive && !m.isCurrentUser);
  const currentUserEntry = leaderboardEntries.find((e) => e.member.id === currentUser.id);

  const openStory = (memberId: string) => {
    setStoryMemberId(memberId);
    updateState((prev) => ({
      ...prev,
      viewedStoryIds: prev.viewedStoryIds.includes(memberId)
        ? prev.viewedStoryIds
        : [...prev.viewedStoryIds, memberId],
    }));
  };

  const isCloudLive = mode === 'live' && Boolean(cloudSquadId) && isSupabaseConfigured();

  const handleToggleVouch = (receiptId: string) => {
    updateState((prev) => ({
      ...prev,
      receipts: prev.receipts.map((r) => {
        if (r.id !== receiptId) return r;
        const already = r.vouchIds.includes(currentUser.id);
        return {
          ...r,
          vouchIds: already
            ? r.vouchIds.filter((id) => id !== currentUser.id)
            : [...r.vouchIds, currentUser.id],
        };
      }),
    }));
    if (isCloudLive) {
      void toggleReactionRemote(receiptId, 'vouch').then((res) => {
        if (res.error) showToast(`Sync issue: ${res.error}`);
      });
    }
  };

  const handleToggleCap = (receiptId: string) => {
    const target = state.receipts.find((r) => r.id === receiptId);
    if (!target) return;
    const added = !target.capIds.includes(currentUser.id);
    updateState((prev) => ({
      ...prev,
      receipts: prev.receipts.map((r) => {
        if (r.id !== receiptId) return r;
        const already = r.capIds.includes(currentUser.id);
        return {
          ...r,
          capIds: already
            ? r.capIds.filter((id) => id !== currentUser.id)
            : [...r.capIds, currentUser.id],
        };
      }),
    }));
    showToast(added ? '🧢 Playful Cap? sent — asking for extra proof!' : 'Removed Cap? flag');
    if (isCloudLive) {
      void toggleReactionRemote(receiptId, 'cap').then((res) => {
        if (res.error) showToast(`Sync issue: ${res.error}`);
      });
    }
  };

  const handleToggleBookmark = (receiptId: string) => {
    updateState((prev) => ({
      ...prev,
      receipts: prev.receipts.map((r) =>
        r.id === receiptId ? { ...r, bookmarked: !r.bookmarked } : r
      ),
    }));
  };

  const handleAddComment = (receiptId: string, text: string) => {
    updateState((prev) => ({
      ...prev,
      receipts: prev.receipts.map((r) =>
        r.id === receiptId
          ? {
              ...r,
              comments: [
                ...r.comments,
                {
                  id: `c-${Date.now()}`,
                  authorId: currentUser.id,
                  text,
                  createdAt: 'now',
                },
              ],
            }
          : r
      ),
      activities: [
        {
          id: `a-${Date.now()}`,
          actorId: currentUser.id,
          type: 'comment',
          text: `commented: "${text}"`,
          timeLabel: 'now',
          bucket: 'Today',
          receiptId,
        },
        ...prev.activities,
      ],
    }));
    if (isCloudLive) {
      void addCommentRemote(receiptId, text).then((res) => {
        if (res.error) showToast(`Comment sync failed: ${res.error}`);
      });
    }
  };

  const handlePublishReceipt = (
    receipt: Receipt,
    durationMinutes: number,
    startedFastBonus: boolean
  ) => {
    const dayIdx = mode === 'live' ? getTodayWeekdayIndex() : 4;
    updateState((prev) => ({
      ...prev,
      receipts: [receipt, ...prev.receipts],
      members: prev.members.map((m) => {
        if (m.id !== currentUser.id) return m;
        const nextDaily = [...m.dailyHistory];
        const firstSessionToday = (nextDaily[dayIdx] ?? 0) === 0;
        nextDaily[dayIdx] = (nextDaily[dayIdx] ?? 0) + durationMinutes;
        return {
          ...m,
          todayRawMinutes: m.todayRawMinutes + durationMinutes,
          weekRawMinutes: m.weekRawMinutes + durationMinutes,
          weekCappedMinutes: m.weekCappedMinutes + receipt.billableMinutes,
          daysActiveThisWeek:
            firstSessionToday && mode === 'live'
              ? Math.min(7, m.daysActiveThisWeek + 1)
              : m.daysActiveThisWeek,
          streakDays: firstSessionToday && mode === 'live' ? m.streakDays + 1 : m.streakDays,
          weekBasePts: m.weekBasePts + Math.max(0, receipt.awardedPts - (startedFastBonus ? 30 : 0)),
          weekFlatBonusPts: m.weekFlatBonusPts + (startedFastBonus ? 30 : 0),
          sessionsCount: m.sessionsCount + 1,
          dailyHistory: nextDaily,
        };
      }),
      activities: [
        {
          id: `a-${Date.now()}`,
          actorId: currentUser.id,
          type: 'verified',
          text: `posted a ${receipt.subject} receipt (+${receipt.awardedPts} pts).`,
          timeLabel: 'now',
          bucket: 'Today',
          receiptId: receipt.id,
        },
        ...prev.activities,
      ],
    }));
    setActiveTab('home');
    setShowConfetti(true);
    window.setTimeout(() => setShowConfetti(false), 1100);
    showToast(`Vouch receipt posted! +${receipt.awardedPts} pts for your squad.`);

    if (isCloudLive && cloudSquadId) {
      void (async () => {
        let photoPath: string | undefined;
        if (receipt.visual.photoDataUrl) {
          try {
            const blob = await fetch(receipt.visual.photoDataUrl).then((r) => r.blob());
            const uploadRes = await uploadProofPhotoRemote(cloudSquadId, blob);
            if (uploadRes.data) photoPath = uploadRes.data.path;
          } catch {
            // Continue publishing receipt even if photo upload fails
          }
        }
        const pubRes = await publishReceiptRemote({
          squadId: cloudSquadId,
          receipt: {
            authorId: currentUser.id,
            subject: receipt.subject,
            goalText: receipt.goalText,
            recapText: receipt.recapText,
            durationMinutes: receipt.durationMinutes,
            billableMinutes: receipt.billableMinutes,
            wasCapped: receipt.wasCapped,
            awardedPts: receipt.awardedPts,
            proofType: receipt.proofType,
            verificationMultiplier: receipt.verificationMultiplier,
            aiFeedback: receipt.aiFeedback,
            startedFastBonus: receipt.startedFastBonus,
            coopVerified: receipt.coopVerified,
            coopPartner: receipt.coopPartner,
            visual: receipt.visual,
            photoPath,
          },
        });
        if (pubRes.error) {
          showToast(`Cloud sync failed: ${pubRes.error}`);
          return;
        }
        const refreshed = await fetchSquadStateRemote(cloudSquadId);
        if (refreshed.data) setLiveState(refreshed.data);
      })();
    }
  };

  const handleChangeDailyCap = (minutes: number) => {
    updateState((prev) => ({
      ...prev,
      squad: { ...prev.squad, dailyCapMinutes: minutes },
    }));
    showToast(`Daily healthy cap set to ${minutes / 60} hours.`);
  };

  const handleSaveProfile = (updates: EditProfileUpdates) => {
    updateState((prev) => ({
      ...prev,
      squad: {
        ...prev.squad,
        name: updates.squadName,
        dailyCapMinutes: updates.dailyCapMinutes,
      },
      members: prev.members.map((m) =>
        m.id === currentUser.id
          ? {
              ...m,
              displayName: updates.displayName,
              initials: getInitials(updates.displayName),
              major: updates.major,
              bio: updates.bio,
              avatarGradient: updates.avatarGradient,
            }
          : m
      ),
    }));
    setShowEditProfile(false);
    showToast('Profile & squad settings updated!');
    if (isCloudLive) {
      void updateProfileRemote({
        displayName: updates.displayName,
        major: updates.major,
        bio: updates.bio,
        avatarGradient: updates.avatarGradient,
      });
    }
  };

  const handleResolveCap = (receiptId: string, note: string, photoDataUrl?: string) => {
    const cleanNote = note.trim();
    updateState((prev) => ({
      ...prev,
      receipts: prev.receipts.map((r) => {
        if (r.id !== receiptId) return r;
        const nextComments = [
          ...r.comments,
          {
            id: `c-${Date.now()}`,
            authorId: currentUser.id,
            text: cleanNote
              ? `Resolved Cap?: ${cleanNote}`
              : 'Resolved Cap?: attached extra proof photo!',
            createdAt: 'now',
          },
        ];
        return {
          ...r,
          capIds: [],
          verificationMultiplier: 1.0,
          aiFeedback: 'Cap? resolved with extra proof — Verified (1.0×).',
          visual: photoDataUrl
            ? {
                ...r.visual,
                style: 'custom_photo',
                photoDataUrl,
              }
            : r.visual,
          comments: nextComments,
        };
      }),
      activities: [
        {
          id: `a-${Date.now()}`,
          actorId: currentUser.id,
          type: 'verified',
          text: cleanNote
            ? `resolved a Cap? challenge: "${cleanNote}"`
            : 'resolved a Cap? challenge with a proof photo.',
          timeLabel: 'now',
          bucket: 'Today',
          receiptId,
        },
        ...prev.activities,
      ],
    }));
    setResolvingReceipt(null);
    showToast('Cap? resolved — receipt verified (1.0×)!');
  };

  const handleJoinBlock = (member: Member) => {
    setCoopPartnerId(member.id);
    setStoryMemberId(null);
    setActiveTab('focus');
    showToast(`Tagged @${member.username} for Co-Op (+10% bonus ready)!`);
  };

  const handleCopyInvite = () => {
    const inviteUrl = `${window.location.origin}/?join=${state.squad.inviteCode}`;
    navigator.clipboard?.writeText(inviteUrl).catch(() => {});
    showToast(`Invite link copied! (${state.squad.inviteCode})`);
  };

  const handleResetCurrentMode = () => {
    if (mode === 'live') {
      if (isCloudLive) void signOutRemote();
      setCloudSquadId(null);
      try {
        window.localStorage.removeItem(CLOUD_SQUAD_KEY);
      } catch {
        // Ignore storage errors
      }
      clearLiveState();
      setLiveState(null);
      setActiveTab('home');
      showToast('Live workspace cleared — ready to set up fresh.');
    } else {
      window.localStorage.removeItem(DEMO_STORAGE_KEY);
      setDemoState({
        squad: INITIAL_SQUAD,
        members: INITIAL_MEMBERS,
        receipts: INITIAL_RECEIPTS,
        activities: INITIAL_ACTIVITIES,
        viewedStoryIds: [],
      });
      setActiveTab('home');
      showToast('Demo squad reset.');
    }
  };

  const navItems: { key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { key: 'home', label: 'Home', icon: Home },
    { key: 'leaderboard', label: 'Board', icon: Trophy },
    { key: 'focus', label: 'Focus', icon: PlusSquare },
    { key: 'activity', label: 'Activity', icon: Bell },
    { key: 'profile', label: 'Profile', icon: User },
  ];

  return (
    <div className="bg-canvas text-primary min-h-screen">
      {/* Desktop / Tablet Left Sidebar (Instagram Web shell) */}
      <aside className="bg-surface border-hairline fixed inset-y-0 left-0 z-30 hidden flex-col justify-between border-r px-3 py-6 md:flex md:w-[76px] lg:w-[232px] lg:px-4">
        <div className="space-y-6">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex items-center px-1.5 text-left transition active:scale-95"
          >
            <VouchWordmark markSize={34} showTagline hideTextClass="hidden lg:block" />
          </button>

          {/* Demo / Live Mode Switcher */}
          <div className="hidden lg:block">
            <div className="bg-elevated grid grid-cols-2 gap-1 rounded-xl p-1">
              <button
                type="button"
                onClick={() => switchMode('demo')}
                className={`rounded-lg py-1.5 text-[11px] font-bold transition ${
                  mode === 'demo'
                    ? 'bg-surface text-primary shadow-sm'
                    : 'text-muted hover:text-primary'
                }`}
              >
                Demo
              </button>
              <button
                type="button"
                onClick={() => switchMode('live')}
                className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-bold transition ${
                  mode === 'live'
                    ? 'bg-surface text-emerald-600 shadow-sm dark:text-emerald-400'
                    : 'text-muted hover:text-primary'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${mode === 'live' ? 'bg-emerald-500' : 'bg-current opacity-40'}`} />
                Live
              </button>
            </div>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`group flex w-full items-center justify-center gap-3.5 rounded-xl px-3 py-2.5 text-sm transition active:scale-[0.97] lg:justify-start ${
                    isActive
                      ? 'bg-elevated text-primary font-extrabold'
                      : 'text-secondary hover:bg-elevated hover:text-primary font-medium'
                  }`}
                >
                  <Icon
                    className={`h-6 w-6 shrink-0 transition-transform duration-150 ${
                      isActive ? 'scale-105 stroke-[2.5]' : 'stroke-[1.9] group-hover:scale-105'
                    }`}
                  />
                  <span className="hidden lg:inline">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-1">
          {/* Compact tablet mode toggle */}
          <button
            type="button"
            onClick={() => switchMode(mode === 'demo' ? 'live' : 'demo')}
            className="text-secondary hover:bg-elevated flex w-full items-center justify-center rounded-xl py-2 text-[10px] font-extrabold uppercase lg:hidden"
            title="Switch Demo / Live Mode"
          >
            {mode === 'live' ? 'LIVE' : 'DEMO'}
          </button>

          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            className="text-secondary hover:bg-elevated hover:text-primary flex w-full items-center justify-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold transition lg:justify-start"
          >
            {darkMode ? (
              <Sun className="h-5 w-5 transition-transform duration-300 hover:rotate-45" />
            ) : (
              <Moon className="h-5 w-5 transition-transform duration-300 hover:-rotate-12" />
            )}
            <span className="hidden lg:inline">{darkMode ? 'Light mode' : 'Dark mode'}</span>
          </button>
          <button
            type="button"
            onClick={handleResetCurrentMode}
            className="text-muted hover:bg-elevated hover:text-primary flex w-full items-center justify-center gap-3 rounded-xl px-3 py-2 text-xs font-medium transition lg:justify-start"
          >
            <RotateCcw className="h-4 w-4" />
            <span className="hidden lg:inline">
              {mode === 'live' ? 'Reset live profile' : 'Reset demo'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className="hover:bg-elevated mt-2 flex w-full items-center justify-center gap-2.5 rounded-xl p-2 transition lg:justify-start"
          >
            <Avatar member={currentUser} size="xs" ring="ig" />
            <span className="text-primary hidden truncate text-xs font-bold lg:inline">
              {currentUser.username}
            </span>
          </button>
        </div>
      </aside>

      {/* Mobile Sticky Top Header */}
      <header className="bg-surface/95 border-hairline sticky top-0 z-30 flex h-14 items-center justify-between border-b px-4 backdrop-blur-md md:hidden">
        <button
          type="button"
          onClick={() => setActiveTab('home')}
          className="transition active:scale-95"
        >
          <VouchWordmark markSize={28} />
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => switchMode(mode === 'demo' ? 'live' : 'demo')}
            className={`rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide transition ${
              mode === 'live'
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
            }`}
          >
            {mode === 'live' ? '● Live' : 'Demo'}
          </button>
          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            aria-label="Toggle dark mode"
            className="text-primary rounded-full p-1.5 hover:bg-elevated"
          >
            {darkMode ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="pb-20 md:pl-[76px] md:pb-10 lg:pl-[232px]">
        <div className="mx-auto flex max-w-[920px] items-start justify-center gap-8 px-0 pt-0 sm:px-4 sm:pt-6">
          {/* Center Column (Instagram Feed Width) */}
          <div className="w-full max-w-[540px] space-y-4">
            {activeTab === 'home' && (
              <>
                <StoryTray
                  members={state.members}
                  receipts={state.receipts}
                  viewedStoryIds={state.viewedStoryIds}
                  onOpenStory={openStory}
                  onStartFocus={() => setActiveTab('focus')}
                />

                {state.receipts.length === 0 ? (
                  <section className="bg-surface border-hairline flex flex-col items-center border-y px-6 py-12 text-center sm:rounded-xl sm:border animate-fade-up">
                    <VouchLogoMark size={56} />
                    <h2 className="font-display text-primary mt-4 text-lg font-extrabold">
                      Your feed is clean & ready
                    </h2>
                    <p className="text-secondary mt-1.5 max-w-xs text-xs leading-relaxed">
                      Finish your first honest focus block and drop a proof receipt — or share{' '}
                      <span className="font-mono font-bold text-[#0095f6]">
                        {state.squad.inviteCode}
                      </span>{' '}
                      with friends.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('focus')}
                      className="ig-btn-gradient mt-5 inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-extrabold text-white shadow-sm transition hover:opacity-95 active:scale-95"
                    >
                      <Plus className="h-4 w-4 stroke-[3]" />
                      Start First Focus Block
                    </button>
                  </section>
                ) : (
                  <div className="space-y-4">
                    {state.receipts.map((receipt) => {
                      const author = membersById[receipt.authorId];
                      if (!author) return null;
                      return (
                        <ReceiptCard
                          key={receipt.id}
                          receipt={receipt}
                          author={author}
                          membersById={membersById}
                          currentUserId={currentUser.id}
                          onToggleVouch={handleToggleVouch}
                          onToggleCap={handleToggleCap}
                          onToggleBookmark={handleToggleBookmark}
                          onAddComment={handleAddComment}
                          onOpenStory={openStory}
                          onResolveCap={(r) => setResolvingReceipt(r)}
                        />
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {activeTab === 'leaderboard' && (
              <LeaderboardView
                squad={state.squad}
                entries={leaderboardEntries}
                onChangeDailyCap={handleChangeDailyCap}
                onCopyInvite={handleCopyInvite}
                onOpenStory={openStory}
                onOpenWrapped={() => setShowWrapped(true)}
              />
            )}

            {activeTab === 'focus' && (
              <FocusStudio
                currentUser={currentUser}
                squad={state.squad}
                liveSquadmates={liveSquadmates}
                isDemoMode={mode === 'demo'}
                preferredPartnerId={coopPartnerId}
                onClearPreferredPartner={() => setCoopPartnerId(null)}
                onToast={showToast}
                onPublishReceipt={handlePublishReceipt}
              />
            )}

            {activeTab === 'activity' && (
              <ActivityView
                activities={state.activities}
                membersById={membersById}
                squad={state.squad}
                memberCount={state.members.length}
                onCopyInvite={handleCopyInvite}
                onJumpToFeed={() => setActiveTab('home')}
              />
            )}

            {activeTab === 'profile' && (
              <ProfileView
                member={currentUser}
                entry={currentUserEntry}
                squad={state.squad}
                receipts={state.receipts}
                onStartFocus={() => setActiveTab('focus')}
                onEditProfile={() => setShowEditProfile(true)}
                onCopyInvite={handleCopyInvite}
              />
            )}
          </div>

          {/* Right Sidebar Rail on XL Screens */}
          <RightRail
            mode={mode}
            currentUser={currentUser}
            squad={state.squad}
            entries={leaderboardEntries}
            onOpenLeaderboard={() => setActiveTab('leaderboard')}
            onOpenProfile={() => setActiveTab('profile')}
            onOpenStory={openStory}
            onStartFocus={() => setActiveTab('focus')}
            onJoinBlock={handleJoinBlock}
          />
        </div>
      </main>

      {/* Mobile Bottom Tab Bar (Instagram Mobile Style) */}
      <nav className="bg-surface/95 border-hairline fixed inset-x-0 bottom-0 z-30 flex h-14 items-center justify-around border-t backdrop-blur-md md:hidden">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setActiveTab(item.key)}
              aria-label={item.label}
              className={`flex h-full flex-1 items-center justify-center transition active:scale-90 ${
                isActive ? 'text-primary' : 'text-muted'
              }`}
            >
              {item.key === 'profile' ? (
                <Avatar member={currentUser} size="xs" ring={isActive ? 'ig' : 'none'} />
              ) : (
                <Icon className={`h-6 w-6 ${isActive ? 'stroke-[2.5]' : 'stroke-[1.9]'}`} />
              )}
            </button>
          );
        })}
      </nav>

      {/* Story Viewer Modal */}
      {storyMemberId && (
        <StoryViewer
          members={state.members}
          receipts={state.receipts}
          initialMemberId={storyMemberId}
          onClose={() => setStoryMemberId(null)}
          onSendReaction={(memberId, emoji, receiptId) => {
            const target = membersById[memberId];
            if (emoji === '🧢' && receiptId) {
              handleToggleCap(receiptId);
            } else {
              showToast(`Sent ${emoji} to ${target?.username ?? 'squadmate'}!`);
            }
          }}
          onSendReply={(receiptId, text) => {
            handleAddComment(receiptId, text);
            showToast('Reply posted to receipt!');
          }}
          onJoinBlock={handleJoinBlock}
        />
      )}

      {/* Weekly Wrapped Story Modal */}
      {showWrapped && (
        <WrappedModal
          squad={state.squad}
          entries={leaderboardEntries}
          receipts={state.receipts}
          onClose={() => setShowWrapped(false)}
          onCopySummary={() => showToast('Weekly Wrapped summary copied!')}
        />
      )}

      {/* Edit Profile & Squad Settings Modal */}
      {showEditProfile && (
        <EditProfileModal
          member={currentUser}
          squad={state.squad}
          onSave={handleSaveProfile}
          onClose={() => setShowEditProfile(false)}
        />
      )}

      {/* Closed Cap? Resolution Modal */}
      {resolvingReceipt && (
        <CapResolveModal
          receipt={resolvingReceipt}
          onResolve={handleResolveCap}
          onClose={() => setResolvingReceipt(null)}
        />
      )}

      {/* Subtle Toast Notification */}
      {toast && (
        <div className="animate-toast-in fixed bottom-18 left-1/2 z-50 rounded-full bg-neutral-900 px-4 py-2 text-xs font-bold text-white shadow-xl md:bottom-6 dark:bg-white dark:text-neutral-900">
          {toast}
        </div>
      )}

      {/* Celebratory Confetti Burst on Verified Receipt Post */}
      {showConfetti && <ConfettiBurst />}
    </div>
  );
}
