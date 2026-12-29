import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BASELINE_FLOOR_MINUTES,
  CONSISTENCY_BONUS_PTS,
  CONSISTENCY_MIN_DAYS,
  FAST_START_WINDOW_MS,
  IGNITION_BONUS_PTS,
  IGNITION_MIN_MINUTES,
  MAX_IMPROVEMENT_BONUS,
  calculateSessionAward,
  calculateWeeklyLeaderboard,
  formatMinutes,
  formatTimer,
} from '../src/lib/scoring.ts';
import type { Member, ProofType } from '../src/types.ts';

function makeMember(overrides: Partial<Member> = {}): Member {
  return {
    id: 'm1',
    username: 'tester',
    displayName: 'Test User',
    initials: 'TU',
    avatarGradient: 'from-pink-500 to-amber-400',
    major: 'CS',
    bio: '',
    streakDays: 3,
    baselineMinutesPerDay: 90,
    todayRawMinutes: 0,
    weekRawMinutes: 300,
    weekCappedMinutes: 300,
    daysActiveThisWeek: 3,
    weekBasePts: 300,
    weekFlatBonusPts: 0,
    sessionsCount: 5,
    dailyHistory: [60, 60, 60, 60, 60, 0, 0],
    ...overrides,
  };
}

describe('scoring constants', () => {
  it('matches documented fairness thresholds', () => {
    assert.equal(BASELINE_FLOOR_MINUTES, 60);
    assert.equal(MAX_IMPROVEMENT_BONUS, 0.25);
    assert.equal(IGNITION_BONUS_PTS, 30);
    assert.equal(IGNITION_MIN_MINUTES, 10);
    assert.equal(FAST_START_WINDOW_MS, 5 * 60 * 1000);
    assert.equal(CONSISTENCY_BONUS_PTS, 40);
    assert.equal(CONSISTENCY_MIN_DAYS, 4);
  });
});

