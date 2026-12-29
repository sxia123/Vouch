import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AVATAR_GRADIENTS,
  generateInviteCode,
  isSafeGradient,
  isSafeHexColor,
  sanitizeAppState,
} from '../src/lib/storage.ts';
import { isSafePhotoUrl } from '../src/lib/image.ts';

function makeValidMember(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    username: `user_${id}`,
    displayName: `User ${id}`,
    initials: 'UT',
    avatarGradient: AVATAR_GRADIENTS[0],
    major: 'CS',
    bio: 'Studying daily',
    streakDays: 2,
    baselineMinutesPerDay: 90,
    todayRawMinutes: 30,
    weekRawMinutes: 180,
    weekCappedMinutes: 150,
    daysActiveThisWeek: 3,
    weekBasePts: 150,
    weekFlatBonusPts: 30,
    sessionsCount: 3,
    dailyHistory: [60, 60, 60, 0, 0, 0, 0],
    ...overrides,
  };
}

describe('generateInviteCode', () => {
  it('generates VOUCH-XXXX codes using the safe unambiguous alphabet', () => {
    const codeRe = /^VOUCH-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const code = generateInviteCode();
      assert.match(code, codeRe);
      seen.add(code);
    }
    assert.ok(seen.size > 30, 'expected strong randomness across generated invite codes');
  });
});

