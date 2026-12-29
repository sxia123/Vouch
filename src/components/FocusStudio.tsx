import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FastForward,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type { Member, ProofType, Receipt, SquadConfig } from '../types';
import { SUBJECT_OPTIONS } from '../data/seed';
import { compressProofImage, isSafePhotoUrl } from '../lib/image';
import {
  calculateSessionAward,
  FAST_START_WINDOW_MS,
  formatMinutes,
  formatTimer,
  IGNITION_BONUS_PTS,
  IGNITION_MIN_MINUTES,
} from '../lib/scoring';
import { getRecallQuiz, verifyRecapLocally } from '../lib/verify';
import {
  generateQuizRemote,
  type RemoteRecallQuiz,
  type RemoteVerificationResult,
  shrinkTaskRemote,
  verifyRecapRemote,
  type VerifySource,
} from '../lib/verifyClient';
import { VouchEmoji } from './VouchEmoji';

interface FocusStudioProps {
  currentUser: Member;
  squad: SquadConfig;
  liveSquadmates: Member[];
  isDemoMode: boolean;
  appOpenedAt: number;
  preferredPartnerId?: string | null;
  onClearPreferredPartner?: () => void;
  onToast?: (message: string) => void;
  onPublishReceipt: (receipt: Receipt, durationMinutes: number, startedFastBonus: boolean) => void;
}

type StudioStep = 'setup' | 'timer' | 'checkout';

const CUSTOM_SUBJECTS_STORAGE_KEY = 'vouch_custom_subjects_v1';
const MAX_CUSTOM_SUBJECT_LEN = 40;

function getBlockPlannedKey(isDemoMode: boolean): string {
  return isDemoMode ? 'vouch_block_planned_at_demo_v1' : 'vouch_block_planned_at_live_v1';
}

function loadBlockPlannedAt(isDemoMode: boolean): number | null {
  try {
    const raw = window.sessionStorage.getItem(getBlockPlannedKey(isDemoMode));
    if (!raw) return null;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0 && parsed <= Date.now()) {
      return parsed;
    }
  } catch {
    // Ignore storage failures
  }
  return null;
}

function saveBlockPlannedAt(isDemoMode: boolean, timestamp: number | null): void {
  try {
    const key = getBlockPlannedKey(isDemoMode);
    if (timestamp === null) {
      window.sessionStorage.removeItem(key);
    } else {
      window.sessionStorage.setItem(key, String(timestamp));
    }
  } catch {
    // Ignore storage failures
  }
}

function loadCustomSubjects(): string[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_SUBJECTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set(SUBJECT_OPTIONS.map((s) => s.toLowerCase()));
    const result: string[] = [];
    for (const item of parsed) {
      if (typeof item !== 'string') continue;
      const cleaned = item.trim().slice(0, MAX_CUSTOM_SUBJECT_LEN);
      const key = cleaned.toLowerCase();
      if (!cleaned || seen.has(key)) continue;
      seen.add(key);
      result.push(cleaned);
    }
    return result;
  } catch {
    return [];
  }
}

