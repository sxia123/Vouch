import type { VerificationResult } from '../types';
import {
  getRecallQuiz,
  shrinkTaskToFirstStep,
  verifyRecapLocally,
  type RecallQuiz,
} from './verify.ts';

export type VerifySource = 'gemini' | 'heuristic' | 'local';

export interface VerifyRecapParams {
  recap: string;
  subject?: string;
  goal?: string;
  proofType?: 'ai_recap' | 'ai_quiz';
  quizAnswer?: string;
  timeoutMs?: number;
}

export interface RemoteVerificationResult extends VerificationResult {
  source: VerifySource;
}

export interface GenerateQuizParams {
  subject: string;
  goal?: string;
  timeoutMs?: number;
}

export interface RemoteRecallQuiz extends RecallQuiz {
  source: VerifySource;
}

export interface ShrinkTaskParams {
  goal: string;
  subject?: string;
  timeoutMs?: number;
}

export interface ShrinkTaskResult {
  firstStep: string;
  source: VerifySource;
}

const VERIFY_ENDPOINT = '/api/verify';
const DEFAULT_TIMEOUT_MS = 16000;

async function postVerifyApi(
  payload: Record<string, unknown>,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<unknown | null> {
  const safeTimeout =
    Number.isFinite(timeoutMs) && timeoutMs > 0
      ? Math.min(timeoutMs, 30_000)
      : DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), safeTimeout);

  try {
    const response = await fetch(VERIFY_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      signal: controller.signal,
      body: JSON.stringify(payload),
    });

    if (!response.ok) return null;

    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) return null;

    return await response.json();
  } catch {
    return null;
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

function normalizeSource(value: unknown): VerifySource {
  return value === 'gemini' || value === 'heuristic' ? value : 'heuristic';
}

function isVerifyResponse(value: unknown): value is {
  verified: boolean;
  confidence: number;
  feedback: string;
  source?: unknown;
} {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.verified === 'boolean' &&
    typeof record.confidence === 'number' &&
    Number.isFinite(record.confidence) &&
    typeof record.feedback === 'string' &&
    record.feedback.trim().length > 0
  );
}

function isQuizResponse(value: unknown): value is {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  source?: unknown;
} {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  if (
    typeof record.question !== 'string' ||
    record.question.trim().length === 0 ||
    typeof record.explanation !== 'string' ||
    record.explanation.trim().length === 0 ||
    typeof record.correctIndex !== 'number' ||
    !Number.isInteger(record.correctIndex) ||
    record.correctIndex < 0 ||
    record.correctIndex > 3 ||
    !Array.isArray(record.options) ||
    record.options.length !== 4
  ) {
    return false;
  }
  const normalizedOptions = record.options.map((opt) =>
    typeof opt === 'string' ? opt.trim().toLowerCase() : ''
  );
  if (normalizedOptions.some((opt) => opt.length === 0)) return false;
  return new Set(normalizedOptions).size === 4;
}

function isShrinkResponse(value: unknown): value is {
  firstStep: string;
  source?: unknown;
} {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.firstStep === 'string' && record.firstStep.trim().length > 0;
}

/**
 * Calls `/api/verify` (mode: 'verify_recap') with a timeout and falls back
 * seamlessly to `verifyRecapLocally` if offline or serverless functions are unavailable.
 */
export async function verifyRecapRemote(
  params: VerifyRecapParams
): Promise<RemoteVerificationResult> {
  const text = (params.recap || params.quizAnswer || '').trim();
  if (!text) {
    return {
      ...verifyRecapLocally(''),
      source: 'local',
    };
  }

  const data = await postVerifyApi(
    {
      mode: 'verify_recap',
      subject: params.subject,
      goal: params.goal,
      recap: params.recap,
      proofType: params.proofType ?? 'ai_recap',
      quizAnswer: params.quizAnswer,
    },
    params.timeoutMs
  );

  if (isVerifyResponse(data)) {
    return {
      verified: data.verified,
      confidence: Math.min(1, Math.max(0, data.confidence)),
      feedback: data.feedback,
      source: normalizeSource(data.source),
    };
  }

  return {
    ...verifyRecapLocally(text),
    source: 'local',
  };
}

/**
 * Calls `/api/verify` (mode: 'generate_quiz') with a timeout and falls back
 * seamlessly to `getRecallQuiz` if offline or serverless functions are unavailable.
 */
export async function generateQuizRemote(
  params: GenerateQuizParams
): Promise<RemoteRecallQuiz> {
  const subject = params.subject.trim();
  if (!subject) {
    return {
      ...getRecallQuiz('General Study'),
      source: 'local',
    };
  }

  const data = await postVerifyApi(
    {
      mode: 'generate_quiz',
      subject,
      goal: params.goal,
    },
    params.timeoutMs
  );

  if (isQuizResponse(data)) {
    return {
      question: data.question,
      options: data.options,
      correctIndex: data.correctIndex,
      explanation: data.explanation,
      source: normalizeSource(data.source),
    };
  }

  return {
    ...getRecallQuiz(subject),
    source: 'local',
  };
}

/**
 * Calls `/api/verify` (mode: 'shrink_task') with a timeout and falls back
 * seamlessly to `shrinkTaskToFirstStep` if offline or serverless functions are unavailable.
 */
export async function shrinkTaskRemote(
  params: ShrinkTaskParams
): Promise<ShrinkTaskResult> {
  const goal = params.goal.trim();
  if (!goal) {
    return {
      firstStep: shrinkTaskToFirstStep(''),
      source: 'local',
    };
  }

  const data = await postVerifyApi(
    {
      mode: 'shrink_task',
      subject: params.subject,
      goal,
    },
    params.timeoutMs
  );

  if (isShrinkResponse(data)) {
    return {
      firstStep: data.firstStep,
      source: normalizeSource(data.source),
    };
  }

  return {
    firstStep: shrinkTaskToFirstStep(goal),
    source: 'local',
  };
}
