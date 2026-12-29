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
import {
  calculateSessionAward,
  calculateWeeklyLeaderboard,
  IGNITION_BONUS_PTS,
  IGNITION_MIN_MINUTES,
} from './lib/scoring';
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
  sanitizeAppState,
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
import { FeedSkeleton, LeaderboardSkeleton } from './components/Skeletons';
import { isSafePhotoUrl } from './lib/image';
import { isSupabaseConfigured } from './lib/supabase';
import {
  addCommentRemote,
  fetchSquadStateRemote,
  publishReceiptRemote,
  resolveCapRemote,
  signOutRemote,
  subscribeToSquad,
  toggleReactionRemote,
  updateProfileRemote,
  updateSquadRemote,
  uploadProofPhotoRemote,
} from './lib/sync';

const THEME_KEY = 'vouch_theme';
const CLOUD_SQUAD_KEY = 'vouch_cloud_squad_id_v1';
const APP_OPENED_AT_KEYS: Record<AppMode, string> = {
  demo: 'vouch_app_opened_at_demo_v1',
  live: 'vouch_app_opened_at_live_v1',
};
const BLOCK_PLANNED_AT_KEYS: Record<AppMode, string> = {
  demo: 'vouch_block_planned_at_demo_v1',
  live: 'vouch_block_planned_at_live_v1',
};

let localIdSeq = 0;

