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
  Zap,
} from 'lucide-react';
import type { Member, ProofType, Receipt, SquadConfig } from '../types';
import { SUBJECT_OPTIONS } from '../data/seed';
import { compressProofImage } from '../lib/image';
import { calculateSessionAward, formatMinutes, formatTimer } from '../lib/scoring';
import { getRecallQuiz, verifyRecapLocally } from '../lib/verify';
import {
  generateQuizRemote,
  type RemoteRecallQuiz,
  type RemoteVerificationResult,
  shrinkTaskRemote,
  verifyRecapRemote,
  type VerifySource,
} from '../lib/verifyClient';

interface FocusStudioProps {
  currentUser: Member;
  squad: SquadConfig;
  liveSquadmates: Member[];
  isDemoMode: boolean;
  preferredPartnerId?: string | null;
  onClearPreferredPartner?: () => void;
  onToast?: (message: string) => void;
  onPublishReceipt: (receipt: Receipt, durationMinutes: number, startedFastBonus: boolean) => void;
}

type StudioStep = 'setup' | 'timer' | 'checkout';

function SourceBadge({ source }: { source: VerifySource }) {
  const isGemini = source === 'gemini';
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
        isGemini
          ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
          : 'bg-neutral-500/12 text-secondary'
      }`}
    >
      <Sparkles className="h-2.5 w-2.5" />
      {isGemini ? 'Gemini AI' : 'Local Check'}
    </span>
  );
}

export function FocusStudio({
  currentUser,
  squad,
  liveSquadmates,
  isDemoMode,
  preferredPartnerId,
  onClearPreferredPartner,
  onToast,
  onPublishReceipt,
}: FocusStudioProps) {
  const [step, setStep] = useState<StudioStep>('setup');
  const [subject, setSubject] = useState(SUBJECT_OPTIONS[0]);
  const [goalText, setGoalText] = useState('');
  const [tinyStep, setTinyStep] = useState<string | null>(null);
  const [tinyStepSource, setTinyStepSource] = useState<VerifySource | null>(null);
  const [shrinkingTask, setShrinkingTask] = useState(false);
  const [startedFastBonus, setStartedFastBonus] = useState(true);
  const setupOpenedAtRef = useRef<number>(Date.now());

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

  const [selectedQuizIdx, setSelectedQuizIdx] = useState<number | null>(null);
  const [remoteQuiz, setRemoteQuiz] = useState<RemoteRecallQuiz | null>(null);
  const [loadingQuiz, setLoadingQuiz] = useState(false);
  const quizRequestRef = useRef(0);

  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(undefined);
  const [photoMeta, setPhotoMeta] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [compressingPhoto, setCompressingPhoto] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const localQuiz = useMemo(() => getRecallQuiz(subject), [subject]);
  const quiz: RemoteRecallQuiz = remoteQuiz ?? { ...localQuiz, source: 'local' };
  const preferredPartner = preferredPartnerId
    ? liveSquadmates.find((m) => m.id === preferredPartnerId)
    : undefined;
  const coopPartner = preferredPartner ?? liveSquadmates[0];

  useEffect(() => {
    if (step !== 'timer' || !running) return;
    if (segmentStartRef.current === null) {
      segmentStartRef.current = Date.now();
    }
    const id = window.setInterval(() => {
      const segmentSecs = segmentStartRef.current
        ? Math.floor((Date.now() - segmentStartRef.current) / 1000)
        : 0;
      setElapsedSeconds(accumulatedRef.current + segmentSecs);
    }, 500);
    return () => window.clearInterval(id);
  }, [step, running]);

  useEffect(() => {
    setRemoteQuiz(null);
    setSelectedQuizIdx(null);
  }, [subject]);

  const elapsedMinutes = Math.max(1, Math.round(elapsedSeconds / 60));
  const needsHeartbeat = step === 'timer' && elapsedSeconds - heartbeatConfirmedAt >= 1500;

  const awardPreview = calculateSessionAward({
    durationMinutes: elapsedMinutes,
    todayRawMinutesSoFar: currentUser.todayRawMinutes,
    dailyCapMinutes: squad.dailyCapMinutes,
    proofType,
    startedFastBonus,
    coopVerified: Boolean(coopPartner),
  });

  const remainingCap = Math.max(0, squad.dailyCapMinutes - currentUser.todayRawMinutes);
  const localRecapCheck = verifyRecapLocally(recapText);
  const activeRecapCheck: RemoteVerificationResult =
    recapRemote && recapRemote.text === recapText.trim()
      ? recapRemote.result
      : { ...localRecapCheck, source: 'local' };
  const quizPassed = selectedQuizIdx === quiz.correctIndex;

  const canVerify =
    proofType === 'honor_only' ||
    (proofType === 'photo' && Boolean(photoDataUrl)) ||
    (proofType === 'ai_recap' && activeRecapCheck.verified) ||
    (proofType === 'ai_quiz' && quizPassed);

  const handleShrinkTask = async () => {
    setShrinkingTask(true);
    try {
      const result = await shrinkTaskRemote({
        goal: goalText,
        subject,
      });
      setTinyStep(result.firstStep);
      setTinyStepSource(result.source);
    } finally {
      setShrinkingTask(false);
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
      if (reqId === quizRequestRef.current) {
        setRemoteQuiz(result);
      }
    } finally {
      if (reqId === quizRequestRef.current) {
        setLoadingQuiz(false);
      }
    }
  };

  const handleVerifyRecap = async (): Promise<RemoteVerificationResult> => {
    const trimmed = recapText.trim();
    setVerifyingRecap(true);
    try {
      const result = await verifyRecapRemote({
        recap: trimmed,
        subject,
        goal: goalText.trim() || undefined,
        proofType: 'ai_recap',
      });
      setRecapRemote({ text: trimmed, result });
      return result;
    } finally {
      setVerifyingRecap(false);
    }
  };

  const handleStart = () => {
    if (!isDemoMode) {
      const withinFiveMins = Date.now() - setupOpenedAtRef.current <= 5 * 60 * 1000;
      setStartedFastBonus(withinFiveMins);
    }
    accumulatedRef.current = 0;
    segmentStartRef.current = Date.now();
    setElapsedSeconds(0);
    setHeartbeatConfirmedAt(0);
    setRunning(true);
    setStep('timer');
  };

  const handleToggleRunning = () => {
    if (running) {
      if (segmentStartRef.current !== null) {
        accumulatedRef.current += Math.floor((Date.now() - segmentStartRef.current) / 1000);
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
        ? Math.floor((Date.now() - segmentStartRef.current) / 1000)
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
      setPhotoError(
        err instanceof Error ? err.message : 'Please select a valid image file.'
      );
      e.target.value = '';
    } finally {
      setCompressingPhoto(false);
    }
  };

  const handlePublish = async () => {
    let resolvedRecapCheck = activeRecapCheck;
    if (
      proofType === 'ai_recap' &&
      recapText.trim().length > 0 &&
      (!recapRemote || recapRemote.text !== recapText.trim())
    ) {
      resolvedRecapCheck = await handleVerifyRecap();
    }

    const effectiveCanVerify =
      proofType === 'honor_only' ||
      (proofType === 'photo' && Boolean(photoDataUrl)) ||
      (proofType === 'ai_recap' && resolvedRecapCheck.verified) ||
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

    const summaryText =
      recapText.trim() ||
      (effectiveProof === 'ai_quiz'
        ? `Passed the ${subject} recall check on "${goalText.trim() || subject}".`
        : effectiveProof === 'photo'
        ? `Posted proof snapshot for ${goalText.trim() || subject}.`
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
      goalText: goalText.trim() || `${subject} focus block`,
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
        style: photoDataUrl
          ? 'custom_photo'
          : subject === 'CS Systems'
          ? 'code'
          : subject === 'Organic Chem'
          ? 'flashcards'
          : subject === 'Linear Algebra'
          ? 'notebook'
          : 'whiteboard',
        title: goalText.trim() || `${subject} Sprint`,
        subtitle: `${effectiveProof.replace('_', ' ').toUpperCase()} · ${formatMinutes(elapsedMinutes)}`,
        snippets: [
          summaryText.slice(0, 72) + (summaryText.length > 72 ? '...' : ''),
          finalAward.wasCapped
            ? `Daily cap hit — ${finalAward.billableMinutes}m counted`
            : `Billable: ${finalAward.billableMinutes}m at ${finalAward.verificationMultiplier}×`,
          finalAward.ignitionBonusPts > 0 ? '+30 Fast-Start Ignition Bonus!' : 'Keep the streak alive',
        ],
        accentColor: effectiveProof === 'honor_only' ? '#f59e0b' : '#8b5cf6',
        photoDataUrl,
      },
      vouchIds: [],
      capIds: [],
      bookmarked: false,
      comments: [],
    };

    onPublishReceipt(newReceipt, finalAward.rawMinutes, finalAward.ignitionBonusPts > 0);
    onClearPreferredPartner?.();
    // Reset composer
    setGoalText('');
    setTinyStep(null);
    setTinyStepSource(null);
    setRecapText('');
    setRecapRemote(null);
    setPhotoDataUrl(undefined);
    setPhotoMeta(null);
    setPhotoError(null);
    setSelectedQuizIdx(null);
    setRemoteQuiz(null);
    accumulatedRef.current = 0;
    segmentStartRef.current = null;
    setupOpenedAtRef.current = Date.now();
    setStartedFastBonus(true);
    setElapsedSeconds(0);
    setStep('setup');
  };

  return (
    <div className="bg-surface border-hairline border-b sm:rounded-xl sm:border animate-fade-up">
      {/* Instagram Composer-style header */}
      <div className="border-subtle flex items-center justify-between border-b px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="text-primary text-sm font-bold">
            {step === 'setup' && 'New Focus Block'}
            {step === 'timer' && 'Focusing Now'}
            {step === 'checkout' && '15s Proof Checkout'}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
              isDemoMode
                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {isDemoMode ? 'Demo' : 'Live'}
          </span>
        </div>
        <span className="text-secondary text-[11px] font-semibold">
          Today: {formatMinutes(currentUser.todayRawMinutes)} / {formatMinutes(squad.dailyCapMinutes)} cap
        </span>
      </div>

      {step === 'setup' && (
        <div className="space-y-5 p-5">
          {/* Fast-Start banner */}
          <div className="flex items-center justify-between gap-3 rounded-xl bg-gradient-to-r from-orange-500/10 via-pink-500/10 to-violet-500/10 p-3.5">
            <div className="flex items-center gap-2.5">
              <div className="ig-btn-gradient flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white">
                <Zap className="h-4 w-4" />
              </div>
              <div>
                <p className="text-primary text-xs font-extrabold">Fast-Start Ignition Bonus</p>
                <p className="text-secondary text-[11px]">
                  Start within 5 minutes to earn <span className="font-bold text-orange-500">+30 pts</span>.
                </p>
              </div>
            </div>
            {isDemoMode ? (
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-secondary">
                <input
                  type="checkbox"
                  checked={startedFastBonus}
                  onChange={(e) => setStartedFastBonus(e.target.checked)}
                  className="accent-[#0095f6]"
                />
                Eligible
              </label>
            ) : (
              <span className="shrink-0 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                Auto-tracked
              </span>
            )}
          </div>

          {/* Subject picker */}
          <div>
            <label className="text-secondary mb-2 block text-xs font-semibold">Subject</label>
            <div className="flex flex-wrap gap-2">
              {SUBJECT_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setSubject(opt)}
                  className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                    subject === opt
                      ? 'bg-[#0095f6] text-white shadow-sm'
                      : 'bg-elevated text-secondary hover:text-primary'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          {/* Goal input + Ignition Task Shrinker */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-secondary text-xs font-semibold">
                What will you actually finish?
              </label>
              <button
                type="button"
                disabled={shrinkingTask}
                onClick={handleShrinkTask}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#0095f6] hover:underline disabled:opacity-60"
              >
                {shrinkingTask ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wand2 className="h-3.5 w-3.5" />
                )}
                {shrinkingTask ? 'Shrinking...' : 'Shrink to 2 min'}
              </button>
            </div>
            <input
              type="text"
              value={goalText}
              onChange={(e) => setGoalText(e.target.value)}
              placeholder="e.g., Finish Problem Set #3 questions 1–4"
              className="bg-elevated border-hairline text-primary placeholder:text-muted w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none focus:border-[#0095f6]"
            />

            {tinyStep && (
              <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-xs">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-bold text-emerald-700 dark:text-emerald-300">
                      Ignore the rest — just do this first:
                    </span>
                    {tinyStepSource && <SourceBadge source={tinyStepSource} />}
                  </div>
                  <p className="text-primary mt-0.5">{tinyStep}</p>
                </div>
              </div>
            )}
          </div>

          {/* Co-Op awareness */}
          {coopPartner && (
            preferredPartner ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-violet-500/25 bg-violet-500/10 px-3 py-2 text-xs">
                <span className="text-primary font-medium">
                  🤝 Co-Op tagged with{' '}
                  <span className="font-bold text-violet-700 dark:text-violet-300">
                    @{preferredPartner.username}
                  </span>{' '}
                  — <span className="font-bold">+10% bonus</span> locked in!
                </span>
                {onClearPreferredPartner && (
                  <button
                    type="button"
                    onClick={onClearPreferredPartner}
                    aria-label="Clear co-op partner"
                    className="text-muted hover:text-primary rounded-full p-0.5 transition"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ) : (
              <p className="text-secondary text-xs">
                🤝 <span className="text-primary font-semibold">{coopPartner.username}</span> is live right now — starting now unlocks the <span className="font-bold text-violet-500">+10% Co-Op bonus</span>!
              </p>
            )
          )}

          {remainingCap === 0 && (
            <div className="flex items-start gap-2 rounded-xl bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                You already hit your {Math.round(squad.dailyCapMinutes / 60)}h daily cap! Extra time still saves privately to your history, worth 0 leaderboard pts.
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={handleStart}
            className="ig-btn-gradient w-full rounded-xl py-3 text-sm font-extrabold text-white shadow-md transition hover:opacity-95 active:scale-[0.99]"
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
          <div className="animate-fade-up flex flex-col items-center space-y-5 p-6 text-center">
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
                  strokeWidth="10"
                  className="text-neutral-200 dark:text-neutral-800"
                />
                <circle
                  cx="110"
                  cy="110"
                  r={ringRadius}
                  fill="none"
                  stroke="url(#focus-ring-grad)"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  className="transition-[stroke-dashoffset] duration-700 ease-linear"
                />
              </svg>
              <div className="absolute inset-4 flex flex-col items-center justify-center rounded-full">
                <span className="text-secondary text-xs font-bold uppercase tracking-wider">
                  {subject}
                </span>
                <span className="font-display text-primary mt-1 text-4xl font-extrabold tabular-nums">
                  {formatTimer(elapsedSeconds)}
                </span>
                <span
                  className={`mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                    running ? 'text-emerald-500' : 'text-amber-500'
                  }`}
                >
                  {running && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-ping" />}
                  {running ? 'Heartbeat Active' : 'Paused'}
                </span>
              </div>
            </div>

          <p className="text-secondary max-w-xs text-xs">
            {goalText.trim() || 'Stay focused for one honest block — then drop quick proof for the squad.'}
          </p>

          {needsHeartbeat && (
            <button
              type="button"
              onClick={() => setHeartbeatConfirmedAt(elapsedSeconds)}
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-4 py-1.5 text-xs font-bold text-white shadow-sm"
            >
              <CheckCircle2 className="h-4 w-4" /> Still going? Tap to confirm
            </button>
          )}

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={handleToggleRunning}
              className="bg-elevated text-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold transition hover:opacity-90"
            >
              {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {running ? 'Pause' : 'Resume'}
            </button>

            {isDemoMode && (
              <button
                type="button"
                onClick={handleFastForwardDemo}
                className="border-hairline text-secondary hover:text-primary inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-bold transition"
                title="Hackathon demo shortcut"
              >
                <FastForward className="h-4 w-4" /> Demo +25m
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (running && segmentStartRef.current !== null) {
                  accumulatedRef.current += Math.floor((Date.now() - segmentStartRef.current) / 1000);
                  segmentStartRef.current = null;
                  setElapsedSeconds(accumulatedRef.current);
                }
                setRunning(false);
                setStep('checkout');
              }}
              className="rounded-xl bg-[#0095f6] px-5 py-2.5 text-xs font-extrabold text-white transition hover:bg-[#1877f2]"
            >
              Finish & Post Proof
            </button>
          </div>
          </div>
        );
      })()}

      {step === 'checkout' && (
        <div className="space-y-4 p-5">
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
                className={`rounded-xl border p-2.5 text-left transition ${
                  proofType === opt.id
                    ? 'border-[#0095f6] bg-[#0095f6]/10'
                    : 'border-hairline bg-elevated/60 hover:bg-elevated'
                }`}
              >
                <p className="text-primary text-xs font-bold">{opt.label}</p>
                <p className="text-secondary text-[10px] font-medium">{opt.sub}</p>
              </button>
            ))}
          </div>

          {proofType === 'ai_recap' && (
            <div className="space-y-2">
              <textarea
                rows={3}
                value={recapText}
                onChange={(e) => setRecapText(e.target.value)}
                placeholder="In 1–2 sentences, explain one thing you solved or learned (e.g., why SN2 reactions invert stereochemistry)..."
                className="bg-elevated border-hairline text-primary placeholder:text-muted w-full rounded-xl border p-3 text-sm outline-none focus:border-[#0095f6]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p
                  className={`min-w-0 flex-1 text-xs font-medium ${
                    activeRecapCheck.verified
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-secondary'
                  }`}
                >
                  {activeRecapCheck.verified ? '✓ ' : 'Tip: '}
                  {activeRecapCheck.feedback}
                </p>
                <div className="flex items-center gap-1.5">
                  <SourceBadge source={activeRecapCheck.source} />
                  <button
                    type="button"
                    disabled={verifyingRecap || !recapText.trim()}
                    onClick={() => void handleVerifyRecap()}
                    className="inline-flex items-center gap-1 rounded-full bg-[#0095f6]/12 px-2.5 py-1 text-[10px] font-bold text-[#0095f6] transition hover:bg-[#0095f6]/20 disabled:opacity-45"
                  >
                    {verifyingRecap ? (
                      <>
                        <Loader2 className="h-3 w-3 animate-spin" /> Checking...
                      </>
                    ) : (
                      'Verify w/ AI'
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
                accept="image/*"
                onChange={handlePhotoUpload}
                className="hidden"
              />
              {photoDataUrl ? (
                <div className="relative overflow-hidden rounded-xl border border-emerald-500/40">
                  <img
                    src={photoDataUrl}
                    alt="Uploaded proof"
                    className="aspect-[4/3] w-full object-cover"
                  />
                  {photoMeta && (
                    <span className="absolute bottom-3 left-3 rounded-lg bg-black/70 px-2.5 py-1 text-[10px] font-bold text-emerald-300 backdrop-blur-sm">
                      Compressed · {photoMeta}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={compressingPhoto}
                    onClick={() => fileInputRef.current?.click()}
                    className="absolute bottom-3 right-3 rounded-lg bg-black/70 px-3 py-1.5 text-xs font-bold text-white backdrop-blur-sm disabled:opacity-60"
                  >
                    {compressingPhoto ? 'Compressing...' : 'Replace Photo'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={compressingPhoto}
                  onClick={() => fileInputRef.current?.click()}
                  className="border-hairline hover:border-[#0095f6] flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed py-10 text-center transition disabled:opacity-60"
                >
                  <div className="bg-elevated flex h-11 w-11 items-center justify-center rounded-full">
                    {compressingPhoto ? (
                      <Loader2 className="h-5 w-5 animate-spin text-[#0095f6]" />
                    ) : (
                      <Camera className="h-5 w-5 text-[#0095f6]" />
                    )}
                  </div>
                  <div>
                    <p className="text-primary text-sm font-bold">
                      {compressingPhoto
                        ? 'Compressing proof image...'
                        : 'Upload note or desk snapshot'}
                    </p>
                    <p className="text-secondary text-xs">
                      Auto-compressed · visible only to your 12-person squad
                    </p>
                  </div>
                  {!compressingPhoto && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#0095f6]/10 px-3 py-1 text-xs font-bold text-[#0095f6]">
                      <Upload className="h-3.5 w-3.5" /> Choose Image
                    </span>
                  )}
                </button>
              )}
              {photoError && (
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                  {photoError}
                </p>
              )}
            </div>
          )}

          {proofType === 'ai_quiz' && (
            <div className="bg-elevated space-y-2.5 rounded-xl p-4">
              <div className="flex items-center justify-between gap-2">
                <SourceBadge source={quiz.source} />
                <button
                  type="button"
                  disabled={loadingQuiz}
                  onClick={() => void handleLoadRemoteQuiz()}
                  className="text-secondary hover:text-primary inline-flex items-center gap-1 text-[11px] font-bold transition disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${loadingQuiz ? 'animate-spin' : ''}`} />
                  {loadingQuiz ? 'Generating...' : 'New Q'}
                </button>
              </div>
              <p className="text-primary text-sm font-bold">{quiz.question}</p>
              <div className="space-y-1.5">
                {quiz.options.map((opt, idx) => {
                  const selected = selectedQuizIdx === idx;
                  const isCorrect = idx === quiz.correctIndex;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setSelectedQuizIdx(idx)}
                      className={`w-full rounded-lg border px-3 py-2 text-left text-xs font-semibold transition ${
                        selected
                          ? isCorrect
                            ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-300'
                          : 'border-hairline bg-surface text-primary hover:border-[#0095f6]'
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
              {selectedQuizIdx !== null && (
                <p className="text-secondary text-xs">{quiz.explanation}</p>
              )}
            </div>
          )}

          {proofType === 'honor_only' && (
            <div className="rounded-xl bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-300">
              No shame when you're exhausted — Honor Only still saves your momentum at{' '}
              <strong>0.5× points</strong>. Verified sessions unlock 100%.
            </div>
          )}

          {/* Points Breakdown */}
          <div className="border-hairline flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3.5">
            <div>
              <p className="text-secondary text-[11px] font-semibold">
                {elapsedMinutes}m logged · {awardPreview.billableMinutes}m billable
                {awardPreview.wasCapped ? ' (daily cap!)' : ''}
              </p>
              <p className="text-primary text-xs font-medium">
                {awardPreview.basePts} base
                {awardPreview.ignitionBonusPts > 0 ? ` + ${awardPreview.ignitionBonusPts} ignition` : ''}
                {awardPreview.coopBonusPts > 0 ? ` + ${awardPreview.coopBonusPts} co-op` : ''}
              </p>
            </div>
            <div className="text-right">
              <span className="ig-text-gradient font-display text-2xl font-extrabold">
                +{awardPreview.totalAwardedPts}
              </span>
              <span className="text-muted ml-1 text-xs font-bold">pts</span>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setStep('timer')}
              className="bg-elevated text-primary rounded-xl px-4 py-3 text-xs font-bold"
            >
              Back
            </button>
            <button
              type="button"
              disabled={verifyingRecap || compressingPhoto}
              onClick={() => void handlePublish()}
              className="flex-1 rounded-xl bg-[#0095f6] py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#1877f2] disabled:opacity-60"
            >
              {verifyingRecap
                ? 'Verifying Recap...'
                : canVerify
                ? 'Share Receipt to Squad'
                : 'Share as Honor (0.5×)'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
