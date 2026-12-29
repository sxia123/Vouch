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

const RECAP_STOPWORDS = new Set([
  'about', 'all', 'also', 'and', 'any', 'are', 'been', 'being', 'bit', 'but',
  'can', 'could', 'did', 'does', 'doing', 'for', 'from', 'get', 'got', 'had',
  'has', 'have', 'here', 'how', 'into', 'its', 'just', 'lot', 'lots', 'many',
  'more', 'much', 'not', 'off', 'onto', 'our', 'out', 'over', 'pretty', 'really',
  'should', 'some', 'stuff', 'than', 'that', 'the', 'their', 'then', 'there',
  'thing', 'things', 'this', 'today', 'very', 'was', 'were', 'what', 'when',
  'where', 'which', 'while', 'who', 'why', 'will', 'with', 'would', 'you', 'your',
]);

function countDistinctMeaningfulWords(text: string): number {
  const tokens = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const meaningful = new Set<string>();
  for (const token of tokens) {
    if (token.length >= 3 && !RECAP_STOPWORDS.has(token)) {
      meaningful.add(token);
    }
  }
  return meaningful.size;
}

/**
 * Lightweight client-side verification check mirroring /api/verify.
 * Ready to call the Vercel endpoint once GEMINI_API_KEY is configured.
 */
export function verifyRecapLocally(recapText: string): VerificationResult {
  const cleaned = recapText.trim();
  if (cleaned.length < 18) {
    return {
      verified: false,
      confidence: 0.25,
      feedback: 'Add one concrete detail about what you solved, read, or built.',
    };
  }

  const wordCount = cleaned.split(/\s+/).filter(Boolean).length;
  const distinctMeaningful = countDistinctMeaningfulWords(cleaned);
  const genericOnly =
    /^(studied|worked|did homework|reviewed notes|reviewed|finished|reading)\.?$/i.test(cleaned);
  const verified = !genericOnly && wordCount >= 5 && distinctMeaningful >= 4;

  return {
    verified,
    confidence: verified ? Math.min(0.95, Number((0.55 + wordCount * 0.02).toFixed(2))) : 0.35,
    feedback: verified
      ? 'Specific recap detected — session marked Verified (1.0x).'
      : 'Too vague. Mention a specific concept, problem number, or takeaway.',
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
  let firstStep: string;
  if (/\b(essay|paper|write)\b/.test(lower)) {
    firstStep = 'Create the doc, add 3 rough bullet headings, and type one messy opening sentence.';
  } else if (/\b(problem|problems|pset|math|lab)\b/.test(lower)) {
    firstStep = 'Copy just Problem #1 onto paper and underline what variables you are given.';
  } else if (/\b(read|chapter|lecture)\b/.test(lower)) {
    firstStep = 'Skim the section headings and write 1 question you expect the chapter to answer.';
  } else if (/\b(code|project|bug)\b/.test(lower)) {
    firstStep = 'Open the single target file, reproduce the output once, and add one TODO comment.';
  } else {
    const snippet = trimmed.length > 130 ? `${trimmed.slice(0, 127)}...` : trimmed;
    firstStep = `Set a 2-minute timer and finish just the very first bullet of "${snippet}".`;
  }
  return firstStep.slice(0, 200);
}