function makeLocalId(prefix: string): string {
  localIdSeq += 1;
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${localIdSeq}`;
}

function mergeLocalUiState(prev: AppState | null, next: AppState): AppState {
  if (!prev || prev.squad.id !== next.squad.id) return next;
  const bookmarkedIds = new Set(
    prev.receipts.filter((r) => r.bookmarked).map((r) => r.id)
  );
  const mergedViewed = Array.from(
    new Set([...next.viewedStoryIds, ...prev.viewedStoryIds])
  );
  return {
    ...next,
    viewedStoryIds: mergedViewed,
    receipts:
      bookmarkedIds.size > 0
        ? next.receipts.map((r) =>
            bookmarkedIds.has(r.id) ? { ...r, bookmarked: true } : r
          )
        : next.receipts,
  };
}

function loadOrInitAppOpenedAt(targetMode: AppMode): number {
  const now = Date.now();
  const key = APP_OPENED_AT_KEYS[targetMode];
  try {
    const raw = window.sessionStorage.getItem(key);
    if (raw) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed > 0 && parsed <= now) {
        return parsed;
      }
    }
    window.sessionStorage.setItem(key, String(now));
  } catch {
    // Ignore storage failures
  }
  return now;
}

function resetFastStartTimestamps(targetMode: AppMode): number {
  const now = Date.now();
  try {
    window.sessionStorage.setItem(APP_OPENED_AT_KEYS[targetMode], String(now));
    window.sessionStorage.removeItem(BLOCK_PLANNED_AT_KEYS[targetMode]);
  } catch {
    // Ignore storage failures
  }
  return now;
}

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

function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx < 0) return null;
    const header = dataUrl.slice(0, commaIdx);
    const mimeMatch = /^data:(image\/(?:jpeg|png|webp));base64$/i.exec(header);
    if (!mimeMatch) return null;
    const binary = window.atob(dataUrl.slice(commaIdx + 1));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mimeMatch[1].toLowerCase() });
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
      const sanitized = sanitizeAppState(JSON.parse(raw));
      if (sanitized && sanitized.members.length > 0) {
        return sanitized;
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
  const [appOpenedAtByMode, setAppOpenedAtByMode] = useState<Record<AppMode, number>>(() => ({
    demo: loadOrInitAppOpenedAt('demo'),
    live: loadOrInitAppOpenedAt('live'),
  }));
  const [demoState, setDemoState] = useState<AppState>(() => loadDemoState());
  const [liveState, setLiveState] = useState<AppState | null>(() => loadLiveState());
  const [cloudSquadId, setCloudSquadId] = useState<string | null>(() => loadCloudSquadId());

  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [storyMemberId, setStoryMemberId] = useState<string | null>(null);
  const [showWrapped, setShowWrapped] = useState(false);
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resolvingReceipt, setResolvingReceipt] = useState<Receipt | null>(null);
  const [coopPartnerId, setCoopPartnerId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);
  const [cloudLoading, setCloudLoading] = useState(false);
  const quotaWarnedRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);
  const confettiTimerRef = useRef<number | null>(null);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(THEME_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (confettiTimerRef.current !== null) window.clearTimeout(confettiTimerRef.current);
    };
  }, []);

  const showToast = (message: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast(message);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToast(null);
    }, 2800);
  };

  const triggerConfetti = () => {
    if (confettiTimerRef.current !== null) {
      window.clearTimeout(confettiTimerRef.current);
    }
    setShowConfetti(true);
    confettiTimerRef.current = window.setTimeout(() => {
      confettiTimerRef.current = null;
      setShowConfetti(false);
    }, 1100);
  };

  const clearTransientUi = () => {
    setStoryMemberId(null);
    setShowWrapped(false);
    setShowEditProfile(false);
    setShowResetConfirm(false);
    setResolvingReceipt(null);
    setCoopPartnerId(null);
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
    if (!showResetConfirm) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowResetConfirm(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showResetConfirm]);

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
    if (mode !== 'live' || !cloudSquadId || !isSupabaseConfigured()) {
      setCloudLoading(false);
      return;
    }
    let cancelled = false;
    let timer: number | undefined;
    let firstLoad = true;

    const refresh = async () => {
      if (firstLoad) {
        setCloudLoading(true);
      }
      try {
        const res = await fetchSquadStateRemote(cloudSquadId);
        if (cancelled) return;
        if (res.data) {
          const incoming = res.data;
          setLiveState((prev) => mergeLocalUiState(prev, incoming));
        } else if (res.error && firstLoad) {
          showToast(`Cloud sync unavailable: ${res.error}`);
        }
      } catch {
        if (!cancelled && firstLoad) {
          showToast('Could not reach Supabase — showing local copy.');
        }
      } finally {
        if (!cancelled && firstLoad) {
          firstLoad = false;
          setCloudLoading(false);
        }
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
      setCloudLoading(false);
      if (timer) window.clearTimeout(timer);
      unsubscribe();
    };
  }, [mode, cloudSquadId]);

  const switchMode = (nextMode: AppMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    clearTransientUi();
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

  // Close CapResolveModal cleanly if its receipt disappears (e.g. realtime sync / mode reset)
  useEffect(() => {
    if (!resolvingReceipt) return;
    if (!state.receipts.some((r) => r.id === resolvingReceipt.id)) {
      setResolvingReceipt(null);
    }
  }, [resolvingReceipt, state.receipts]);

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
          clearTransientUi();
          setActiveTab('home');
          triggerConfetti();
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
    const target = state.receipts.find((r) => r.id === receiptId);
    if (!target) return;
    const actorId = currentUser.id;
    const wasVouched = target.vouchIds.includes(actorId);
    updateState((prev) => ({
      ...prev,
      receipts: prev.receipts.map((r) => {
        if (r.id !== receiptId) return r;
        const already = r.vouchIds.includes(actorId);
        return {
          ...r,
          vouchIds: already
            ? r.vouchIds.filter((id) => id !== actorId)
            : [...r.vouchIds, actorId],
        };
      }),
    }));
    if (isCloudLive) {
      void toggleReactionRemote(receiptId, 'vouch').then((res) => {
        if (!res.error) return;
        updateState((prev) => ({
          ...prev,
          receipts: prev.receipts.map((r) => {
            if (r.id !== receiptId) return r;
            const hasNow = r.vouchIds.includes(actorId);
            if (wasVouched && !hasNow) {
              return { ...r, vouchIds: [...r.vouchIds, actorId] };
            }
            if (!wasVouched && hasNow) {
              return { ...r, vouchIds: r.vouchIds.filter((id) => id !== actorId) };
            }
            return r;
          }),
        }));
        showToast(`Sync issue: ${res.error}`);
      });
    }
  };

  const handleToggleCap = (receiptId: string) => {
    const target = state.receipts.find((r) => r.id === receiptId);
    if (!target) return;
    const actorId = currentUser.id;
    const wasCapped = target.capIds.includes(actorId);
    const added = !wasCapped;
    updateState((prev) => ({
      ...prev,
      receipts: prev.receipts.map((r) => {
        if (r.id !== receiptId) return r;
        const already = r.capIds.includes(actorId);
        return {
          ...r,
          capIds: already
            ? r.capIds.filter((id) => id !== actorId)
            : [...r.capIds, actorId],
        };
      }),
    }));
    showToast(added ? 'Playful Cap? sent — asking for extra proof!' : 'Removed Cap? flag');
    if (isCloudLive) {
      void toggleReactionRemote(receiptId, 'cap').then((res) => {
        if (!res.error) return;
        updateState((prev) => ({
          ...prev,
          receipts: prev.receipts.map((r) => {
            if (r.id !== receiptId) return r;
            const hasNow = r.capIds.includes(actorId);
            if (wasCapped && !hasNow) {
              return { ...r, capIds: [...r.capIds, actorId] };
            }
            if (!wasCapped && hasNow) {
              return { ...r, capIds: r.capIds.filter((id) => id !== actorId) };
            }
            return r;
          }),
        }));
        showToast(`Sync issue: ${res.error}`);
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
                  id: makeLocalId('c'),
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
          id: makeLocalId('a'),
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
    const safeMinutes = Math.max(0, Math.round(durationMinutes));
    const safeAwardedPts = Math.max(0, Math.round(receipt.awardedPts));
    // Base points equal billable minutes × multiplier; Ignition + Co-Op bonuses belong in flat bonus
    const effectiveBasePts = Math.min(
      safeAwardedPts,
      Math.round(receipt.billableMinutes * receipt.verificationMultiplier)
    );
    const canEarnIgnition =
      startedFastBonus &&
      receipt.billableMinutes > 0 &&
      receipt.durationMinutes >= IGNITION_MIN_MINUTES;
    const maxFlatBonus =
      receipt.billableMinutes > 0
        ? (canEarnIgnition
            ? Math.round(IGNITION_BONUS_PTS * receipt.verificationMultiplier)
            : 0) + (receipt.coopVerified ? Math.round(effectiveBasePts * 0.1) : 0)
        : 0;
    const effectiveFlatBonus = Math.min(
      maxFlatBonus,
      Math.max(0, safeAwardedPts - effectiveBasePts)
    );
    const effectiveAwardedPts = effectiveBasePts + effectiveFlatBonus;
    const safeReceipt: Receipt =
      effectiveAwardedPts === receipt.awardedPts && canEarnIgnition === receipt.startedFastBonus
        ? receipt
        : {
            ...receipt,
            awardedPts: effectiveAwardedPts,
            startedFastBonus: canEarnIgnition,
          };
    const dayIdx = mode === 'live' ? getTodayWeekdayIndex() : 4;
    updateState((prev) => ({
      ...prev,
      receipts: [safeReceipt, ...prev.receipts],
      members: prev.members.map((m) => {
        if (m.id !== currentUser.id) return m;
        const nextDaily = [...m.dailyHistory];
        const firstSessionToday = (nextDaily[dayIdx] ?? 0) === 0;
        nextDaily[dayIdx] = (nextDaily[dayIdx] ?? 0) + safeMinutes;
        return {
          ...m,
          todayRawMinutes: m.todayRawMinutes + safeMinutes,
          weekRawMinutes: m.weekRawMinutes + safeMinutes,
          weekCappedMinutes: m.weekCappedMinutes + receipt.billableMinutes,
          daysActiveThisWeek:
            firstSessionToday && mode === 'live'
              ? Math.min(7, m.daysActiveThisWeek + 1)
              : m.daysActiveThisWeek,
          streakDays: firstSessionToday && mode === 'live' ? m.streakDays + 1 : m.streakDays,
          weekBasePts: m.weekBasePts + effectiveBasePts,
          weekFlatBonusPts: m.weekFlatBonusPts + effectiveFlatBonus,
          sessionsCount: m.sessionsCount + 1,
          dailyHistory: nextDaily,
        };
      }),
      activities: [
        {
          id: makeLocalId('a'),
          actorId: currentUser.id,
          type: 'verified',
          text: `posted a ${safeReceipt.subject} receipt (+${effectiveAwardedPts} pts).`,
          timeLabel: 'now',
          bucket: 'Today',
          receiptId: safeReceipt.id,
        },
        ...prev.activities,
      ],
    }));
    setActiveTab('home');
    triggerConfetti();
    showToast(`Vouch receipt posted! +${effectiveAwardedPts} pts for your squad.`);

    if (isCloudLive && cloudSquadId) {
      void (async () => {
        let photoPath: string | undefined;
        if (receipt.visual.photoDataUrl?.startsWith('data:image/')) {
          const blob = dataUrlToBlob(receipt.visual.photoDataUrl);
          if (!blob) {
            showToast('Could not process proof photo — receipt kept locally and not synced.');
            return;
          }
          const uploadRes = await uploadProofPhotoRemote(cloudSquadId, blob);
          if (!uploadRes.data) {
            showToast(
              `Photo upload failed: ${uploadRes.error ?? 'Unknown error'} — receipt not synced to cloud.`
            );
            return;
          }
          photoPath = uploadRes.data.path;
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
            awardedPts: effectiveAwardedPts,
            basePts: effectiveBasePts,
            flatBonusPts: effectiveFlatBonus,
            proofType: receipt.proofType,
            verificationMultiplier: receipt.verificationMultiplier,
            aiFeedback: receipt.aiFeedback,
            startedFastBonus: canEarnIgnition,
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
        if (refreshed.data) {
          const incoming = refreshed.data;
          setLiveState((prev) => mergeLocalUiState(prev, incoming));
        }
      })();
    }
  };

  const handleChangeDailyCap = (minutes: number) => {
    if (minutes === state.squad.dailyCapMinutes) return;
    const prevCap = state.squad.dailyCapMinutes;
    const targetSquadId = cloudSquadId;
    updateState((prev) => ({
      ...prev,
      squad: { ...prev.squad, dailyCapMinutes: minutes },
    }));
    showToast(`Daily healthy cap set to ${minutes / 60} hours.`);
    if (isCloudLive && targetSquadId) {
      void (async () => {
        const res = await updateSquadRemote(targetSquadId, { dailyCapMinutes: minutes });
        if (res.error) {
          updateState((prev) =>
            prev.squad.id === targetSquadId
              ? { ...prev, squad: { ...prev.squad, dailyCapMinutes: prevCap } }
              : prev
          );
          showToast(`Cloud sync failed: ${res.error}`);
        }
      })();
    }
  };

  const handleSaveProfile = (updates: EditProfileUpdates) => {
    const actorId = currentUser.id;
    const prevMember = {
      displayName: currentUser.displayName,
      initials: currentUser.initials,
      major: currentUser.major,
      bio: currentUser.bio,
      avatarGradient: currentUser.avatarGradient,
    };
    const prevSquad = {
      name: state.squad.name,
      dailyCapMinutes: state.squad.dailyCapMinutes,
    };
    const targetSquadId = cloudSquadId;
    updateState((prev) => ({
      ...prev,
      squad: {
        ...prev.squad,
        name: updates.squadName,
        dailyCapMinutes: updates.dailyCapMinutes,
      },
      members: prev.members.map((m) =>
        m.id === actorId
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
      void (async () => {
        const [profileRes, squadRes] = await Promise.all([
          updateProfileRemote({
            displayName: updates.displayName,
            major: updates.major,
            bio: updates.bio,
            avatarGradient: updates.avatarGradient,
          }),
          targetSquadId
            ? updateSquadRemote(targetSquadId, {
                name: updates.squadName,
                dailyCapMinutes: updates.dailyCapMinutes,
              })
            : Promise.resolve({ data: null, error: null }),
        ]);
        if (profileRes.error || squadRes.error) {
          updateState((prev) => ({
            ...prev,
            squad:
              squadRes.error && prev.squad.id === targetSquadId
                ? { ...prev.squad, ...prevSquad }
                : prev.squad,
            members: profileRes.error
              ? prev.members.map((m) => (m.id === actorId ? { ...m, ...prevMember } : m))
              : prev.members,
          }));
          showToast(`Cloud sync failed: ${profileRes.error ?? squadRes.error}`);
        }
      })();
    }
  };

  const handleResolveCap = (receiptId: string, note: string, photoDataUrl?: string) => {
    if (!state.receipts.some((r) => r.id === receiptId)) {
      setResolvingReceipt(null);
      return;
    }
    const cleanNote = note.trim().slice(0, 500);
    const safePhoto =
      photoDataUrl && isSafePhotoUrl(photoDataUrl) ? photoDataUrl : undefined;
    if (!cleanNote && !safePhoto) {
      showToast('Add a quick note or photo to resolve this Cap? check.');
      return;
    }
    updateState((prev) => {
      const target = prev.receipts.find((r) => r.id === receiptId);
      if (!target) return prev;
      const oldAwarded = Math.max(0, Math.round(target.awardedPts));
      const oldBase = Math.min(
        oldAwarded,
        Math.round(target.billableMinutes * target.verificationMultiplier)
      );
      const oldFlat = Math.max(0, oldAwarded - oldBase);
      const nextProofType = safePhoto
        ? 'photo'
        : target.proofType === 'honor_only'
        ? 'ai_recap'
        : target.proofType;
      const nextAward = calculateSessionAward({
        durationMinutes: Math.max(1, target.durationMinutes),
        todayRawMinutesSoFar: 0,
        dailyCapMinutes: Math.max(0, target.billableMinutes),
        proofType: nextProofType,
        startedFastBonus: target.startedFastBonus,
        coopVerified: target.coopVerified,
      });
      const newBase = nextAward.basePts;
      const newFlat = nextAward.ignitionBonusPts + nextAward.coopBonusPts;
      const baseDelta = newBase - oldBase;
      const flatDelta = newFlat - oldFlat;

      return {
        ...prev,
        receipts: prev.receipts.map((r) => {
          if (r.id !== receiptId) return r;
          const nextComments = [
            ...r.comments,
            {
              id: makeLocalId('c'),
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
            proofType: nextProofType,
            verificationMultiplier: 1.0,
            awardedPts: nextAward.totalAwardedPts,
            aiFeedback: 'Cap? resolved with extra proof — Verified (1.0×).',
            visual: safePhoto
              ? {
                  ...r.visual,
                  style: 'custom_photo',
                  photoDataUrl: safePhoto,
                }
              : r.visual,
            comments: nextComments,
          };
        }),
        members:
          baseDelta !== 0 || flatDelta !== 0
            ? prev.members.map((m) =>
                m.id === target.authorId
                  ? {
                      ...m,
                      weekBasePts: Math.max(0, m.weekBasePts + baseDelta),
                      weekFlatBonusPts: Math.max(0, m.weekFlatBonusPts + flatDelta),
                    }
                  : m
              )
            : prev.members,
        activities: [
          {
            id: makeLocalId('a'),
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
      };
    });
    setResolvingReceipt(null);
    showToast('Cap? resolved — receipt verified (1.0×)!');

    if (isCloudLive && cloudSquadId) {
      void (async () => {
        let uploadedPhotoPath: string | undefined;
        if (safePhoto && safePhoto.startsWith('data:image/')) {
          const blob = dataUrlToBlob(safePhoto);
          if (!blob) {
            showToast('Could not process proof photo — Cap? resolution not synced.');
            return;
          }
          const uploadRes = await uploadProofPhotoRemote(cloudSquadId, blob, receiptId);
          if (!uploadRes.data) {
            showToast(
              `Photo upload failed: ${uploadRes.error ?? 'Unknown error'} — Cap? resolution not synced.`
            );
            return;
          }
          uploadedPhotoPath = uploadRes.data.path;
        }

        const resolveRes = await resolveCapRemote(receiptId, cleanNote, uploadedPhotoPath);
        if (resolveRes.error) {
          showToast(`Cloud sync failed: ${resolveRes.error}`);
          return;
        }
        const refreshed = await fetchSquadStateRemote(cloudSquadId);
        if (refreshed.data) {
          const incoming = refreshed.data;
          setLiveState((prev) => mergeLocalUiState(prev, incoming));
        }
      })();
    }
  };

  const handleJoinBlock = (member: Member) => {
    setCoopPartnerId(member.id);
    setStoryMemberId(null);
    setActiveTab('focus');
    showToast(`Tagged @${member.username} for Co-Op (+10% bonus ready)!`);
  };

  const handleCopyInvite = async (): Promise<boolean> => {
    const inviteUrl = `${window.location.origin}/?join=${state.squad.inviteCode}`;
    if (!navigator.clipboard?.writeText) {
      showToast(`Copy unavailable — share code manually: ${state.squad.inviteCode}`);
      return false;
    }
    try {
      await navigator.clipboard.writeText(inviteUrl);
      showToast(`Invite link copied! (${state.squad.inviteCode})`);
      return true;
    } catch {
      showToast(`Copy failed — share code manually: ${state.squad.inviteCode}`);
      return false;
    }
  };

  const handleResetCurrentMode = () => {
    setShowResetConfirm(true);
  };

  const performResetCurrentMode = () => {
    clearTransientUi();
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
      const resetAt = resetFastStartTimestamps('live');
      setAppOpenedAtByMode((prev) => ({ ...prev, live: resetAt }));
      setActiveTab('home');
      showToast('Live workspace cleared — ready to set up fresh.');
    } else {
      try {
        window.localStorage.removeItem(DEMO_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      setDemoState({
        squad: INITIAL_SQUAD,
        members: INITIAL_MEMBERS,
        receipts: INITIAL_RECEIPTS,
        activities: INITIAL_ACTIVITIES,
        viewedStoryIds: [],
      });
      const resetAt = resetFastStartTimestamps('demo');
      setAppOpenedAtByMode((prev) => ({ ...prev, demo: resetAt }));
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
            aria-label="Vouch home"
            className="flex items-center rounded-xl px-1.5 py-1 text-left transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 active:scale-95"
          >
            <VouchWordmark markSize={34} showTagline hideTextClass="hidden lg:block" />
          </button>

          {/* Demo / Live Mode Switcher */}
          <div className="hidden lg:block">
            <div className="bg-elevated border-hairline grid grid-cols-2 gap-1 rounded-xl border p-1">
              <button
                type="button"
                onClick={() => switchMode('demo')}
                className={`rounded-lg py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.04em] transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 ${
                  mode === 'demo'
                    ? 'bg-surface text-primary border-hairline border'
                    : 'text-muted hover:text-primary border border-transparent'
                }`}
              >
                Demo
              </button>
              <button
                type="button"
                onClick={() => switchMode('live')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.04em] transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 ${
                  mode === 'live'
                    ? 'bg-surface text-primary border-hairline border'
                    : 'text-muted hover:text-primary border border-transparent'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    mode === 'live' ? 'bg-emerald-500' : 'bg-current opacity-35'
                  }`}
                />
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
                  aria-label={item.label}
                  aria-current={isActive ? 'page' : undefined}
                  className={`group flex w-full items-center justify-center gap-3.5 rounded-xl px-3 py-2.5 text-sm transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 active:scale-[0.98] lg:justify-start ${
                    isActive
                      ? 'bg-elevated text-primary font-bold'
                      : 'text-secondary hover:bg-elevated hover:text-primary font-medium'
                  }`}
                >
                  <Icon
                    className={`h-5 w-5 shrink-0 transition-transform duration-150 ease-out ${
                      isActive ? 'scale-105 stroke-[2.4]' : 'stroke-[1.8] group-hover:scale-105'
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
            aria-label={mode === 'live' ? 'Switch to Demo Mode' : 'Switch to Live Mode'}
            className="text-secondary hover:bg-elevated hover:text-primary flex w-full items-center justify-center rounded-xl py-2 text-[10px] font-bold uppercase tracking-wide transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 lg:hidden"
            title="Switch Demo / Live Mode"
          >
            {mode === 'live' ? 'LIVE' : 'DEMO'}
          </button>

          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className="text-secondary hover:bg-elevated hover:text-primary flex w-full items-center justify-center gap-3 rounded-xl px-3 py-2.5 text-xs font-medium transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 lg:justify-start"
          >
            {darkMode ? (
              <Sun className="h-4 w-4 transition-transform duration-150 ease-out" />
            ) : (
              <Moon className="h-4 w-4 transition-transform duration-150 ease-out" />
            )}
            <span className="hidden lg:inline">{darkMode ? 'Light mode' : 'Dark mode'}</span>
          </button>
          <button
            type="button"
            onClick={handleResetCurrentMode}
            aria-label={mode === 'live' ? 'Reset live profile' : 'Reset demo squad'}
            className="text-muted hover:bg-elevated hover:text-primary flex w-full items-center justify-center gap-3 rounded-xl px-3 py-2 text-xs font-medium transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 lg:justify-start"
          >
            <RotateCcw className="h-4 w-4" />
            <span className="hidden lg:inline">
              {mode === 'live' ? 'Reset live profile' : 'Reset demo'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            aria-label="Open profile"
            className="hover:bg-elevated mt-2 flex w-full items-center justify-center gap-2.5 rounded-xl p-2 transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 lg:justify-start"
          >
            <Avatar member={currentUser} size="xs" ring="ig" />
            <span className="text-primary hidden truncate text-xs font-semibold lg:inline">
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
          className="rounded-lg transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 active:scale-95"
        >
          <VouchWordmark markSize={28} />
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => switchMode(mode === 'demo' ? 'live' : 'demo')}
            className={`chip-stamp uppercase ${
              mode === 'live'
                ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                : ''
            }`}
          >
            {mode === 'live' && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />}
            {mode === 'live' ? 'Live' : 'Demo'}
          </button>
          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            aria-label="Toggle dark mode"
            className="text-primary hover:bg-elevated rounded-full p-2 transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="pb-20 md:pl-[76px] md:pb-12 lg:pl-[232px]">
        <div className="mx-auto flex max-w-[920px] items-start justify-center gap-8 px-0 pt-0 sm:px-4 sm:pt-6">
          {/* Center Column */}
          <div className="w-full max-w-[540px]">
            {activeTab === 'home' && (
              cloudLoading && state.receipts.length === 0 ? (
                <FeedSkeleton />
              ) : (
                <div className="space-y-6">
                  <StoryTray
                    members={state.members}
                    receipts={state.receipts}
                    viewedStoryIds={state.viewedStoryIds}
                    onOpenStory={openStory}
                    onStartFocus={() => setActiveTab('focus')}
                  />

                  {state.receipts.length === 0 ? (
                    <section className="bg-surface border-hairline flex flex-col items-center border-y px-6 py-12 text-center sm:rounded-2xl sm:border animate-fade-up">
                      <VouchLogoMark size={52} />
                      <h2 className="font-display text-primary mt-4 text-lg font-extrabold tracking-[-0.025em]">
                        Your feed is clean & ready
                      </h2>
                      <p className="text-secondary mt-2 max-w-xs text-xs leading-[1.55]">
                        Finish your first honest focus block and drop a proof receipt — or share{' '}
                        <span className="text-primary font-mono font-semibold">
                          {state.squad.inviteCode}
                        </span>{' '}
                        with friends.
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('focus')}
                        className="btn-primary mt-6 px-5 py-2.5"
                      >
                        <Plus className="h-4 w-4 stroke-[2.75]" />
                        Start First Focus Block
                      </button>
                    </section>
                  ) : (
                    <div className="space-y-6">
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
                </div>
              )
            )}

            {activeTab === 'leaderboard' && (
              cloudLoading && state.members.length <= 1 ? (
                <LeaderboardSkeleton />
              ) : (
                <LeaderboardView
                  squad={state.squad}
                  entries={leaderboardEntries}
                  onChangeDailyCap={handleChangeDailyCap}
                  onCopyInvite={handleCopyInvite}
                  onOpenStory={openStory}
                  onOpenWrapped={() => setShowWrapped(true)}
                />
              )
            )}

            <div className={activeTab === 'focus' ? 'w-full' : 'hidden'}>
              <FocusStudio
                key={`${mode}-${currentUser.id}`}
                currentUser={currentUser}
                squad={state.squad}
                liveSquadmates={liveSquadmates}
                isDemoMode={mode === 'demo'}
                appOpenedAt={appOpenedAtByMode[mode]}
                preferredPartnerId={coopPartnerId}
                onClearPreferredPartner={() => setCoopPartnerId(null)}
                onToast={showToast}
                onPublishReceipt={handlePublishReceipt}
              />
            </div>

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

      {/* Mobile Bottom Tab Bar */}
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
              aria-current={isActive ? 'page' : undefined}
              className={`flex h-full flex-1 items-center justify-center transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 active:scale-90 ${
                isActive ? 'text-primary' : 'text-muted hover:text-secondary'
              }`}
            >
              {item.key === 'profile' ? (
                <Avatar member={currentUser} size="xs" ring={isActive ? 'ig' : 'none'} />
              ) : (
                <Icon className={`h-5 w-5 ${isActive ? 'stroke-[2.4]' : 'stroke-[1.8]'}`} />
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
            if (emoji === '🧢') {
              if (receiptId) {
                handleToggleCap(receiptId);
              } else {
                showToast(`${target?.username ?? 'This squadmate'} has no receipt to Cap? yet.`);
              }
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
          onCopySummary={(_text, ok) =>
            showToast(
              ok
                ? 'Weekly Wrapped summary copied!'
                : 'Copy failed — clipboard permission unavailable.'
            )
          }
        />
      )}

      {/* Reset Confirmation Modal */}
      {showResetConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-confirm-title"
          onClick={() => setShowResetConfirm(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-fade-up bg-surface border-hairline text-primary w-full max-w-[380px] rounded-2xl border p-6 shadow-lg"
          >
            <h2
              id="reset-confirm-title"
              className="font-display text-base font-extrabold tracking-[-0.03em]"
            >
              {mode === 'live' ? 'Reset live profile?' : 'Reset demo squad?'}
            </h2>
            <p className="text-secondary mt-2 text-xs leading-[1.55]">
              {mode === 'live'
                ? 'This will sign you out of Supabase (if connected) and clear your local Live workspace on this device.'
                : 'This will clear your local Demo changes and restore the default sample squad.'}
            </p>
            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowResetConfirm(false)}
                className="btn-secondary text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={performResetCurrentMode}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition duration-150 ease-out hover:bg-rose-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/50 active:scale-[0.98]"
              >
                {mode === 'live' ? 'Reset Live Profile' : 'Reset Demo'}
              </button>
            </div>
          </div>
        </div>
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
        <div
          role="status"
          aria-live="polite"
          className="animate-toast-in fixed bottom-18 left-1/2 z-50 -translate-x-1/2 rounded-full bg-zinc-900 px-4 py-2 text-xs font-semibold text-zinc-50 shadow-lg md:bottom-6 dark:bg-zinc-100 dark:text-zinc-950"
        >
          {toast}
        </div>
      )}

      {/* Celebratory Confetti Burst on Verified Receipt Post */}
      {showConfetti && <ConfettiBurst />}
    </div>
  );
}