describe('calculateSessionAward', () => {
  it('awards full 1.0x base points for all verified proof types', () => {
    const verifiedTypes: ProofType[] = ['photo', 'ai_recap', 'ai_quiz'];
    for (const proofType of verifiedTypes) {
      const result = calculateSessionAward({
        durationMinutes: 50,
        todayRawMinutesSoFar: 60,
        dailyCapMinutes: 360,
        proofType,
        startedFastBonus: false,
        coopVerified: false,
      });

      assert.equal(result.rawMinutes, 50);
      assert.equal(result.billableMinutes, 50);
      assert.equal(result.wasCapped, false);
      assert.equal(result.verificationMultiplier, 1.0);
      assert.equal(result.basePts, 50);
      assert.equal(result.ignitionBonusPts, 0);
      assert.equal(result.coopBonusPts, 0);
      assert.equal(result.totalAwardedPts, 50);
    }
  });

  it('applies 0.5x multiplier with standard rounding for honor_only sessions', () => {
    const odd = calculateSessionAward({
      durationMinutes: 45,
      todayRawMinutesSoFar: 0,
      dailyCapMinutes: 360,
      proofType: 'honor_only',
      startedFastBonus: false,
      coopVerified: false,
    });
    assert.equal(odd.verificationMultiplier, 0.5);
    assert.equal(odd.basePts, 23);
    assert.equal(odd.totalAwardedPts, 23);

    const even = calculateSessionAward({
      durationMinutes: 40,
      todayRawMinutesSoFar: 0,
      dailyCapMinutes: 360,
      proofType: 'honor_only',
      startedFastBonus: false,
      coopVerified: false,
    });
    assert.equal(even.basePts, 20);

    const tiny = calculateSessionAward({
      durationMinutes: 1,
      todayRawMinutesSoFar: 0,
      dailyCapMinutes: 360,
      proofType: 'honor_only',
      startedFastBonus: false,
      coopVerified: false,
    });
    assert.equal(tiny.basePts, 1);
  });

  it('clamps duration to at least 1 minute and rounds fractional durations', () => {
    const zero = calculateSessionAward({
      durationMinutes: 0,
      todayRawMinutesSoFar: 0,
      dailyCapMinutes: 360,
      proofType: 'photo',
      startedFastBonus: false,
      coopVerified: false,
    });
    assert.equal(zero.rawMinutes, 1);
    assert.equal(zero.billableMinutes, 1);

    const fractional = calculateSessionAward({
      durationMinutes: 24.6,
      todayRawMinutesSoFar: 0,
      dailyCapMinutes: 360,
      proofType: 'photo',
      startedFastBonus: false,
      coopVerified: false,
    });
    assert.equal(fractional.rawMinutes, 25);
    assert.equal(fractional.billableMinutes, 25);
  });

  it('clamps billable minutes mid-session when crossing the daily cap', () => {
    const verified = calculateSessionAward({
      durationMinutes: 60,
      todayRawMinutesSoFar: 330,
      dailyCapMinutes: 360,
      proofType: 'ai_recap',
      startedFastBonus: true,
      coopVerified: true,
    });
    assert.equal(verified.rawMinutes, 60);
    assert.equal(verified.billableMinutes, 30);
    assert.equal(verified.wasCapped, true);
    assert.equal(verified.basePts, 30);
    assert.equal(verified.ignitionBonusPts, 30);
    assert.equal(verified.coopBonusPts, 3);
    assert.equal(verified.totalAwardedPts, 63);

    const honor = calculateSessionAward({
      durationMinutes: 40,
      todayRawMinutesSoFar: 335,
      dailyCapMinutes: 360,
      proofType: 'honor_only',
      startedFastBonus: false,
      coopVerified: false,
    });
    assert.equal(honor.billableMinutes, 25);
    assert.equal(honor.wasCapped, true);
    assert.equal(honor.basePts, 13);
    assert.equal(honor.totalAwardedPts, 13);
  });

  it('does not flag wasCapped when ending exactly on the daily cap', () => {
    const exact = calculateSessionAward({
      durationMinutes: 60,
      todayRawMinutesSoFar: 300,
      dailyCapMinutes: 360,
      proofType: 'photo',
      startedFastBonus: false,
      coopVerified: false,
    });
    assert.equal(exact.billableMinutes, 60);
    assert.equal(exact.wasCapped, false);
    assert.equal(exact.totalAwardedPts, 60);
  });

  it('awards 0 points and suppresses all bonuses when remaining cap is 0 or negative', () => {
    for (const todayRawMinutesSoFar of [360, 425]) {
      const result = calculateSessionAward({
        durationMinutes: 45,
        todayRawMinutesSoFar,
        dailyCapMinutes: 360,
        proofType: 'photo',
        startedFastBonus: true,
        coopVerified: true,
      });

      assert.equal(result.rawMinutes, 45);
      assert.equal(result.billableMinutes, 0);
      assert.equal(result.wasCapped, true);
      assert.equal(result.basePts, 0);
      assert.equal(result.ignitionBonusPts, 0);
      assert.equal(result.coopBonusPts, 0);
      assert.equal(result.totalAwardedPts, 0);
    }
  });

  it('adds Ignition +30 bonus only for 10+ minute sessions with billable minutes', () => {
    for (const shortMins of [1, 9]) {
      const shortVerified = calculateSessionAward({
        durationMinutes: shortMins,
        todayRawMinutesSoFar: 0,
        dailyCapMinutes: 360,
        proofType: 'ai_quiz',
        startedFastBonus: true,
        coopVerified: false,
      });
      assert.equal(shortVerified.ignitionBonusPts, 0);
      assert.equal(shortVerified.totalAwardedPts, shortMins);

      const shortHonor = calculateSessionAward({
        durationMinutes: shortMins,
        todayRawMinutesSoFar: 0,
        dailyCapMinutes: 360,
        proofType: 'honor_only',
        startedFastBonus: true,
        coopVerified: false,
      });
      assert.equal(shortHonor.ignitionBonusPts, 0);
      assert.equal(shortHonor.totalAwardedPts, Math.round(shortMins * 0.5));
    }

    const tenVerified = calculateSessionAward({
      durationMinutes: 10,
      todayRawMinutesSoFar: 0,
      dailyCapMinutes: 360,
      proofType: 'ai_quiz',
      startedFastBonus: true,
      coopVerified: false,
    });
    assert.equal(tenVerified.basePts, 10);
    assert.equal(tenVerified.ignitionBonusPts, 30);
    assert.equal(tenVerified.totalAwardedPts, 40);

    const tenHonor = calculateSessionAward({
      durationMinutes: 10,
      todayRawMinutesSoFar: 0,
      dailyCapMinutes: 360,
      proofType: 'honor_only',
      startedFastBonus: true,
      coopVerified: false,
    });
    assert.equal(tenHonor.basePts, 5);
    assert.equal(tenHonor.ignitionBonusPts, 15);
    assert.equal(tenHonor.totalAwardedPts, 20);

    const tenCapped = calculateSessionAward({
      durationMinutes: 10,
      todayRawMinutesSoFar: 360,
      dailyCapMinutes: 360,
      proofType: 'photo',
      startedFastBonus: true,
      coopVerified: false,
    });
    assert.equal(tenCapped.billableMinutes, 0);
    assert.equal(tenCapped.ignitionBonusPts, 0);
    assert.equal(tenCapped.totalAwardedPts, 0);

    const result = calculateSessionAward({
      durationMinutes: 25,
      todayRawMinutesSoFar: 0,
      dailyCapMinutes: 360,
      proofType: 'ai_quiz',
      startedFastBonus: true,
      coopVerified: false,
    });
    assert.equal(result.basePts, 25);
    assert.equal(result.ignitionBonusPts, 30);
    assert.equal(result.coopBonusPts, 0);
    assert.equal(result.totalAwardedPts, 55);
  });

  it('adds Co-Op +10% rounded bonus based on post-multiplier basePts', () => {
    const roundUp = calculateSessionAward({
      durationMinutes: 55,
      todayRawMinutesSoFar: 0,
      dailyCapMinutes: 360,
      proofType: 'photo',
      startedFastBonus: false,
      coopVerified: true,
    });
    assert.equal(roundUp.basePts, 55);
    assert.equal(roundUp.coopBonusPts, 6);
    assert.equal(roundUp.totalAwardedPts, 61);

    const roundDown = calculateSessionAward({
      durationMinutes: 54,
      todayRawMinutesSoFar: 0,
      dailyCapMinutes: 360,
      proofType: 'photo',
      startedFastBonus: false,
      coopVerified: true,
    });
    assert.equal(roundDown.basePts, 54);
    assert.equal(roundDown.coopBonusPts, 5);
    assert.equal(roundDown.totalAwardedPts, 59);

    const honorCoop = calculateSessionAward({
      durationMinutes: 45,
      todayRawMinutesSoFar: 0,
      dailyCapMinutes: 360,
      proofType: 'honor_only',
      startedFastBonus: true,
      coopVerified: true,
    });
    // basePts = Math.round(45 * 0.5) = 23; ign = Math.round(30 * 0.5) = 15; coop = Math.round(23 * 0.1) = 2
    assert.equal(honorCoop.basePts, 23);
    assert.equal(honorCoop.ignitionBonusPts, 15);
    assert.equal(honorCoop.coopBonusPts, 2);
    assert.equal(honorCoop.totalAwardedPts, 40);

    const block25Verified = calculateSessionAward({
      durationMinutes: 25,
      todayRawMinutesSoFar: 0,
      dailyCapMinutes: 360,
      proofType: 'ai_recap',
      startedFastBonus: true,
      coopVerified: true,
    });
    // 25 + 30 + 3 = 58
    assert.equal(block25Verified.totalAwardedPts, 58);

    const block25Honor = calculateSessionAward({
      durationMinutes: 25,
      todayRawMinutesSoFar: 0,
      dailyCapMinutes: 360,
      proofType: 'honor_only',
      startedFastBonus: true,
      coopVerified: true,
    });
    // 13 + 15 + 1 = 29 (half of 58)
    assert.equal(block25Honor.basePts, 13);
    assert.equal(block25Honor.ignitionBonusPts, 15);
    assert.equal(block25Honor.coopBonusPts, 1);
    assert.equal(block25Honor.totalAwardedPts, 29);
  });
});

