import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FastForward,
  Pause,
  Play,
  ShieldAlert,
  Sparkles,
  Upload,
  Wand2,
  Zap,
} from 'lucide-react';
import type { Member, ProofType, Receipt, SquadConfig } from '../types';
import { SUBJECT_OPTIONS } from '../data/seed';
import { calculateSessionAward, formatMinutes, formatTimer } from '../lib/scoring';
import { getRecallQuiz, shrinkTaskToFirstStep, verifyRecapLocally } from '../lib/verify';

interface FocusStudioProps {
  currentUser: Member;
  squad: SquadConfig;
  liveSquadmates: Member[];
  isDemoMode: boolean;
  onPublishReceipt: (receipt: Receipt, durationMinutes: number, startedFastBonus: boolean) => void;
}

type StudioStep = 'setup' | 'timer' | 'checkout';

export function FocusStudio({
  currentUser,
  squad,
  liveSquadmates,
  isDemoMode,
  onPublishReceipt,
}: FocusStudioProps) {
  const [step, setStep] = useState<StudioStep>('setup');
  const [subject, setSubject] = useState(SUBJECT_OPTIONS[0]);
  const [goalText, setGoalText] = useState('');
  const [tinyStep, setTinyStep] = useState<string | null>(null);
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
  const [selectedQuizIdx, setSelectedQuizIdx] = useState<number | null>(null);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(undefined);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const quiz = useMemo(() => getRecallQuiz(subject), [subject]);
  const coopPartner = liveSquadmates[0];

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
  const recapCheck = verifyRecapLocally(recapText);
  const quizPassed = selectedQuizIdx === quiz.correctIndex;

  const canVerify =
    proofType === 'honor_only' ||
    (proofType === 'photo' && Boolean(photoDataUrl)) ||
    (proofType === 'ai_recap' && recapCheck.verified) ||
    (proofType === 'ai_quiz' && quizPassed);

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

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePublish = () => {
    const effectiveProof: ProofType = canVerify ? proofType : 'honor_only';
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
        ? 'Photo proof attached — Verified (1.0×).'
        : effectiveProof === 'ai_quiz'
        ? 'Passed 1-Q recall quiz — Verified (1.0×).'
        : effectiveProof === 'ai_recap'
        ? recapCheck.feedback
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
    // Reset composer
    setGoalText('');
    setTinyStep(null);
    setRecapText('');
    setPhotoDataUrl(undefined);
    setSelectedQuizIdx(null);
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
                onClick={() => setTinyStep(shrinkTaskToFirstStep(goalText))}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#0095f6] hover:underline"
              >
                <Wand2 className="h-3.5 w-3.5" />
                Shrink to 2 min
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
                <div>
                  <span className="font-bold text-emerald-700 dark:text-emerald-300">
                    Ignore the rest — just do this first:
                  </span>
                  <p className="text-primary mt-0.5">{tinyStep}</p>
                </div>
              </div>
            )}
          </div>

          {/* Co-Op awareness */}
          {coopPartner && (
            <p className="text-secondary text-xs">
              🤝 <span className="text-primary font-semibold">{coopPartner.username}</span> is live right now — starting now unlocks the <span className="font-bold text-violet-500">+10% Co-Op bonus</span>!
            </p>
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
                onClick={() => setProofType(opt.id)}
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
              <p
                className={`text-xs font-medium ${
                  recapCheck.verified
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-secondary'
                }`}
              >
                {recapCheck.verified ? '✓ ' : 'Tip: '}
                {recapCheck.feedback}
              </p>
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
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="absolute bottom-3 right-3 rounded-lg bg-black/70 px-3 py-1.5 text-xs font-bold text-white backdrop-blur-sm"
                  >
                    Replace Photo
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="border-hairline hover:border-[#0095f6] flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed py-10 text-center transition"
                >
                  <div className="bg-elevated flex h-11 w-11 items-center justify-center rounded-full">
                    <Camera className="h-5 w-5 text-[#0095f6]" />
                  </div>
                  <div>
                    <p className="text-primary text-sm font-bold">Upload note or desk snapshot</p>
                    <p className="text-secondary text-xs">Visible only to your 12-person squad</p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#0095f6]/10 px-3 py-1 text-xs font-bold text-[#0095f6]">
                    <Upload className="h-3.5 w-3.5" /> Choose Image
                  </span>
                </button>
              )}
            </div>
          )}

          {proofType === 'ai_quiz' && (
            <div className="bg-elevated space-y-2.5 rounded-xl p-4">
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
              onClick={handlePublish}
              className="flex-1 rounded-xl bg-[#0095f6] py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#1877f2]"
            >
              {canVerify ? 'Share Receipt to Squad' : 'Share as Honor (0.5×)'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
