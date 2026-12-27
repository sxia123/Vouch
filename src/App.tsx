import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Home,
  Moon,
  PlusSquare,
  RotateCcw,
  Sun,
  Trophy,
  User,
} from 'lucide-react';
import type { ActivityItem, Member, Receipt, SquadConfig, TabKey } from './types';
import {
  INITIAL_ACTIVITIES,
  INITIAL_MEMBERS,
  INITIAL_RECEIPTS,
  INITIAL_SQUAD,
} from './data/seed';
import { calculateWeeklyLeaderboard } from './lib/scoring';
import { StoryTray } from './components/StoryTray';
import { StoryViewer } from './components/StoryViewer';
import { ReceiptCard } from './components/ReceiptCard';
import { LeaderboardView } from './components/LeaderboardView';
import { FocusStudio } from './components/FocusStudio';
import { ActivityView } from './components/ActivityView';
import { ProfileView } from './components/ProfileView';
import { RightRail } from './components/RightRail';
import { Avatar } from './components/Avatar';
import { VouchWordmark } from './components/VouchLogo';
import { ConfettiBurst } from './components/ConfettiBurst';

const STORAGE_KEY = 'vouch_demo_state_v1';
const THEME_KEY = 'vouch_theme';

interface PersistedState {
  squad: SquadConfig;
  members: Member[];
  receipts: Receipt[];
  activities: ActivityItem[];
  viewedStoryIds: string[];
}

function loadInitialState(): PersistedState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedState;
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

export default function App() {
  const [state, setState] = useState<PersistedState>(() => loadInitialState());
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [storyMemberId, setStoryMemberId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(THEME_KEY) === 'dark';
    } catch {
      return false;
    }
  });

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
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors (e.g. large uploaded images)
    }
  }, [state]);

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((curr) => (curr === message ? null : curr));
    }, 2400);
  };

  const membersById = useMemo(() => {
    const map: Record<string, Member> = {};
    for (const m of state.members) map[m.id] = m;
    return map;
  }, [state.members]);

  const currentUser = state.members.find((m) => m.isCurrentUser) ?? state.members[0];
  const liveSquadmates = state.members.filter((m) => m.isLive && !m.isCurrentUser);
  const leaderboardEntries = useMemo(
    () => calculateWeeklyLeaderboard(state.members, 5),
    [state.members]
  );
  const currentUserEntry = leaderboardEntries.find((e) => e.member.id === currentUser.id);

  const openStory = (memberId: string) => {
    setStoryMemberId(memberId);
    setState((prev) => ({
      ...prev,
      viewedStoryIds: prev.viewedStoryIds.includes(memberId)
        ? prev.viewedStoryIds
        : [...prev.viewedStoryIds, memberId],
    }));
  };

  const handleToggleVouch = (receiptId: string) => {
    setState((prev) => ({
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
  };

  const handleToggleCap = (receiptId: string) => {
    let added = false;
    setState((prev) => ({
      ...prev,
      receipts: prev.receipts.map((r) => {
        if (r.id !== receiptId) return r;
        const already = r.capIds.includes(currentUser.id);
        added = !already;
        return {
          ...r,
          capIds: already
            ? r.capIds.filter((id) => id !== currentUser.id)
            : [...r.capIds, currentUser.id],
        };
      }),
    }));
    showToast(added ? '🧢 Playful Cap? sent — asking for extra proof!' : 'Removed Cap? flag');
  };

  const handleToggleBookmark = (receiptId: string) => {
    setState((prev) => ({
      ...prev,
      receipts: prev.receipts.map((r) =>
        r.id === receiptId ? { ...r, bookmarked: !r.bookmarked } : r
      ),
    }));
  };

  const handleAddComment = (receiptId: string, text: string) => {
    setState((prev) => ({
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
  };

  const handlePublishReceipt = (
    receipt: Receipt,
    durationMinutes: number,
    startedFastBonus: boolean
  ) => {
    setState((prev) => ({
      ...prev,
      receipts: [receipt, ...prev.receipts],
      members: prev.members.map((m) => {
        if (m.id !== currentUser.id) return m;
        const nextDaily = [...m.dailyHistory];
        nextDaily[4] = (nextDaily[4] ?? 0) + durationMinutes;
        return {
          ...m,
          todayRawMinutes: m.todayRawMinutes + durationMinutes,
          weekRawMinutes: m.weekRawMinutes + durationMinutes,
          weekCappedMinutes: m.weekCappedMinutes + receipt.billableMinutes,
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
  };

  const handleChangeDailyCap = (minutes: number) => {
    setState((prev) => ({
      ...prev,
      squad: { ...prev.squad, dailyCapMinutes: minutes },
    }));
    showToast(`Daily healthy cap set to ${minutes / 60} hours.`);
  };

  const handleCopyInvite = () => {
    navigator.clipboard?.writeText(state.squad.inviteCode).catch(() => {});
    showToast(`Invite code ${state.squad.inviteCode} copied!`);
  };

  const handleResetDemo = () => {
    window.localStorage.removeItem(STORAGE_KEY);
    setState({
      squad: INITIAL_SQUAD,
      members: INITIAL_MEMBERS,
      receipts: INITIAL_RECEIPTS,
      activities: INITIAL_ACTIVITIES,
      viewedStoryIds: [],
    });
    setActiveTab('home');
    showToast('Demo squad reset.');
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
        <div className="space-y-8">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex items-center px-1.5 text-left transition active:scale-95"
          >
            <VouchWordmark markSize={34} showTagline hideTextClass="hidden lg:block" />
          </button>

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
            onClick={handleResetDemo}
            className="text-muted hover:bg-elevated hover:text-primary flex w-full items-center justify-center gap-3 rounded-xl px-3 py-2 text-xs font-medium transition lg:justify-start"
          >
            <RotateCcw className="h-4 w-4" />
            <span className="hidden lg:inline">Reset demo</span>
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
            onClick={() => setActiveTab('leaderboard')}
            className="bg-elevated text-primary rounded-full px-2.5 py-1 text-[11px] font-bold"
          >
            {Math.round(state.squad.dailyCapMinutes / 60)}h cap
          </button>
          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            aria-label="Toggle dark mode"
            className="text-primary rounded-full p-1.5 hover:bg-elevated"
          >
            {darkMode ? (
              <Sun className="h-5 w-5 transition-transform duration-300 hover:rotate-45" />
            ) : (
              <Moon className="h-5 w-5 transition-transform duration-300 hover:-rotate-12" />
            )}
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
                      />
                    );
                  })}
                </div>
              </>
            )}

            {activeTab === 'leaderboard' && (
              <LeaderboardView
                squad={state.squad}
                entries={leaderboardEntries}
                onChangeDailyCap={handleChangeDailyCap}
                onCopyInvite={handleCopyInvite}
                onOpenStory={openStory}
              />
            )}

            {activeTab === 'focus' && (
              <FocusStudio
                currentUser={currentUser}
                squad={state.squad}
                liveSquadmates={liveSquadmates}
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
                onCopyInvite={handleCopyInvite}
              />
            )}
          </div>

          {/* Right Sidebar Rail on XL Screens */}
          <RightRail
            currentUser={currentUser}
            squad={state.squad}
            entries={leaderboardEntries}
            onOpenLeaderboard={() => setActiveTab('leaderboard')}
            onOpenProfile={() => setActiveTab('profile')}
            onOpenStory={openStory}
            onStartFocus={() => setActiveTab('focus')}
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
              className={`flex h-full flex-1 items-center justify-center transition ${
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
