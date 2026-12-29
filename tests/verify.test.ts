import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getRecallQuiz,
  shrinkTaskToFirstStep,
  verifyRecapLocally,
} from '../src/lib/verify.ts';
import { generateQuizRemote } from '../src/lib/verifyClient.ts';

describe('getRecallQuiz', () => {
  it('matches known subjects case-insensitively and falls back for unknown subjects', () => {
    const lower = getRecallQuiz('organic chem');
    assert.match(lower.question, /SN2/i);
    assert.equal(lower.correctIndex, 1);

    const upper = getRecallQuiz('  LINEAR ALGEBRA  ');
    assert.match(upper.question, /invertible/i);

    const fallback = getRecallQuiz('Art History');
    assert.match(fallback.question, /Art History/);
    assert.equal(fallback.options.length, 4);
  });
});

describe('verifyRecapLocally', () => {
  it('rejects short text, generic filler, stopwords, and repeated-word spam', () => {
    const shortRes = verifyRecapLocally('Did math problems');
    assert.equal(shortRes.verified, false);
    assert.equal(shortRes.confidence, 0.25);

    const repeatSpam = verifyRecapLocally('studied studied studied studied studied');
    assert.equal(repeatSpam.verified, false);
    assert.equal(repeatSpam.confidence, 0.35);

    const stopwordSpam = verifyRecapLocally('the and for with from this that have been');
    assert.equal(stopwordSpam.verified, false);
    assert.equal(stopwordSpam.confidence, 0.35);
  });

  it('verifies concrete recaps with 4+ distinct meaningful words and aligned confidence', () => {
    const text = 'Solved 4 SN2 stereochemistry problems and checked Walden inversion';
    const result = verifyRecapLocally(text);
    assert.equal(result.verified, true);
    assert.equal(result.confidence, Number((0.55 + 9 * 0.02).toFixed(2)));
    assert.equal(result.feedback, 'Specific recap detected — session marked Verified (1.0x).');
  });
});

describe('shrinkTaskToFirstStep', () => {
  it('uses word boundaries so substrings like syllabus/collaborate/already/thread/readiness do not mis-match', () => {
    assert.match(shrinkTaskToFirstStep('Update syllabus'), /very first bullet/);
    assert.match(shrinkTaskToFirstStep('Collaborate on notes'), /very first bullet/);
    assert.match(shrinkTaskToFirstStep('Already finished outline'), /very first bullet/);
    assert.match(shrinkTaskToFirstStep('Reply to thread'), /very first bullet/);
    assert.match(shrinkTaskToFirstStep('Readiness check'), /very first bullet/);
  });

  it('matches genuine category keywords and caps output at 200 chars', () => {
    assert.match(shrinkTaskToFirstStep('Finish physics lab'), /Problem #1/);
    assert.match(shrinkTaskToFirstStep('Read chapter 5'), /section headings/);
    assert.match(shrinkTaskToFirstStep('Write thesis essay'), /rough bullet headings/);
    assert.match(shrinkTaskToFirstStep('Fix auth bug'), /target file/);

    const veryLong = shrinkTaskToFirstStep('Z'.repeat(300));
    assert.ok(veryLong.length <= 200, `expected <= 200 chars, got ${veryLong.length}`);
  });
});

describe('generateQuizRemote duplicate option validation', () => {
  it('rejects duplicate case-insensitive options from /api/verify and falls back locally', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          question: 'Test question?',
          options: ['Alpha', 'alpha ', 'Beta', 'Gamma'],
          correctIndex: 0,
          explanation: 'Duplicate option should fail.',
          source: 'gemini',
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      );

    try {
      const quiz = await generateQuizRemote({ subject: 'organic chem' });
      assert.equal(quiz.source, 'local');
      assert.match(quiz.question, /SN2/i);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('accepts valid unique quiz options from /api/verify', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          question: 'Unique quiz?',
          options: ['Alpha', 'Beta', 'Gamma', 'Delta'],
          correctIndex: 2,
          explanation: 'Gamma is correct.',
          source: 'gemini',
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      );

    try {
      const quiz = await generateQuizRemote({ subject: 'organic chem' });
      assert.equal(quiz.source, 'gemini');
      assert.equal(quiz.question, 'Unique quiz?');
      assert.equal(quiz.correctIndex, 2);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