describe('color, gradient, and photo URL validators', () => {
  it('validates safe gradients and rejects CSS injection', () => {
    assert.equal(isSafeGradient(AVATAR_GRADIENTS[0]), true);
    assert.equal(isSafeGradient('linear-gradient(135deg, #111111, #ffffff)'), true);
    assert.equal(isSafeGradient('url(https://evil.test/x)'), false);
    assert.equal(isSafeGradient('linear-gradient(135deg, red, blue)'), false);
    assert.equal(isSafeGradient(''), false);
  });

  it('validates strict hex colors and rejects style injection', () => {
    assert.equal(isSafeHexColor('#d62976'), true);
    assert.equal(isSafeHexColor('#fff'), true);
    assert.equal(isSafeHexColor('#10b98180'), true);
    assert.equal(isSafeHexColor('red;background:url(x)'), false);
    assert.equal(isSafeHexColor('rgb(0,0,0)'), false);
    assert.equal(isSafeHexColor('#12345'), false);
  });

  it('allows safe photo URLs and rejects credentials, SVG, and dangerous schemes', () => {
    assert.equal(isSafePhotoUrl('https://example.supabase.co/storage/v1/object/sign/a.jpg'), true);
    assert.equal(isSafePhotoUrl('http://localhost:5173/photo.png'), true);
    assert.equal(isSafePhotoUrl('http://127.0.0.1:54321/photo.webp'), true);
    assert.equal(isSafePhotoUrl('data:image/jpeg;base64,/9j/4AAQ'), true);
    assert.equal(isSafePhotoUrl('data:image/png;base64,iVBORw0KGgo='), true);
    assert.equal(isSafePhotoUrl('data:image/webp;base64,UklGR'), true);

    assert.equal(isSafePhotoUrl('https://user:pass@example.com/photo.jpg'), false);
    assert.equal(isSafePhotoUrl('https://user@example.com/photo.jpg'), false);
    assert.equal(isSafePhotoUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
    assert.equal(isSafePhotoUrl('javascript:alert(1)'), false);
    assert.equal(isSafePhotoUrl('http://evil.example/photo.jpg'), false);
    assert.equal(isSafePhotoUrl('blob:https://example.com/123'), false);
    assert.equal(isSafePhotoUrl('file:///etc/passwd'), false);
  });
});

describe('sanitizeAppState', () => {
  it('preserves 80-char major, clamps weekCappedMinutes, keeps one currentUser, caps at 12, and dedupes IDs', () => {
    const major80 = 'A'.repeat(80);
    const members = Array.from({ length: 15 }, (_, i) =>
      makeValidMember(`m${i}`, {
        isCurrentUser: i < 3,
        major: i === 0 ? `${major80}EXTRA` : 'Math',
        weekRawMinutes: 100,
        weekCappedMinutes: 250,
        avatarGradient: i === 0 ? 'url(https://evil.test/x)' : AVATAR_GRADIENTS[0],
      })
    );
    // Insert duplicate member id early
    members.splice(1, 0, makeValidMember('m0'));

    const raw = {
      squad: {
        id: 'sq-1',
        name: 'Night Owls',
        inviteCode: 'VOUCH-ABCD',
        maxMembers: 12,
        dailyCapMinutes: 360,
        weeklyCoopTargetPts: 2400,
      },
      members,
      receipts: [
        {
          id: 'r1',
          authorId: 'm0',
          subject: 'CS Systems',
          goalText: 'LRU cache',
          recapText: 'Done',
          durationMinutes: 60,
          billableMinutes: 0,
          wasCapped: true,
          awardedPts: 99,
          proofType: 'photo',
          verificationMultiplier: 0.73,
          startedFastBonus: true,
          coopVerified: true,
          createdAtLabel: '1m ago',
          timestampMs: 1000,
          visual: {
            style: 'code',
            title: 'Code',
            subtitle: '',
            snippets: ['a', 'a', 'b'],
            accentColor: 'red;background:url(x)',
            photoDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=',
          },
          vouchIds: ['m1', 'm1', 'm2'],
          capIds: ['m3', 'm3'],
          bookmarked: true,
          comments: [],
        },
        {
          id: 'r1',
          authorId: 'm1',
          subject: 'Duplicate',
          durationMinutes: 30,
          billableMinutes: 30,
          awardedPts: 30,
          proofType: 'photo',
          verificationMultiplier: 1,
        },
        {
          id: 'r2',
          authorId: 'm2',
          subject: 'Orgo',
          durationMinutes: 50,
          billableMinutes: 50,
          awardedPts: 50,
          proofType: 'ai_recap',
          verificationMultiplier: 0.1,
        },
        {
          id: 'r3',
          authorId: 'm3',
          subject: 'LinAlg',
          durationMinutes: 50,
          billableMinutes: 50,
          awardedPts: 500,
          proofType: 'ai_recap',
          verificationMultiplier: 0.9,
        },
      ],
      activities: [
        { id: 'a1', actorId: 'm0', type: 'vouch', text: 'vouched', timeLabel: '1m', bucket: 'Today' },
        { id: 'a1', actorId: 'm1', type: 'vouch', text: 'duplicate', timeLabel: '2m', bucket: 'Today' },
      ],
      viewedStoryIds: ['m0', 'm0', 'm1'],
    };

    const state = sanitizeAppState(raw);
    assert.ok(state);
    assert.equal(state.members.length, 12);
    assert.equal(state.members[0].major.length, 80);
    assert.equal(state.members[0].weekCappedMinutes, 100);
    assert.equal(state.members[0].avatarGradient, AVATAR_GRADIENTS[0]);
    assert.equal(
      state.members.filter((m) => m.isCurrentUser).length,
      1,
      'only one member may remain isCurrentUser'
    );
    assert.equal(new Set(state.members.map((m) => m.id)).size, 12);

    assert.equal(state.receipts.length, 3);
    assert.equal(state.receipts[0].verificationMultiplier, 0.5);
    assert.equal(state.receipts[0].awardedPts, 0);
    assert.equal(state.receipts[0].visual.accentColor, '#d62976');
    assert.equal(state.receipts[0].visual.photoDataUrl, undefined);
    assert.deepEqual(state.receipts[0].visual.snippets, ['a', 'b']);
    assert.deepEqual(state.receipts[0].vouchIds, ['m1', 'm2']);
    assert.deepEqual(state.receipts[0].capIds, ['m3']);

    assert.equal(state.receipts[1].verificationMultiplier, 0);
    assert.equal(state.receipts[1].awardedPts, 0);

    assert.equal(state.receipts[2].verificationMultiplier, 1);
    assert.equal(state.receipts[2].awardedPts, 50);

    assert.equal(state.activities.length, 1);
    assert.deepEqual(state.viewedStoryIds, ['m0', 'm1']);
  });

  it('rejects malformed payloads lacking squad or members', () => {
    assert.equal(sanitizeAppState(null), null);
    assert.equal(sanitizeAppState({ squad: { id: 'x' }, members: [] }), null);
    assert.equal(sanitizeAppState({ members: [makeValidMember('m1')] }), null);
  });
});