describe('calculateWeeklyLeaderboard', () => {
  it('enforces the 60-minute baseline floor to prevent sandbagging', () => {
    const zeroBaseline = makeMember({
      id: 'zero',
      baselineMinutesPerDay: 0,
      weekCappedMinutes: 300, // 60/day over 5 days -> 0% above floor
      weekBasePts: 300,
    });
    const lowBaseline = makeMember({
      id: 'low',
      baselineMinutesPerDay: 25,
      weekCappedMinutes: 330, // 66/day over 5 days -> +10% above 60m floor
      weekBasePts: 330,
    });
    const highBaseline = makeMember({
      id: 'high',
      baselineMinutesPerDay: 120,
      weekCappedMinutes: 660, // 132/day over 5 days -> +10% above 120m baseline
      weekBasePts: 660,
    });

    const board = calculateWeeklyLeaderboard([zeroBaseline, lowBaseline, highBaseline], 5);
    const byId = Object.fromEntries(board.map((e) => [e.member.id, e]));

    assert.equal(byId.zero.baselineFloorMinutes, 60);
    assert.equal(byId.zero.currentWeekAvgMinutes, 60);
    assert.equal(byId.zero.deltaRatio, 0);
    assert.equal(byId.zero.improvementPct, 0);
    assert.equal(byId.zero.improvementBonusPts, 0);

    assert.equal(byId.low.baselineFloorMinutes, 60);
    assert.equal(byId.low.currentWeekAvgMinutes, 66);
    assert.equal(byId.low.improvementPct, 10);
    assert.equal(byId.low.improvementBonusPts, 33);

    assert.equal(byId.high.baselineFloorMinutes, 120);
    assert.equal(byId.high.currentWeekAvgMinutes, 132);
    assert.equal(byId.high.improvementPct, 10);
    assert.equal(byId.high.improvementBonusPts, 66);
  });

  it('caps the improvement bonus at +25% and never goes below 0%', () => {
    const surge = makeMember({
      id: 'surge',
      baselineMinutesPerDay: 60,
      weekCappedMinutes: 1000, // 200/day -> raw +233%, capped at +25%
      weekBasePts: 500,
    });
    const slump = makeMember({
      id: 'slump',
      baselineMinutesPerDay: 150,
      weekCappedMinutes: 250, // 50/day -> raw -67%, clamped at 0%
      weekBasePts: 250,
    });

    const board = calculateWeeklyLeaderboard([slump, surge], 5);
    const byId = Object.fromEntries(board.map((e) => [e.member.id, e]));

    assert.equal(byId.surge.deltaRatio, 0.25);
    assert.equal(byId.surge.improvementPct, 25);
    assert.equal(byId.surge.improvementBonusPts, 125);
    assert.equal(byId.surge.totalPts, 625);

    assert.equal(byId.slump.deltaRatio, 0);
    assert.equal(byId.slump.improvementPct, 0);
    assert.equal(byId.slump.improvementBonusPts, 0);
    assert.equal(byId.slump.totalPts, 250);
  });

  it('awards +40 consistency bonus strictly for >= 4 active days', () => {
    const threeDays = makeMember({ id: 'd3', daysActiveThisWeek: 3, weekBasePts: 300 });
    const fourDays = makeMember({ id: 'd4', daysActiveThisWeek: 4, weekBasePts: 300 });
    const sevenDays = makeMember({ id: 'd7', daysActiveThisWeek: 7, weekBasePts: 300 });

    const board = calculateWeeklyLeaderboard([threeDays, fourDays, sevenDays], 5);
    const byId = Object.fromEntries(board.map((e) => [e.member.id, e]));

    assert.equal(byId.d3.consistencyQualified, false);
    assert.equal(byId.d3.totalPts, 300);

    assert.equal(byId.d4.consistencyQualified, true);
    assert.equal(byId.d4.totalPts, 340);

    assert.equal(byId.d7.consistencyQualified, true);
    assert.equal(byId.d7.totalPts, 340);
  });

  it('includes flat bonuses, sorts descending by totalPts, and assigns 1-based ranks', () => {
    const alice = makeMember({
      id: 'alice',
      baselineMinutesPerDay: 100,
      weekCappedMinutes: 500, // 100/day -> 0%
      weekBasePts: 400,
      weekFlatBonusPts: 60,
      daysActiveThisWeek: 5, // +40
    }); // 500 total
    const bob = makeMember({
      id: 'bob',
      baselineMinutesPerDay: 60,
      weekCappedMinutes: 450, // 90/day -> +25% cap
      weekBasePts: 450,
      weekFlatBonusPts: 90,
      daysActiveThisWeek: 4, // +40
    }); // 450 + 90 + 113 + 40 = 693 total
    const cara = makeMember({
      id: 'cara',
      baselineMinutesPerDay: 60,
      weekCappedMinutes: 300,
      weekBasePts: 300,
      weekFlatBonusPts: 0,
      daysActiveThisWeek: 2,
    }); // 300 total

    const board = calculateWeeklyLeaderboard([alice, cara, bob], 5);
    assert.deepEqual(
      board.map((e) => ({ id: e.member.id, rank: e.rank, totalPts: e.totalPts })),
      [
        { id: 'bob', rank: 1, totalPts: 693 },
        { id: 'alice', rank: 2, totalPts: 500 },
        { id: 'cara', rank: 3, totalPts: 300 },
      ]
    );
  });

  it('clamps daysElapsedInWeek to [1, 7] and handles empty input', () => {
    assert.deepEqual(calculateWeeklyLeaderboard([]), []);

    const member = makeMember({
      baselineMinutesPerDay: 60,
      weekCappedMinutes: 140,
      weekBasePts: 140,
      daysActiveThisWeek: 1,
    });

    const low = calculateWeeklyLeaderboard([member], 0);
    assert.equal(low[0].currentWeekAvgMinutes, 140); // divided by 1

    const high = calculateWeeklyLeaderboard([member], 14);
    assert.equal(high[0].currentWeekAvgMinutes, 20); // divided by 7
  });
});

