/**
 * Vercel Serverless Function scaffold for proof-of-work verification.
 * Ready to connect to Gemini API via process.env.GEMINI_API_KEY.
 */
interface VerifyRequestBody {
  subject?: string;
  goal?: string;
  recap?: string;
  proofType?: 'ai_recap' | 'ai_quiz';
  quizAnswer?: string;
}

export async function POST(request: Request): Promise<Response> {
  try {
    const body = (await request.json()) as VerifyRequestBody;
    const text = (body.recap ?? body.quizAnswer ?? '').trim();

    if (text.length < 18) {
      return Response.json(
        {
          verified: false,
          confidence: 0.25,
          feedback: 'Add one concrete detail about what you solved, read, or built.',
          source: 'heuristic',
        },
        { status: 200 }
      );
    }

    const wordCount = text.split(/\s+/).filter(Boolean).length;
    const hasGenericOnly = /^(studied|worked|did homework|reviewed notes)\.?$/i.test(text);

    const verified = !hasGenericOnly && wordCount >= 6;
    return Response.json(
      {
        verified,
        confidence: verified ? Math.min(0.95, 0.55 + wordCount * 0.02) : 0.35,
        feedback: verified
          ? 'Specific recap detected — session marked Verified (1.0x).'
          : 'Too vague. Mention a specific concept, problem number, or takeaway.',
        source: 'heuristic',
      },
      { status: 200 }
    );
  } catch {
    return Response.json(
      {
        verified: false,
        confidence: 0,
        feedback: 'Invalid request body. Fallback to Honor Only (0.5x).',
        source: 'error',
      },
      { status: 400 }
    );
  }
}
