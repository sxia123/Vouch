import type { VerificationResult } from '../types';

export interface RecallQuiz {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

const QUIZ_BANK: Record<string, RecallQuiz> = {
  'Organic Chem': {
    question: 'In an SN2 reaction, what happens to the stereochemistry at the chiral center?',
    options: ['Complete retention', 'Walden inversion', 'Racemic 50/50 mixture', 'No reaction'],
    correctIndex: 1,
    explanation: 'Backside attack inverts the tetrahedral geometry in a single concerted step.',
  },
  'CS Systems': {
    question: 'Which cache eviction policy removes the page that has gone unused for the longest time?',
    options: ['FIFO', 'MRU', 'LRU', 'Random'],
    correctIndex: 2,
    explanation: 'LRU (Least Recently Used) exploits temporal locality to keep hot pages resident.',
  },
  'Linear Algebra': {
    question: 'When is a square matrix A guaranteed to be invertible?',
    options: ['Trace(A) > 0', 'det(A) != 0', 'All entries are positive', 'It is symmetric'],
    correctIndex: 1,
    explanation: 'A non-zero determinant means full rank and linearly independent columns.',
  },
  'Econ 201': {
    question: 'What does a price ceiling set below the equilibrium price typically cause?',
    options: ['Market surplus', 'Shortage', 'Zero deadweight loss', 'Rightward supply shift'],
    correctIndex: 1,
    explanation: 'Quantity demanded exceeds quantity supplied at the artificially capped price.',
  },
  'Physics Lab': {
    question: 'If you double the length of a simple pendulum, what happens to its period T?',
    options: ['Halves', 'Multiplies by sqrt(2)', 'Doubles', 'Quadruples'],
    correctIndex: 1,
    explanation: 'T = 2π√(L/g), so period scales with the square root of length.',
  },
};

const QUIZ_BANK_MAP = new Map<string, RecallQuiz>(
  Object.entries(QUIZ_BANK).map(([key, quiz]) => [key.toLowerCase(), quiz])
);

export function getRecallQuiz(subject: string): RecallQuiz {
  const cleaned = subject.trim();
  const label = cleaned || 'General Study';
  const match = QUIZ_BANK_MAP.get(label.toLowerCase());
  return (
    match ?? {
      question: `Quick check: what makes a "${label}" study session count as active recall?`,
      options: [
        'Re-reading highlighted sentences silently',
        'Testing yourself before checking the answer',
        'Leaving the textbook open beside TikTok',
        'Watching lectures at 3x with no notes',
      ],
      correctIndex: 1,
      explanation: 'Retrieval practice builds stronger memory traces than passive re-reading.',
    }
  );
}

/**
 * Lightweight client-side verification check mirroring /api/verify.
 * Ready to call the Vercel endpoint once GEMINI_API_KEY is configured.
 */
export function verifyRecapLocally(recapText: string): VerificationResult {
  const cleaned = recapText.trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  const genericOnly = /^(studied|worked|reviewed|did homework|finished|reading)\.?$/i.test(cleaned);

  if (cleaned.length < 18 || words.length < 5 || genericOnly) {
    return {
      verified: false,
      confidence: 0.3,
      feedback: 'Too brief — name one concept, problem #, or takeaway so your squad knows it was real.',
    };
  }

  return {
    verified: true,
    confidence: Math.min(0.96, 0.6 + words.length * 0.02),
    feedback: 'Specific Teach-Back detected — verified for 1.0× points!',
  };
}

/**
 * "Ignition" mini-step generator: turns an intimidating task into a tiny 2-minute opener.
 */
export function shrinkTaskToFirstStep(goal: string): string {
  const trimmed = goal.trim();
  if (!trimmed) {
    return 'Open the assignment tab and write just your name + title (60 seconds).';
  }
  const lower = trimmed.toLowerCase();
  if (lower.includes('essay') || lower.includes('paper') || lower.includes('write')) {
    return 'Create the doc, add 3 rough bullet headings, and type one messy opening sentence.';
  }
  if (lower.includes('problem') || lower.includes('pset') || lower.includes('math') || lower.includes('lab')) {
    return 'Copy just Problem #1 onto paper and underline what variables you are given.';
  }
  if (lower.includes('read') || lower.includes('chapter') || lower.includes('lecture')) {
    return 'Skim the section headings and write 1 question you expect the chapter to answer.';
  }
  if (lower.includes('code') || lower.includes('project') || lower.includes('bug')) {
    return 'Open the single target file, reproduce the output once, and add one TODO comment.';
  }
  return `Set a 2-minute timer and finish just the very first bullet of "${trimmed}".`;
}