describe('format helpers', () => {
  it('formats minutes and timers cleanly', () => {
    assert.equal(formatMinutes(0), '0m');
    assert.equal(formatMinutes(45), '45m');
    assert.equal(formatMinutes(60), '1h');
    assert.equal(formatMinutes(125), '2h 5m');
    assert.equal(formatTimer(0), '00:00');
    assert.equal(formatTimer(65), '01:05');
    assert.equal(formatTimer(-5), '00:00');
    assert.equal(formatMinutes(Number.NaN), '0m');
    assert.equal(formatMinutes(Number.POSITIVE_INFINITY), '0m');
    assert.equal(formatTimer(Number.NaN), '00:00');
    assert.equal(formatTimer(Number.NEGATIVE_INFINITY), '00:00');
  });
});

describe('scoring edge cases (F09)', () => {
  it('ignores prototype keys on proofType and falls back to 0.5x finite points', () => {
    for (const badKey of ['toString', 'constructor', '__proto__', 'hasOwnProperty']) {
      const result = calculateSessionAward({
        durationMinutes: 40,
        todayRawMinutesSoFar: 0,
        dailyCapMinutes: 360,
        proofType: badKey as ProofType,
        startedFastBonus: true,
        coopVerified: true,
      });

      assert.equal(result.verificationMultiplier, 0.5);
      assert.equal(result.basePts, 20);
      assert.equal(result.ignitionBonusPts, 15);
      assert.equal(result.coopBonusPts, 2);
      assert.equal(result.totalAwardedPts, 37);
      assert.equal(Number.isFinite(result.totalAwardedPts), true);
    }
  });

  it('sanitizes NaN and Infinity numeric inputs cleanly', () => {
    const result = calculateSessionAward({
      durationMinutes: Number.NaN,
      todayRawMinutesSoFar: Number.NEGATIVE_INFINITY,
      dailyCapMinutes: Number.POSITIVE_INFINITY,
      proofType: 'photo',
      startedFastBonus: false,
      coopVerified: false,
    });
    assert.equal(result.rawMinutes, 1);
    assert.equal(result.billableMinutes, 0);
    assert.equal(result.totalAwardedPts, 0);
    assert.equal(Number.isFinite(result.totalAwardedPts), true);

    const board = calculateWeeklyLeaderboard(
      [
        makeMember({
          id: 'nan-member',
          baselineMinutesPerDay: Number.NaN,
          weekCappedMinutes: Number.NaN,
          weekBasePts: Number.POSITIVE_INFINITY,
          weekFlatBonusPts: Number.NaN,
          daysActiveThisWeek: Number.NaN,
        }),
      ],
      Number.NaN
    );
    assert.equal(board[0].baselineFloorMinutes, 60);
    assert.equal(board[0].totalPts, 0);
    assert.equal(Number.isFinite(board[0].currentWeekAvgMinutes), true);
  });

  it('breaks equal-point ties deterministically by capped minutes, active days, username, and id', () => {
    const base = {
      baselineMinutesPerDay: 60,
      weekBasePts: 200,
      weekFlatBonusPts: 0,
      weekCappedMinutes: 200, // 40/day -> 0% bonus
      daysActiveThisWeek: 2, // no consistency bonus
    };
    const mCapped = makeMember({ ...base, id: 'z', username: 'zoe', weekCappedMinutes: 250 });
    const mDays = makeMember({ ...base, id: 'y', username: 'yan', daysActiveThisWeek: 3 });
    const mUserA = makeMember({ ...base, id: 'b', username: 'amy' });
    const mId1 = makeMember({ ...base, id: 'a1', username: 'ben' });
    const mId2 = makeMember({ ...base, id: 'a2', username: 'ben' });

    const order1 = calculateWeeklyLeaderboard([mId2, mUserA, mDays, mCapped, mId1], 5);
    const order2 = calculateWeeklyLeaderboard([mCapped, mId1, mId2, mUserA, mDays], 5);

    const expected = ['z', 'y', 'b', 'a1', 'a2'];
    assert.deepEqual(
      order1.map((e) => e.member.id),
      expected
    );
    assert.deepEqual(
      order2.map((e) => e.member.id),
      expected
    );
    assert.deepEqual(
      order1.map((e) => e.rank),
      [1, 2, 3, 4, 5]
    );
  });
});
