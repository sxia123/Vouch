import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { POST } from '../api/verify.ts';

function makeRequest(
  url: string,
  body: unknown,
  options: {
    method?: string;
    headers?: Record<string, string>;
    rawBody?: string;
  } = {}
): Request {
  const method = options.method ?? 'POST';
  const headers = new Headers({ 'Content-Type': 'application/json', ...(options.headers ?? {}) });
  return new Request(url, {
    method,
    headers,
    body: method === 'GET' || method === 'HEAD' ? undefined : (options.rawBody ?? JSON.stringify(body)),
  });
}

describe('POST /api/verify', () => {
  it('returns 405 with Allow: POST for non-POST methods', async () => {
    const res = await POST(
      makeRequest('http://localhost:5173/api/verify', undefined, { method: 'GET' })
    );
    assert.equal(res.status, 405);
    assert.equal(res.headers.get('allow'), 'POST');
  });

  it('denies loopback origins on non-loopback production hosts and allows valid origins', async () => {
    const prodFromLocal = await POST(
      makeRequest(
        'https://vouch.vercel.app/api/verify',
        { mode: 'generate_quiz', subject: 'organic chem' },
        {
          headers: {
            Origin: 'http://localhost:3000',
            Host: 'localhost:3000',
            'x-forwarded-for': '198.51.100.10',
          },
        }
      )
    );
    assert.equal(prodFromLocal.status, 403);

    const prodFromEvil = await POST(
      makeRequest(
        'https://vouch.vercel.app/api/verify',
        { mode: 'generate_quiz', subject: 'organic chem' },
        {
          headers: {
            Origin: 'https://evil.example',
            'x-forwarded-for': '198.51.100.11',
          },
        }
      )
    );
    assert.equal(prodFromEvil.status, 403);

    const prodSameOrigin = await POST(
      makeRequest(
        'https://vouch.vercel.app/api/verify',
        { mode: 'generate_quiz', subject: 'organic chem' },
        {
          headers: {
            Origin: 'https://vouch.vercel.app',
            'x-forwarded-for': '198.51.100.12',
          },
        }
      )
    );
    assert.equal(prodSameOrigin.status, 200);

    const devLoopback = await POST(
      makeRequest(
        'http://localhost:5173/api/verify',
        { mode: 'generate_quiz', subject: 'organic chem' },
        {
          headers: {
            Origin: 'http://127.0.0.1:5173',
            'x-forwarded-for': '198.51.100.13',
          },
        }
      )
    );
    assert.equal(devLoopback.status, 200);
  });

  it('returns 413 for bodies exceeding 16 KB (declared or streamed)', async () => {
    const oversized = JSON.stringify({ mode: 'verify_recap', recap: 'x'.repeat(17 * 1024) });
    const declaredRes = await POST(
      makeRequest('http://localhost:5173/api/verify', null, {
        rawBody: oversized,
        headers: {
          'Content-Length': String(oversized.length),
          'x-forwarded-for': '198.51.100.20',
        },
      })
    );
    assert.equal(declaredRes.status, 413);

    const streamedRes = await POST(
      makeRequest('http://localhost:5173/api/verify', null, {
        rawBody: oversized,
        headers: { 'x-forwarded-for': '198.51.100.21' },
      })
    );
    assert.equal(streamedRes.status, 413);
  });

  it('returns 400 for invalid JSON, non-object payload, and unsupported mode', async () => {
    const badJson = await POST(
      makeRequest('http://localhost:5173/api/verify', null, {
        rawBody: '{not json',
        headers: { 'x-forwarded-for': '198.51.100.30' },
      })
    );
    assert.equal(badJson.status, 400);

    const arrPayload = await POST(
      makeRequest('http://localhost:5173/api/verify', ['bad'], {
        headers: { 'x-forwarded-for': '198.51.100.31' },
      })
    );
    assert.equal(arrPayload.status, 400);

    const badMode = await POST(
      makeRequest(
        'http://localhost:5173/api/verify',
        { mode: 'unknown_mode' },
        { headers: { 'x-forwarded-for': '198.51.100.32' } }
      )
    );
    assert.equal(badMode.status, 400);
  });

  it('serves aligned heuristic responses for all three modes', async () => {
    const originalKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      // verify_recap: repeated-word spam fails
      const spamRes = await POST(
        makeRequest(
          'http://localhost:5173/api/verify',
          { mode: 'verify_recap', recap: 'studied studied studied studied studied' },
          { headers: { 'x-forwarded-for': '198.51.100.40' } }
        )
      );
      assert.equal(spamRes.status, 200);
      const spamJson = (await spamRes.json()) as { verified: boolean; source: string };
      assert.equal(spamJson.verified, false);
      assert.equal(spamJson.source, 'heuristic');

      // verify_recap: concrete recap passes
      const goodRes = await POST(
        makeRequest(
          'http://localhost:5173/api/verify',
          {
            mode: 'verify_recap',
            recap: 'Implemented LRU cache eviction in TypeScript and fixed tail pointer bug',
          },
          { headers: { 'x-forwarded-for': '198.51.100.41' } }
        )
      );
      assert.equal(goodRes.status, 200);
      const goodJson = (await goodRes.json()) as { verified: boolean; source: string };
      assert.equal(goodJson.verified, true);
      assert.equal(goodJson.source, 'heuristic');

      // generate_quiz: case-insensitive QUIZ_BANK hit
      const quizRes = await POST(
        makeRequest(
          'http://localhost:5173/api/verify',
          { mode: 'generate_quiz', subject: 'organic chem' },
          { headers: { 'x-forwarded-for': '198.51.100.42' } }
        )
      );
      assert.equal(quizRes.status, 200);
      const quizJson = (await quizRes.json()) as {
        question: string;
        options: string[];
        source: string;
      };
      assert.match(quizJson.question, /SN2/i);
      assert.equal(quizJson.options.length, 4);
      assert.equal(quizJson.source, 'heuristic');

      // shrink_task: word-boundary check + 200-char cap
      const shrinkRes = await POST(
        makeRequest(
          'http://localhost:5173/api/verify',
          { mode: 'shrink_task', goal: 'Update syllabus' },
          { headers: { 'x-forwarded-for': '198.51.100.43' } }
        )
      );
      assert.equal(shrinkRes.status, 200);
      const shrinkJson = (await shrinkRes.json()) as { firstStep: string; source: string };
      assert.match(shrinkJson.firstStep, /very first bullet/);
      assert.equal(shrinkJson.source, 'heuristic');

      const longShrinkRes = await POST(
        makeRequest(
          'http://localhost:5173/api/verify',
          { mode: 'shrink_task', goal: 'X'.repeat(240) },
          { headers: { 'x-forwarded-for': '198.51.100.44' } }
        )
      );
      assert.equal(longShrinkRes.status, 200);
      const longShrinkJson = (await longShrinkRes.json()) as { firstStep: string };
      assert.ok(longShrinkJson.firstStep.length <= 200);
    } finally {
      if (originalKey === undefined) {
        delete process.env.GEMINI_API_KEY;
      } else {
        process.env.GEMINI_API_KEY = originalKey;
      }
    }
  });

  it('returns 429 with Retry-After after 20 requests/min from one IP', async () => {
    const ip = '203.0.113.99';
    let lastStatus = 0;
    for (let i = 0; i < 20; i++) {
      const res = await POST(
        makeRequest(
          'http://localhost:5173/api/verify',
          { mode: 'shrink_task', goal: 'Open notes' },
          { headers: { 'x-forwarded-for': ip } }
        )
      );
      lastStatus = res.status;
      assert.equal(res.status, 200);
    }
    assert.equal(lastStatus, 200);

    const blocked = await POST(
      makeRequest(
        'http://localhost:5173/api/verify',
        { mode: 'shrink_task', goal: 'Open notes' },
        { headers: { 'x-forwarded-for': ip } }
      )
    );
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
  });

  it('retries once on transient Gemini 503 before falling back to heuristic', async () => {
    const originalKey = process.env.GEMINI_API_KEY;
    const originalFetch = globalThis.fetch;
    let calls = 0;

    process.env.GEMINI_API_KEY = 'test-key';
    globalThis.fetch = async () => {
      calls += 1;
      if (calls === 1) {
        return new Response('temporary outage', { status: 503 });
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      verified: false,
                      confidence: 0.99,
                      feedback: 'Please connect this back to your study goal.',
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    try {
      const res = await POST(
        makeRequest(
          'http://localhost:5173/api/verify',
          {
            mode: 'verify_recap',
            subject: 'Econ 201',
            recap: 'My favorite cologne lasts eight hours and smells like pineapple and birch.',
          },
          { headers: { 'x-forwarded-for': '198.51.100.55' } }
        )
      );
      assert.equal(res.status, 200);
      assert.equal(calls, 2);
      const json = (await res.json()) as { verified: boolean; source: string; feedback: string };
      assert.equal(json.verified, false);
      assert.equal(json.source, 'gemini');
    } finally {
      globalThis.fetch = originalFetch;
      if (originalKey === undefined) {
        delete process.env.GEMINI_API_KEY;
      } else {
        process.env.GEMINI_API_KEY = originalKey;
      }
    }
  });
});