function saveCustomSubjects(subjects: string[]): void {
  try {
    window.localStorage.setItem(CUSTOM_SUBJECTS_STORAGE_KEY, JSON.stringify(subjects));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function SourceBadge({ source }: { source: VerifySource }) {
  const isGemini = source === 'gemini';
  const title = isGemini
    ? 'Verified with Gemini AI'
    : source === 'heuristic'
    ? 'Gemini AI unavailable — using local fallback'
    : 'Checked locally on device';
  return (
    <span className="chip-stamp" title={title}>
      <Sparkles className={`h-2.5 w-2.5 ${isGemini ? 'text-[#0095f6]' : 'text-muted'}`} />
      {isGemini ? 'GEMINI AI' : 'LOCAL CHECK'}
    </span>
  );
}

export function FocusStudio({
  currentUser,
  squad,
  liveSquadmates,
  isDemoMode,
  appOpenedAt,
  preferredPartnerId,
  onClearPreferredPartner,
  onToast,
  onPublishReceipt,
}: FocusStudioProps) {
  const [step, setStep] = useState<StudioStep>('setup');
  const [customSubjects, setCustomSubjects] = useState<string[]>(() => loadCustomSubjects());
  const [subject, setSubject] = useState<string>(SUBJECT_OPTIONS[0]);
  const [showCustomInput, setShowCustomInput] = useState(false);
  const [customSubjectDraft, setCustomSubjectDraft] = useState('');
  const [customSubjectError, setCustomSubjectError] = useState<string | null>(null);
  const customInputRef = useRef<HTMLInputElement | null>(null);
  const [goalText, setGoalText] = useState('');
  const [tinyStep, setTinyStep] = useState<string | null>(null);
  const [tinyStepSource, setTinyStepSource] = useState<VerifySource | null>(null);
  const [shrinkingTask, setShrinkingTask] = useState(false);
  const shrinkRequestRef = useRef(0);
  const [startedFastBonus, setStartedFastBonus] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [blockPlannedAt, setBlockPlannedAt] = useState<number | null>(() =>
    loadBlockPlannedAt(isDemoMode)
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Timer state (uses wall-clock anchor so background tabs stay accurate)
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [running, setRunning] = useState(false);
  const [heartbeatConfirmedAt, setHeartbeatConfirmedAt] = useState(0);
  const segmentStartRef = useRef<number | null>(null);
  const accumulatedRef = useRef<number>(0);

  // Checkout state
  const [proofType, setProofType] = useState<ProofType>('ai_recap');
  const [recapText, setRecapText] = useState('');
  const [recapRemote, setRecapRemote] = useState<{
    text: string;
    result: RemoteVerificationResult;
  } | null>(null);
  const [verifyingRecap, setVerifyingRecap] = useState(false);
  const recapRequestRef = useRef(0);

  const [selectedQuizIdx, setSelectedQuizIdx] = useState<number | null>(null);
  const [remoteQuiz, setRemoteQuiz] = useState<RemoteRecallQuiz | null>(null);
  const [loadingQuiz, setLoadingQuiz] = useState(false);
  const quizRequestRef = useRef(0);

  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(undefined);
  const [photoMeta, setPhotoMeta] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [compressingPhoto, setCompressingPhoto] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const publishLockRef = useRef(false);
  const mountedRef = useRef(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const allSubjects = useMemo(
    () => [...SUBJECT_OPTIONS, ...customSubjects],
    [customSubjects]
  );
  const safePhotoUrl = photoDataUrl && isSafePhotoUrl(photoDataUrl) ? photoDataUrl : undefined;
  const activePhotoUrl = proofType === 'photo' ? safePhotoUrl : undefined;

  const localQuiz = useMemo(() => getRecallQuiz(subject), [subject]);
  const quiz: RemoteRecallQuiz = remoteQuiz ?? { ...localQuiz, source: 'local' };
  const preferredPartner = preferredPartnerId
    ? liveSquadmates.find((m) => m.id === preferredPartnerId)
    : undefined;
  const coopPartner = preferredPartner ?? liveSquadmates[0];

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (showCustomInput) {
      customInputRef.current?.focus();
    }
  }, [showCustomInput]);

  useEffect(() => {
    if (step !== 'timer' || !running) return;
    if (segmentStartRef.current === null) {
      segmentStartRef.current = Date.now();
    }
    const id = window.setInterval(() => {
      const segmentSecs = segmentStartRef.current
        ? Math.max(0, Math.floor((Date.now() - segmentStartRef.current) / 1000))
        : 0;
      setElapsedSeconds(accumulatedRef.current + segmentSecs);
    }, 500);
    return () => window.clearInterval(id);
  }, [step, running]);

  useEffect(() => {
    setBlockPlannedAt(loadBlockPlannedAt(isDemoMode));
  }, [isDemoMode, appOpenedAt]);

  useEffect(() => {
    if (step !== 'setup') return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [step]);

  useEffect(() => {
    shrinkRequestRef.current += 1;
    quizRequestRef.current += 1;
    recapRequestRef.current += 1;
    setShrinkingTask(false);
    setRemoteQuiz(null);
    setLoadingQuiz(false);
    setSelectedQuizIdx(null);
    setRecapRemote(null);
    setVerifyingRecap(false);
  }, [subject, goalText]);

  const recordBlockPlanned = () => {
    if (blockPlannedAt !== null) return;
    const ts = Date.now();
    setBlockPlannedAt(ts);
    saveBlockPlannedAt(isDemoMode, ts);
  };

  const fastStartAnchorAt =
    blockPlannedAt !== null ? Math.min(appOpenedAt, blockPlannedAt) : appOpenedAt;
  const fastStartRemainingMs = Math.max(
    0,
    FAST_START_WINDOW_MS - Math.max(0, nowMs - fastStartAnchorAt)
  );
  const fastStartEligible = fastStartRemainingMs > 0;

  const elapsedMinutes = Math.max(1, Math.round(elapsedSeconds / 60));
  const needsHeartbeat = step === 'timer' && elapsedSeconds - heartbeatConfirmedAt >= 1500;

  const remainingCap = Math.max(0, squad.dailyCapMinutes - currentUser.todayRawMinutes);
  const trimmedRecap = recapText.trim();
  const hasRemoteRecapCheck = Boolean(recapRemote && recapRemote.text === trimmedRecap);
  const recapPendingRemote =
    proofType === 'ai_recap' && trimmedRecap.length >= 18 && !hasRemoteRecapCheck;
  const localRecapCheck = verifyRecapLocally(recapText);
  const activeRecapCheck: RemoteVerificationResult =
    recapRemote && hasRemoteRecapCheck
      ? recapRemote.result
      : { ...localRecapCheck, source: 'local' };
  const quizPassed = selectedQuizIdx === quiz.correctIndex;

  const canVerify =
    proofType === 'honor_only' ||
    (proofType === 'photo' && Boolean(activePhotoUrl)) ||
    (proofType === 'ai_recap' && hasRemoteRecapCheck && activeRecapCheck.verified) ||
    (proofType === 'ai_quiz' && quizPassed);

  const previewProofType: ProofType = canVerify ? proofType : 'honor_only';
  const awardPreview = calculateSessionAward({
    durationMinutes: elapsedMinutes,
    todayRawMinutesSoFar: currentUser.todayRawMinutes,
    dailyCapMinutes: squad.dailyCapMinutes,
    proofType: previewProofType,
    startedFastBonus,
    coopVerified: Boolean(coopPartner),
  });
  const verifiedAwardPreview = !canVerify
    ? calculateSessionAward({
        durationMinutes: elapsedMinutes,
        todayRawMinutesSoFar: currentUser.todayRawMinutes,
        dailyCapMinutes: squad.dailyCapMinutes,
        proofType,
        startedFastBonus,
        coopVerified: Boolean(coopPartner),
      })
    : null;

  const handleAddCustomSubject = () => {
    const cleaned = customSubjectDraft.trim().slice(0, MAX_CUSTOM_SUBJECT_LEN);
    if (!cleaned) {
      setCustomSubjectError('Enter a subject name first.');
      return;
    }
    const exists = allSubjects.some((item) => item.toLowerCase() === cleaned.toLowerCase());
    if (exists) {
      const existing = allSubjects.find((item) => item.toLowerCase() === cleaned.toLowerCase());
      setCustomSubjectError(`"${existing ?? cleaned}" is already in your subjects.`);
      return;
    }
    const next = [...customSubjects, cleaned];
    setCustomSubjects(next);
    saveCustomSubjects(next);
    setSubject(cleaned);
    setCustomSubjectDraft('');
    setCustomSubjectError(null);
    setShowCustomInput(false);
  };

  const handleRemoveCustomSubject = (target: string) => {
    const next = customSubjects.filter((item) => item !== target);
    setCustomSubjects(next);
    saveCustomSubjects(next);
    if (subject === target) {
      setSubject(SUBJECT_OPTIONS[0]);
    }
  };

  const handleShrinkTask = async () => {
    recordBlockPlanned();
    const reqId = ++shrinkRequestRef.current;
    setShrinkingTask(true);
    try {
      const result = await shrinkTaskRemote({
        goal: goalText,
        subject,
      });
      if (mountedRef.current && reqId === shrinkRequestRef.current) {
        setTinyStep(result.firstStep);
        setTinyStepSource(result.source);
      }
    } finally {
      if (mountedRef.current && reqId === shrinkRequestRef.current) {
        setShrinkingTask(false);
      }
    }
  };

  const handleLoadRemoteQuiz = async () => {
    const reqId = ++quizRequestRef.current;
    setLoadingQuiz(true);
    setSelectedQuizIdx(null);
    try {
      const result = await generateQuizRemote({
        subject,
        goal: goalText.trim() || undefined,
      });
      if (mountedRef.current && reqId === quizRequestRef.current) {
        setRemoteQuiz(result);
      }
    } finally {
      if (mountedRef.current && reqId === quizRequestRef.current) {
        setLoadingQuiz(false);
      }
    }
  };

  const handleVerifyRecap = async (): Promise<RemoteVerificationResult> => {
    const trimmed = recapText.trim();
    const reqId = ++recapRequestRef.current;
    setVerifyingRecap(true);
    try {
      const result = await verifyRecapRemote({
        recap: trimmed,
        subject,
        goal: goalText.trim() || undefined,
        proofType: 'ai_recap',
      });
      if (mountedRef.current && reqId === recapRequestRef.current) {
        setRecapRemote({ text: trimmed, result });
      }
      return result;
    } finally {
      if (mountedRef.current && reqId === recapRequestRef.current) {
        setVerifyingRecap(false);
      }
    }
  };

  const handleStart = () => {
    const withinWindow = Date.now() - fastStartAnchorAt <= FAST_START_WINDOW_MS;
    setStartedFastBonus(withinWindow);
    accumulatedRef.current = 0;
    segmentStartRef.current = Date.now();
    setElapsedSeconds(0);
    setHeartbeatConfirmedAt(0);
    setConfirmDiscard(false);
    setRunning(true);
    setStep('timer');
  };

  const handleDiscardBlock = () => {
    accumulatedRef.current = 0;
    segmentStartRef.current = null;
    setRunning(false);
    setElapsedSeconds(0);
    setHeartbeatConfirmedAt(0);
    setStartedFastBonus(false);
    setConfirmDiscard(false);
    setStep('setup');
    onToast?.('Focus block discarded — no receipt posted.');
  };

  const handleRemovePhoto = () => {
    setPhotoDataUrl(undefined);
    setPhotoMeta(null);
    setPhotoError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleToggleRunning = () => {
    if (running) {
      if (segmentStartRef.current !== null) {
        accumulatedRef.current += Math.max(
          0,
          Math.floor((Date.now() - segmentStartRef.current) / 1000)
        );
        segmentStartRef.current = null;
      }
      setElapsedSeconds(accumulatedRef.current);
      setRunning(false);
    } else {
      segmentStartRef.current = Date.now();
      setRunning(true);
    }
  };

  const handleFastForwardDemo = () => {
    accumulatedRef.current += 25 * 60;
    const segmentSecs =
      running && segmentStartRef.current
        ? Math.max(0, Math.floor((Date.now() - segmentStartRef.current) / 1000))
        : 0;
    setElapsedSeconds(accumulatedRef.current + segmentSecs);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setPhotoError(null);
    setCompressingPhoto(true);
    try {
      const result = await compressProofImage(file);
      if (!mountedRef.current) return;
      if (!isSafePhotoUrl(result.dataUrl)) {
        setPhotoError('Unsupported image format. Pick a JPG, PNG, or WebP photo.');
        e.target.value = '';
        return;
      }
      const savedKB = Math.max(0, Math.round((result.originalKB - result.compressedKB) * 10) / 10);
      setPhotoDataUrl(result.dataUrl);
      setPhotoMeta(
        savedKB > 0
          ? `${result.compressedKB} KB · saved ${savedKB} KB`
          : `${result.compressedKB} KB`
      );
      onToast?.(
        savedKB > 0
          ? `Photo compressed — saved ${savedKB} KB (${result.compressedKB} KB total).`
          : `Proof photo ready (${result.compressedKB} KB).`
      );
    } catch (err) {
      if (mountedRef.current) {
        setPhotoError(
          err instanceof Error ? err.message : 'Please select a valid image file.'
        );
      }
      e.target.value = '';
    } finally {
      if (mountedRef.current) {
        setCompressingPhoto(false);
      }
    }
  };

  const handlePublish = async () => {
    if (publishLockRef.current) return;
    publishLockRef.current = true;
    setPublishing(true);

    try {
      let resolvedRecapCheck = activeRecapCheck;
      if (recapPendingRemote) {
        resolvedRecapCheck = await handleVerifyRecap();
        if (!mountedRef.current) return;
        if (!resolvedRecapCheck.verified) {
          onToast?.(
            'AI could not verify this recap — edit to try again or share as Honor (0.5×).'
          );
          return;
        }
      }

      const effectiveCanVerify =
        proofType === 'honor_only' ||
        (proofType === 'photo' && Boolean(activePhotoUrl)) ||
        (proofType === 'ai_recap' &&
          (hasRemoteRecapCheck || recapPendingRemote) &&
          resolvedRecapCheck.verified) ||
        (proofType === 'ai_quiz' && quizPassed);

      const effectiveProof: ProofType = effectiveCanVerify ? proofType : 'honor_only';
      const finalAward = calculateSessionAward({
        durationMinutes: elapsedMinutes,
        todayRawMinutesSoFar: currentUser.todayRawMinutes,
        dailyCapMinutes: squad.dailyCapMinutes,
        proofType: effectiveProof,
        startedFastBonus,
        coopVerified: Boolean(coopPartner),
      });

      const cleanGoal = goalText.trim().slice(0, 200);
      const cleanRecap = recapText.trim().slice(0, 1000);
      const summaryText =
        cleanRecap ||
        (effectiveProof === 'ai_quiz'
          ? `Passed the ${subject} recall check on "${cleanGoal || subject}".`
          : effectiveProof === 'photo'
          ? `Posted proof snapshot for ${cleanGoal || subject}.`
          : `Completed a ${elapsedMinutes}m momentum block (honor fallback).`);

      const aiFeedback =
        effectiveProof === 'photo'
          ? `Photo proof attached${photoMeta ? ` (${photoMeta})` : ''} — Verified (1.0×).`
          : effectiveProof === 'ai_quiz'
          ? `Passed 1-Q recall quiz (${quiz.source === 'gemini' ? 'Gemini AI' : 'Local Check'}) — Verified (1.0×).`
          : effectiveProof === 'ai_recap'
          ? `${resolvedRecapCheck.feedback} (${resolvedRecapCheck.source === 'gemini' ? 'Gemini AI' : 'Local Check'})`
          : 'Honor Only fallback (0.5×) — momentum still counts!';

      const newReceipt: Receipt = {
        id: `r-${Date.now()}`,
        authorId: currentUser.id,
        subject,
        goalText: cleanGoal || `${subject} focus block`,
        recapText: summaryText,
        durationMinutes: finalAward.rawMinutes,
        billableMinutes: finalAward.billableMinutes,
        wasCapped: finalAward.wasCapped,
        awardedPts: finalAward.totalAwardedPts,
        proofType: effectiveProof,
        verificationMultiplier: finalAward.verificationMultiplier,
        aiFeedback,
        startedFastBonus: finalAward.ignitionBonusPts > 0,
        coopVerified: Boolean(coopPartner),
        coopPartner: coopPartner?.username,
        createdAtLabel: 'Just now',
        timestampMs: Date.now(),
        visual: {
          style: activePhotoUrl
            ? 'custom_photo'
            : subject === 'CS Systems'
            ? 'code'
            : subject === 'Organic Chem'
            ? 'flashcards'
            : subject === 'Linear Algebra'
            ? 'notebook'
            : 'whiteboard',
          title: cleanGoal || `${subject} Sprint`,
          subtitle: `${effectiveProof.replace('_', ' ').toUpperCase()} · ${formatMinutes(elapsedMinutes)}`,
          snippets: [
            summaryText.slice(0, 72) + (summaryText.length > 72 ? '...' : ''),
            finalAward.wasCapped
              ? `Daily cap hit — ${finalAward.billableMinutes}m counted`
              : `Billable: ${finalAward.billableMinutes}m at ${finalAward.verificationMultiplier}×`,
            finalAward.ignitionBonusPts > 0
              ? `+${finalAward.ignitionBonusPts} Fast-Start Ignition Bonus!`
              : 'Keep the streak alive',
          ],
          accentColor: effectiveProof === 'honor_only' ? '#f59e0b' : '#8b5cf6',
          photoDataUrl: activePhotoUrl,
        },
        vouchIds: [],
        capIds: [],
        bookmarked: false,
        comments: [],
      };

      onPublishReceipt(newReceipt, finalAward.rawMinutes, finalAward.ignitionBonusPts > 0);
      onClearPreferredPartner?.();
      // Reset composer cleanly for next session
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      shrinkRequestRef.current += 1;
      quizRequestRef.current += 1;
      recapRequestRef.current += 1;
      setShrinkingTask(false);
      setGoalText('');
      setTinyStep(null);
      setTinyStepSource(null);
      setProofType('ai_recap');
      setRecapText('');
      setRecapRemote(null);
      setVerifyingRecap(false);
      setPhotoDataUrl(undefined);
      setPhotoMeta(null);
      setPhotoError(null);
      setSelectedQuizIdx(null);
      setRemoteQuiz(null);
      setLoadingQuiz(false);
      accumulatedRef.current = 0;
      segmentStartRef.current = null;
      setBlockPlannedAt(null);
      saveBlockPlannedAt(isDemoMode, null);
      setHeartbeatConfirmedAt(0);
      setStartedFastBonus(false);
      setConfirmDiscard(false);
      setRunning(false);
      setElapsedSeconds(0);
      setStep('setup');
    } finally {
      publishLockRef.current = false;
      if (mountedRef.current) {
        setPublishing(false);
      }
    }
  };

  return (
    <div className="bg-surface border-hairline border-b sm:rounded-2xl sm:border animate-fade-up">
      {/* Header */}
      <div className="border-subtle flex items-center justify-between gap-4 border-b px-6 py-4">
        <div className="flex items-center gap-2">
          <h2 className="font-display text-primary text-lg font-extrabold tracking-[-0.03em]">
            {step === 'setup' && 'New Focus Block'}
            {step === 'timer' && 'Focusing Now'}
            {step === 'checkout' && '15s Proof Checkout'}
          </h2>
          <span
            className={`chip-stamp uppercase ${
              isDemoMode
                ? ''
                : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {!isDemoMode && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />}
            {isDemoMode ? 'DEMO' : 'LIVE'}
          </span>
        </div>
        <span className="text-secondary font-mono text-[11px] font-medium tabular-nums">
          {formatMinutes(currentUser.todayRawMinutes)} / {formatMinutes(squad.dailyCapMinutes)}
        </span>
      </div>

      {step === 'setup' && (
        <div className="space-y-6 p-6">
          {/* Fast-Start banner */}
          <div className="bg-elevated border-hairline flex items-center justify-between gap-4 rounded-xl border p-4">
            <div className="flex items-center gap-3">
              <div className="bg-surface border-hairline flex h-9 w-9 shrink-0 items-center justify-center rounded-full border">
                <VouchEmoji name="spark" size={18} active />
              </div>
              <div>
                <p className="text-primary text-xs font-bold tracking-[-0.01em]">
                  Fast-Start Ignition Bonus
                </p>
                <p className="text-secondary mt-0.5 text-[11px] leading-[1.55] tabular-nums">
                  {fastStartEligible ? (
                    <>
                      Start within 5 min of opening or planning and focus {IGNITION_MIN_MINUTES}+
                      min for{' '}
                      <span className="text-primary font-mono font-semibold">
                        +{IGNITION_BONUS_PTS} PTS
                      </span>{' '}
                      ({Math.round(IGNITION_BONUS_PTS * 0.5)} on honor).
                    </>
                  ) : (
                    <>
                      5-minute window elapsed since opening or planning — this block earns base
                      points only.
                    </>
                  )}
                </p>
              </div>
            </div>
            <span
              className={`chip-stamp shrink-0 tabular-nums ${
                fastStartEligible
                  ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                  : 'text-muted'
              }`}
            >
              {fastStartEligible
                ? `AUTO · ${formatTimer(Math.ceil(fastStartRemainingMs / 1000))}`
                : 'EXPIRED'}
            </span>
          </div>

          {/* Subject picker */}
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <span id="focus-subject-label" className="text-secondary text-xs font-semibold">
                Subject
              </span>
              <button
                type="button"
                onClick={() => {
                  setShowCustomInput((open) => !open);
                  setCustomSubjectError(null);
                }}
                className="btn-stamp"
              >
                {showCustomInput ? 'CANCEL' : '+ CUSTOM'}
              </button>
            </div>
            <div
              role="group"
              aria-labelledby="focus-subject-label"
              className="flex flex-wrap gap-2"
            >
              {SUBJECT_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setSubject(opt)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 ${
                    subject === opt
                      ? 'bg-zinc-900 text-zinc-50 dark:bg-zinc-100 dark:text-zinc-950'
                      : 'border-hairline bg-elevated text-secondary hover:text-primary border'
                  }`}
                >
                  {opt}
                </button>
              ))}
              {customSubjects.map((opt) => {
                const active = subject === opt;
                return (
                  <span
                    key={`custom-${opt}`}
                    className={`inline-flex items-center gap-1 rounded-full py-1 pl-3 pr-1.5 text-xs font-semibold transition duration-150 ease-out ${
                      active
                        ? 'bg-zinc-900 text-zinc-50 dark:bg-zinc-100 dark:text-zinc-950'
                        : 'border-hairline bg-elevated text-secondary hover:text-primary border'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSubject(opt)}
                      className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50"
                    >
                      {opt}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveCustomSubject(opt)}
                      aria-label={`Remove custom subject ${opt}`}
                      className={`inline-flex h-4 w-4 items-center justify-center rounded-full transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 ${
                        active
                          ? 'hover:bg-white/20 dark:hover:bg-black/15'
                          : 'hover:bg-zinc-300/70 dark:hover:bg-zinc-700'
                      }`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                );
              })}
            </div>

            {showCustomInput && (
              <div className="mt-3 space-y-1.5">
                <div className="flex items-center gap-2">
                  <input
                    ref={customInputRef}
                    type="text"
                    maxLength={MAX_CUSTOM_SUBJECT_LEN}
                    value={customSubjectDraft}
                    onChange={(e) => {
                      setCustomSubjectDraft(e.target.value);
                      if (customSubjectError) setCustomSubjectError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomSubject();
                      } else if (e.key === 'Escape') {
                        setShowCustomInput(false);
                        setCustomSubjectDraft('');
                        setCustomSubjectError(null);
                      }
                    }}
                    placeholder="e.g., Microeconomics, Anatomy, Spanish IV"
                    className="bg-elevated border-hairline text-primary placeholder:text-muted min-w-0 flex-1 rounded-xl border px-3.5 py-2 text-xs leading-[1.55] transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomSubject}
                    className="btn-secondary shrink-0 px-3.5 py-2 text-xs"
                  >
                    Add
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2">
                  {customSubjectError ? (
                    <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                      {customSubjectError}
                    </p>
                  ) : (
                    <span className="text-muted text-[11px]">
                      Saved on this device · press Enter to add
                    </span>
                  )}
                  <span className="font-mono text-muted shrink-0 text-[10px] tabular-nums">
                    {customSubjectDraft.length}/{MAX_CUSTOM_SUBJECT_LEN}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Goal input + Ignition Task Shrinker */}
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <label htmlFor="focus-goal-input" className="text-secondary text-xs font-semibold">
                What will you actually finish?
              </label>
              <button
                type="button"
                disabled={shrinkingTask}
                onClick={handleShrinkTask}
                className="btn-stamp"
              >
                {shrinkingTask ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Wand2 className="h-3 w-3" />
                )}
                {shrinkingTask ? 'SHRINKING...' : 'SHRINK TO 2M'}
              </button>
            </div>
            <input
              id="focus-goal-input"
              type="text"
              maxLength={200}
              value={goalText}
              onChange={(e) => {
                const nextGoal = e.target.value;
                if (nextGoal.trim().length > 0) recordBlockPlanned();
                setGoalText(nextGoal);
              }}
              placeholder="e.g., Finish Problem Set #3 questions 1–4"
              className="bg-elevated border-hairline text-primary placeholder:text-muted w-full rounded-xl border px-4 py-3 text-sm leading-[1.55] transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50"
            />

            {tinyStep && (
              <div className="border-hairline bg-elevated mt-4 flex items-start gap-3 rounded-xl border p-4 text-xs">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#0095f6]" />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-primary font-semibold">
                      Ignore the rest — just do this first:
                    </span>
                    {tinyStepSource && <SourceBadge source={tinyStepSource} />}
                  </div>
                  <p className="text-secondary leading-[1.55]">{tinyStep}</p>
                </div>
              </div>
            )}
          </div>

          {/* Co-Op awareness */}
          {coopPartner && (
            preferredPartner ? (
              <div className="border-hairline bg-elevated flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs">
                <span className="text-secondary inline-flex items-center gap-2 leading-[1.55] tabular-nums">
                  <VouchEmoji name="coop" size={16} active />
                  <span>
                    Co-Op tagged with{' '}
                    <span className="text-primary font-semibold">@{preferredPartner.username}</span>{' '}
                    — <span className="text-primary font-mono font-semibold">+10%</span> locked in.
                  </span>
                </span>
                {onClearPreferredPartner && (
                  <button
                    type="button"
                    onClick={onClearPreferredPartner}
                    aria-label="Clear co-op partner"
                    className="btn-ghost p-1"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ) : (
              <p className="text-secondary inline-flex items-center gap-2 text-xs leading-[1.55] tabular-nums">
                <VouchEmoji name="coop" size={15} active />
                <span>
                  <span className="text-primary font-semibold">{coopPartner.username}</span> is live
                  — starting unlocks{' '}
                  <span className="text-primary font-mono font-semibold">+10%</span> Co-Op bonus.
                </span>
              </p>
            )
          )}

          {remainingCap === 0 && (
            <div className="border-hairline bg-elevated text-secondary flex items-start gap-2.5 rounded-xl border p-4 text-xs leading-[1.55] tabular-nums">
              <ShieldAlert className="text-muted mt-0.5 h-4 w-4 shrink-0" />
              <span>
                You reached your {Math.round(squad.dailyCapMinutes / 60)}h daily cap. Extra time
                saves privately to your history with 0 leaderboard pts.
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={handleStart}
            className="btn-primary w-full py-3"
          >
            Start Focus Block
          </button>
        </div>
      )}

      {step === 'timer' && (() => {
        const ringRadius = 96;
        const circumference = 2 * Math.PI * ringRadius;
        const blockProgress = Math.min(1, (elapsedSeconds % 1500) / 1500);
        const dashOffset = circumference * (1 - (elapsedSeconds > 0 && blockProgress === 0 ? 1 : blockProgress));

        return (
          <div className="animate-fade-up flex flex-col items-center space-y-6 p-6 text-center">
            <div className="relative flex h-56 w-56 items-center justify-center">
              <svg className="h-full w-full -rotate-90" viewBox="0 0 220 220">
                <defs>
                  <linearGradient id="focus-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#feda75" />
                    <stop offset="30%" stopColor="#fa7e1e" />
                    <stop offset="60%" stopColor="#d62976" />
                    <stop offset="100%" stopColor="#4f5bd5" />
                  </linearGradient>
                </defs>
                <circle
                  cx="110"
                  cy="110"
                  r={ringRadius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="8"
                  className="text-zinc-200 dark:text-zinc-800"
                />
                <circle
                  cx="110"
                  cy="110"
                  r={ringRadius}
                  fill="none"
                  stroke="url(#focus-ring-grad)"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  className="transition-[stroke-dashoffset] duration-700 ease-linear"
                />
              </svg>
              <div className="absolute inset-4 flex flex-col items-center justify-center rounded-full">
                <span className="text-muted font-mono text-[10px] font-semibold uppercase tracking-[0.06em]">
                  {subject}
                </span>
                <span className="font-mono text-primary mt-1.5 text-[34px] font-bold tracking-[-0.03em] tabular-nums">
                  {formatTimer(elapsedSeconds)}
                </span>
                <span className="text-secondary mt-2 inline-flex items-center gap-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.04em]">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      running ? 'bg-emerald-500 animate-pulse' : 'bg-zinc-400'
                    }`}
                  />
                  {running ? 'Active' : 'Paused'}
                </span>
              </div>
            </div>

          <p className="text-secondary max-w-xs text-xs leading-[1.55]">
            {goalText.trim() || 'Stay focused for one honest block — then drop quick proof for the squad.'}
          </p>

          {needsHeartbeat && (
            <button
              type="button"
              onClick={() => setHeartbeatConfirmedAt(elapsedSeconds)}
              className="btn-secondary rounded-full px-4 py-2 text-xs"
            >
              <CheckCircle2 className="h-4 w-4 text-emerald-500" /> Still going? Tap to confirm
            </button>
          )}

          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={handleToggleRunning}
              className="btn-secondary px-4 py-2.5 text-xs"
            >
              {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {running ? 'Pause' : 'Resume'}
            </button>

            {isDemoMode && (
              <button
                type="button"
                onClick={handleFastForwardDemo}
                className="btn-stamp px-3.5 py-2.5 tabular-nums"
                title="Hackathon demo shortcut"
              >
                <FastForward className="h-3.5 w-3.5" /> +25M DEMO
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (running && segmentStartRef.current !== null) {
                  accumulatedRef.current += Math.max(
                    0,
                    Math.floor((Date.now() - segmentStartRef.current) / 1000)
                  );
                  segmentStartRef.current = null;
                  setElapsedSeconds(accumulatedRef.current);
                }
                setConfirmDiscard(false);
                setRunning(false);
                setStep('checkout');
              }}
              className="btn-primary px-5 py-2.5 text-xs"
            >
              Finish & Post Proof
            </button>
          </div>

          {confirmDiscard ? (
            <div className="bg-elevated border-hairline flex flex-wrap items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs">
              <span className="text-secondary tabular-nums">
                Discard {formatTimer(elapsedSeconds)} block?
              </span>
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className="btn-ghost px-2.5 py-1 text-xs"
              >
                Keep going
              </button>
              <button
                type="button"
                onClick={handleDiscardBlock}
                className="rounded-lg bg-rose-500/15 px-2.5 py-1 text-xs font-semibold text-rose-600 transition duration-150 ease-out hover:bg-rose-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/50 dark:text-rose-400"
              >
                Discard
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (elapsedSeconds >= 60) {
                  setConfirmDiscard(true);
                } else {
                  handleDiscardBlock();
                }
              }}
              className="btn-ghost text-muted hover:text-rose-600 dark:hover:text-rose-400 text-xs"
            >
              Discard block
            </button>
          )}
          </div>
        );
      })()}

      {step === 'checkout' && (
        <div className="space-y-6 p-6">
          {/* Proof method picker */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(
              [
                { id: 'ai_recap', label: 'Teach-Back', sub: '1.0× AI check' },
                { id: 'photo', label: 'Photo Proof', sub: '1.0× snap' },
                { id: 'ai_quiz', label: '1-Q Quiz', sub: '1.0× recall' },
                { id: 'honor_only', label: 'Skip', sub: '0.5× honor' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setProofType(opt.id);
                  if (opt.id === 'ai_quiz' && !remoteQuiz && !loadingQuiz) {
                    void handleLoadRemoteQuiz();
                  }
                }}
                className={`rounded-xl border p-3 text-left transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 ${
                  proofType === opt.id
                    ? 'border-zinc-900 bg-zinc-900 text-zinc-50 dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                    : 'border-hairline bg-elevated text-primary hover:opacity-90'
                }`}
              >
                <p className="text-xs font-bold">{opt.label}</p>
                <p
                  className={`mt-0.5 text-[10px] font-medium tabular-nums ${
                    proofType === opt.id ? 'opacity-75' : 'text-muted'
                  }`}
                >
                  {opt.sub}
                </p>
              </button>
            ))}
          </div>

          {proofType === 'ai_recap' && (
            <div className="space-y-3">
              <label htmlFor="focus-recap-input" className="sr-only">
                One-line recap of what you solved or learned
              </label>
              <textarea
                id="focus-recap-input"
                rows={3}
                maxLength={1000}
                disabled={publishing || verifyingRecap}
                value={recapText}
                onChange={(e) => setRecapText(e.target.value)}
                placeholder="In 1–2 sentences, explain one thing you solved or learned (e.g., why SN2 reactions invert stereochemistry)..."
                className="bg-elevated border-hairline text-primary placeholder:text-muted w-full rounded-xl border p-4 text-sm leading-[1.55] transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 disabled:opacity-70"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p
                  className={`min-w-0 flex-1 text-xs leading-[1.55] ${
                    hasRemoteRecapCheck && activeRecapCheck.verified
                      ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                      : hasRemoteRecapCheck && !activeRecapCheck.verified
                      ? 'text-amber-700 dark:text-amber-400 font-medium'
                      : 'text-secondary'
                  }`}
                >
                  {recapPendingRemote ? (
                    'Ready for AI check — runs automatically when you click Share.'
                  ) : (
                    <>
                      {hasRemoteRecapCheck && activeRecapCheck.verified ? '✓ ' : ''}
                      {activeRecapCheck.feedback}
                    </>
                  )}
                </p>
                <div className="flex items-center gap-2">
                  {recapPendingRemote ? (
                    <span
                      className="chip-stamp"
                      title="Gemini AI checks automatically when you click Verify or Share"
                    >
                      <Sparkles className="h-2.5 w-2.5 text-[#0095f6]" />
                      AI ON SHARE
                    </span>
                  ) : (
                    <SourceBadge source={activeRecapCheck.source} />
                  )}
                  <button
                    type="button"
                    disabled={verifyingRecap || publishing || !trimmedRecap}
                    onClick={() => void handleVerifyRecap()}
                    className="btn-stamp"
                  >
                    {verifyingRecap ? (
                      <>
                        <Loader2 className="h-3 w-3 animate-spin" /> CHECKING...
                      </>
                    ) : (
                      <>
                        <VouchEmoji name="vouch" size={12} active /> VERIFY W/ AI
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {proofType === 'photo' && (
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                onChange={handlePhotoUpload}
                className="hidden"
              />
              {safePhotoUrl ? (
                <div className="border-hairline relative overflow-hidden rounded-xl border">
                  <img
                    src={safePhotoUrl}
                    alt="Uploaded proof"
                    className="aspect-[4/3] w-full object-cover"
                  />
                  {photoMeta && (
                    <span className="absolute bottom-3 left-3 rounded-lg bg-zinc-950/75 px-2.5 py-1 text-[10px] font-semibold text-zinc-100 tabular-nums backdrop-blur-sm">
                      Compressed · {photoMeta}
                    </span>
                  )}
                  <div className="absolute bottom-3 right-3 flex items-center gap-2">
                    <button
                      type="button"
                      disabled={compressingPhoto}
                      onClick={handleRemovePhoto}
                      aria-label="Remove proof photo"
                      className="rounded-lg bg-zinc-950/75 px-3 py-1.5 text-xs font-semibold text-rose-200 backdrop-blur-sm transition duration-150 ease-out hover:bg-zinc-950/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 disabled:opacity-60"
                    >
                      Remove
                    </button>
                    <button
                      type="button"
                      disabled={compressingPhoto}
                      onClick={() => fileInputRef.current?.click()}
                      className="rounded-lg bg-zinc-950/75 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm transition duration-150 ease-out hover:bg-zinc-950/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 disabled:opacity-60"
                    >
                      {compressingPhoto ? 'Compressing...' : 'Replace Photo'}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={compressingPhoto}
                  onClick={() => fileInputRef.current?.click()}
                  className="border-hairline hover:bg-elevated flex w-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed py-12 text-center transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 disabled:opacity-60"
                >
                  <div className="bg-elevated border-hairline flex h-11 w-11 items-center justify-center rounded-full border">
                    {compressingPhoto ? (
                      <Loader2 className="text-secondary h-5 w-5 animate-spin" />
                    ) : (
                      <Camera className="text-primary h-5 w-5" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="text-primary text-sm font-semibold">
                      {compressingPhoto
                        ? 'Compressing proof image...'
                        : 'Upload note or desk snapshot'}
                    </p>
                    <p className="text-muted text-xs tabular-nums">
                      Auto-compressed · private to your 12-person squad
                    </p>
                  </div>
                  {!compressingPhoto && (
                    <span className="border-hairline bg-surface text-primary inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold">
                      <Upload className="h-3.5 w-3.5" /> Choose Image
                    </span>
                  )}
                </button>
              )}
              {photoError && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {photoError}
                </p>
              )}
            </div>
          )}

          {proofType === 'ai_quiz' && (
            <div
              aria-busy={loadingQuiz}
              className="bg-elevated border-hairline space-y-3 rounded-xl border p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <SourceBadge source={quiz.source} />
                <button
                  type="button"
                  disabled={loadingQuiz}
                  onClick={() => void handleLoadRemoteQuiz()}
                  className="btn-stamp"
                >
                  <RefreshCw className={`h-3 w-3 ${loadingQuiz ? 'animate-spin' : ''}`} />
                  {loadingQuiz ? 'GENERATING...' : 'NEW Q'}
                </button>
              </div>
              <p className="text-primary text-sm font-semibold leading-[1.45]">{quiz.question}</p>
              <div className="space-y-2">
                {quiz.options.map((opt, idx) => {
                  const selected = selectedQuizIdx === idx;
                  const isCorrect = idx === quiz.correctIndex;
                  return (
                    <button
                      key={`${idx}-${opt}`}
                      type="button"
                      disabled={loadingQuiz}
                      onClick={() => setSelectedQuizIdx(idx)}
                      className={`w-full rounded-lg border px-3.5 py-2.5 text-left text-xs font-medium transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095f6]/50 disabled:cursor-wait disabled:opacity-60 ${
                        selected
                          ? isCorrect
                            ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                            : 'border-rose-500/40 bg-rose-500/12 text-rose-700 dark:text-rose-300'
                          : 'border-hairline bg-surface text-primary hover:opacity-90'
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
              {loadingQuiz && (
                <p className="text-muted text-[11px] font-medium">
                  Generating a fresh recall question...
                </p>
              )}
              {selectedQuizIdx !== null && (
                <p className="text-secondary text-xs leading-[1.55]">{quiz.explanation}</p>
              )}
            </div>
          )}

          {proofType === 'honor_only' && (
            <div className="border-hairline bg-elevated text-secondary flex items-start gap-2.5 rounded-xl border p-4 text-xs leading-[1.55] tabular-nums">
              <VouchEmoji name="cap" size={16} active className="mt-0.5 shrink-0" />
              <span>
                No shame when you're exhausted — Honor Only still saves your momentum at{' '}
                <strong className="text-primary font-mono">0.5× PTS</strong>. Verified sessions unlock 100%.
              </span>
            </div>
          )}

          {/* Points Breakdown */}
          <div className="border-hairline bg-elevated flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4">
            <div className="space-y-0.5 font-mono tabular-nums">
              <p className="text-muted text-[11px] font-medium">
                {elapsedMinutes}m logged · {awardPreview.billableMinutes}m billable
                {awardPreview.wasCapped ? ' · CAP' : ''}
              </p>
              <p className="text-secondary text-[11px] font-medium">
                {awardPreview.basePts} base
                {awardPreview.ignitionBonusPts > 0 ? ` + ${awardPreview.ignitionBonusPts} ign` : ''}
                {awardPreview.coopBonusPts > 0 ? ` + ${awardPreview.coopBonusPts} coop` : ''}
                {startedFastBonus &&
                elapsedMinutes < IGNITION_MIN_MINUTES &&
                awardPreview.billableMinutes > 0
                  ? ` · ign needs ${IGNITION_MIN_MINUTES}m+`
                  : ''}
                {verifiedAwardPreview
                  ? ` · 0.5× (verify for +${verifiedAwardPreview.totalAwardedPts})`
                  : previewProofType === 'honor_only'
                  ? ' · 0.5× honor'
                  : ''}
              </p>
            </div>
            <div className="text-right font-mono tabular-nums">
              <span className="text-primary text-2xl font-bold tracking-[-0.03em]">
                +{awardPreview.totalAwardedPts}
              </span>
              <span className="text-muted ml-1 text-[11px] font-semibold">PTS</span>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setStep('timer')}
              className="btn-secondary px-4 py-3 text-xs"
            >
              Back
            </button>
            <button
              type="button"
              disabled={publishing || verifyingRecap || compressingPhoto}
              onClick={() => void handlePublish()}
              className="btn-primary flex-1 py-3"
            >
              {verifyingRecap
                ? 'Verifying with AI...'
                : publishing
                ? 'Posting Receipt...'
                : canVerify
                ? 'Share Receipt to Squad'
                : recapPendingRemote
                ? 'Verify & Share Receipt'
                : 'Share as Honor (0.5×)'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
