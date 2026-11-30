import { describe, expect, it } from 'vitest';
import { simulateBattedCap, simToField, type BattedCapResult } from '../src/physics/batted';
import {
  evaluateSwingResolution,
  simulateDeterministicCatch,
  type OutfielderInit,
} from '../src/physics/contact';
import { solvePitchTrajectory } from '../src/physics/pitches';
import { createOutfielders, evaluateCatcherCatch, updateOutfielders } from '../src/ai/cpu';
import {
  FENCE_DIST,
  PLATE_WIDTH,
  isFair,
  isInStrikeZone,
  isInfield,
  isOutfield,
  isPastFenceExtension,
} from '../src/rules/field';
import {
  computeStrikeZoneMarginM,
  evaluateUmpirePitchCall,
  judgeBattedCap,
  judgePitch,
} from '../src/rules/judge';
import {
  applyAbsChallenge,
  applyBattedOutcome,
  applyIntentionalWalk,
  applyPitchClockViolation,
  applyPitchResult,
  getPitchClockSeconds,
  canIntentionalWalk,
  captureAbsPreSnapshot,
  createMatch,
  recordChallengeableCall,
} from '../src/rules/match';

function makeBattedStub(overrides: Partial<BattedCapResult>): BattedCapResult {
  const bounces = overrides.bounces ?? 1;
  return {
    frames: [],
    flightTimeSec: 1.0,
    bounces,
    bouncesBeforeFence: overrides.bouncesBeforeFence ?? bounces,
    firstLandingPos: [0, 0, -10],
    stoppedPos: [0, 0, -11],
    hitInfield: false,
    hitOutfield: true,
    hitFence: false,
    overFence: false,
    crossedFenceExtension: false,
    maxHeightM: 2.0,
    maxDistanceM: 11.0,
    ...overrides,
  };
}

describe('2025-02 Cap Baseball Rules Engine', () => {
  it('validates field geometry helpers', () => {
    expect(isFair(0, -5)).toBe(true);
    expect(isFair(4, -5)).toBe(true);
    expect(isFair(6, -5)).toBe(false);
    expect(isFair(0, 1)).toBe(false);

    expect(isInfield(0, -5)).toBe(true);
    expect(isInfield(0, -10)).toBe(false);
    expect(isOutfield(0, -10)).toBe(true);
    expect(isOutfield(0, -5)).toBe(false);

    expect(isPastFenceExtension(0, -13.1)).toBe(true);
    expect(isPastFenceExtension(10, -10)).toBe(true); // (10 - (-10))*0.707 = 14.14 >= 13
    expect(isPastFenceExtension(0, -12.0)).toBe(false);

    expect(isInStrikeZone(0, 0.72)).toBe(true);
    expect(isInStrikeZone(0.25, 0.72)).toBe(false);
    expect(isInStrikeZone(0, 0.3)).toBe(false);
  });

  it('judges all batted cap outcomes per rules 5.06 & 5.07', () => {
    // Infield stop = OUT
    expect(
      judgeBattedCap(
        makeBattedStub({
          bounces: 1,
          firstLandingPos: [0, 0, -3],
          stoppedPos: [0, 0, -5],
          hitInfield: true,
          hitOutfield: false,
        }),
      ),
    ).toBe('OUT');

    // Outfield grounder = 1B
    expect(
      judgeBattedCap(
        makeBattedStub({
          bounces: 2,
          firstLandingPos: [1, 0, -6],
          stoppedPos: [2, 0, -11],
          hitInfield: true,
          hitOutfield: true,
        }),
      ),
    ).toBe('1B');

    // Bounce + fence = 2B
    expect(
      judgeBattedCap(
        makeBattedStub({
          bounces: 1,
          hitFence: true,
          firstLandingPos: [0, 0, -10],
          stoppedPos: [0, 0, -FENCE_DIST + 0.1],
        }),
      ),
    ).toBe('2B');

    // Bounce + fence-extension = 2B
    expect(
      judgeBattedCap(
        makeBattedStub({
          bounces: 1,
          crossedFenceExtension: true,
          firstLandingPos: [6, 0, -9],
          stoppedPos: [10, 0, -10],
        }),
      ),
    ).toBe('2B');

    // Fly + fence = 3B
    expect(
      judgeBattedCap(
        makeBattedStub({
          bounces: 0,
          hitFence: true,
          firstLandingPos: [0, 0, -12.5],
          stoppedPos: [0, 0, -12.0],
        }),
      ),
    ).toBe('3B');

    // Fly + over-fence = HR
    const hrSim = simulateBattedCap({
      position: [0, 0.85, -0.2],
      velocity: [0, 8.5, -26.0],
    });
    expect(judgeBattedCap(hrSim)).toBe('HR');

    // Fly catch = OUT
    expect(judgeBattedCap(hrSim, { caughtInAir: true })).toBe('OUT');
  });

  it('caps foul ball strikes at 2 and handles uncaught 3rd strike & wild pitch', () => {
    const match = createMatch('official6');
    applyBattedOutcome(match, 'FOUL');
    expect(match.strikes).toBe(1);
    applyBattedOutcome(match, 'FOUL');
    expect(match.strikes).toBe(2);
    applyBattedOutcome(match, 'FOUL');
    expect(match.strikes).toBe(2); // capped at 2

    // Uncaught 3rd strike at pass line -> batter reaches 1B
    applyPitchResult(match, {
      plateX: 0,
      plateY: 0.72,
      swung: false,
      contacted: false,
      caughtByCatcher: false,
      reachesPassLine: true,
    });
    expect(match.bases[0]).not.toBeNull();
    expect(match.outs).toBe(0);
    expect(match.stats.uncaughtThirdStrikes).toBe(1);

    // Wild pitch advances runner from 1B to 2B
    const wpJudge = judgePitch({
      plateX: 1.0,
      plateY: 0.1,
      swung: false,
      contacted: false,
      caughtByCatcher: false,
      reachesPassLine: true,
      currentStrikes: 0,
      runnersOnBase: true,
    });
    expect(wpJudge.isWildPitch).toBe(true);

    applyPitchResult(match, {
      plateX: 1.0,
      plateY: 0.1,
      swung: false,
      contacted: false,
      caughtByCatcher: false,
      reachesPassLine: true,
    });
    expect(match.bases[0]).toBeNull();
    expect(match.bases[1]).not.toBeNull();
    expect(match.stats.wildPitches).toBe(1);
  });

  it('completes a 6-inning game and triggers extra-inning tie-breaker (0 outs, bases loaded)', () => {
    const match = createMatch('official6');

    // Play 6 tied innings (0-0)
    for (let inning = 1; inning <= 6; inning++) {
      expect(match.inning).toBe(inning);
      expect(match.half).toBe('top');
      for (let o = 0; o < 3; o++) applyBattedOutcome(match, 'OUT');
      expect(match.half).toBe('bottom');
      for (let o = 0; o < 3; o++) applyBattedOutcome(match, 'OUT');
    }

    // Now in top of 7th (extra inning): 0 outs, bases loaded!
    expect(match.isGameOver).toBe(false);
    expect(match.inning).toBe(7);
    expect(match.half).toBe('top');
    expect(match.outs).toBe(0);
    expect(match.bases.every((b) => b !== null)).toBe(true);

    // Intentional walk is allowed in top of 7th
    expect(canIntentionalWalk(match)).toBe(true);

    // Away fails to score (3 outs)
    applyBattedOutcome(match, 'OUT');
    applyBattedOutcome(match, 'OUT');
    applyBattedOutcome(match, 'OUT');

    // Bottom of 7th: 0 outs, bases loaded, tied 0-0 -> walk-off IBB disallowed per 5.01(D)
    expect(match.half).toBe('bottom');
    expect(match.outs).toBe(0);
    expect(match.bases.every((b) => b !== null)).toBe(true);
    expect(canIntentionalWalk(match)).toBe(false);
    expect(applyIntentionalWalk(match)).toBe(false);

    // Home hits a single to walk it off!
    applyBattedOutcome(match, '1B');
    expect(match.isGameOver).toBe(true);
    expect(match.winner).toBe('home');
    expect(match.home.totalRuns).toBe(1);
  });

  it('enforces weakened outfielder defense rules (exit velocity, launch angle, 3.2m range, deterministic bobbles)', () => {
    const fielders: OutfielderInit[] = [
      { id: 'LF', homePos: [-4.2, 0, -9.8], pos: [-4.2, 0, -9.8] },
      { id: 'RF', homePos: [4.2, 0, -9.8], pos: [4.2, 0, -9.8] },
    ];

    // A reachable fly ball aimed right toward LF (-4.2, 0, -9.8) at ~13 m/s, 28 deg
    const flyAngle = (28 * Math.PI) / 180;
    const flySpd = 13.0;
    const flyDirX = -4.2 / Math.hypot(-4.2, -9.6);
    const flyDirZ = -9.6 / Math.hypot(-4.2, -9.6);
    const reachableFly = simulateBattedCap({
      position: [0, 0.72, -0.22],
      velocity: [
        flySpd * Math.cos(flyAngle) * flyDirX,
        flySpd * Math.sin(flyAngle),
        flySpd * Math.cos(flyAngle) * flyDirZ,
      ],
      seed: 1,
    });

    // 1. High exit velocity (>= 16.5 m/s) cannot be caught
    const rocketCatch = simulateDeterministicCatch(reachableFly, fielders, {
      exitSpeedMs: 16.5,
      launchAngleDeg: 28,
      seed: 1,
    });
    expect(rocketCatch.caught).toBe(false);
    expect(rocketCatch.bobbled).toBe(false);

    // 2. Line drives (LA < 22 deg) cannot be caught
    const linerCatch = simulateDeterministicCatch(reachableFly, fielders, {
      exitSpeedMs: 13.0,
      launchAngleDeg: 20,
      seed: 1,
    });
    expect(linerCatch.caught).toBe(false);
    expect(linerCatch.bobbled).toBe(false);

    // 3. Distant landing (> 2.6m from fielders, e.g. straight center field x=0) cannot be caught
    const centerFly = simulateBattedCap({
      position: [0, 0.72, -0.22],
      velocity: [0, flySpd * Math.sin(flyAngle), -flySpd * Math.cos(flyAngle)],
      seed: 1,
    });
    const centerCatch = simulateDeterministicCatch(centerFly, fielders, {
      exitSpeedMs: 13.0,
      launchAngleDeg: 28,
      seed: 1,
    });
    expect(centerCatch.caught).toBe(false);
    expect(centerCatch.bobbled).toBe(false);

    // 4. Wall-clipping prevention: updateOutfielders strictly clamps r <= FENCE_DIST - 0.55 (12.45m)
    const actors = createOutfielders();
    for (let step = 0; step < 60; step++) {
      updateOutfielders(actors, 0.05, [-6.0, 1.5, -14.0], [-6.0, 0, -14.0], true, false, 1.0);
    }
    for (const f of actors) {
      expect(Math.hypot(f.pos[0], f.pos[2])).toBeLessThanOrEqual(FENCE_DIST - 0.55 + 1e-6);
    }

    // 6. Ball that touches fair outfield floor is 1B (never OUT even if stoppedPos rolls back to infield)
    //    and cannot be caught in the air after firstLandingTimeSec
    const bounceOutfieldResult: BattedCapResult = {
      ...centerFly,
      bounces: 2,
      bouncesBeforeFence: 2,
      hitOutfield: true,
      hitFence: false,
      overFence: false,
      crossedFenceExtension: false,
      firstLandingPos: [0, 0, -10.2],
      firstLandingTimeSec: 0.9,
      stoppedPos: [0, 0.02, -7.8], // inside infield polygon
    };
    expect(judgeBattedCap(bounceOutfieldResult, { caughtInAir: false })).toBe('1B');
    const postBounceCatch = simulateDeterministicCatch(
      { ...reachableFly, firstLandingTimeSec: 0.01 },
      fielders,
      { exitSpeedMs: 13.0, launchAngleDeg: 28, seed: 1 },
    );
    expect(postBounceCatch.caught).toBe(false);

    // 5. Reachable high fly balls have low deterministic bobble/drop rate (4%..12%) across seeds
    let caughtCount = 0;
    let bobbledCount = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const res = simulateDeterministicCatch(reachableFly, fielders, {
        exitSpeedMs: 13.0,
        launchAngleDeg: 28,
        seed,
      });
      if (res.caught) caughtCount++;
      if (res.bobbled) {
        bobbledCount++;
        expect(res.caught).toBe(false);
        expect(judgeBattedCap(reachableFly, { caughtInAir: res.caught })).not.toBe('OUT');
      }
    }
    expect(caughtCount).toBeGreaterThan(95);
    expect(bobbledCount).toBeGreaterThan(0);
    expect(bobbledCount).toBeLessThan(25);
  });

  it('produces foul balls on early/late timing band and PCI-edge grazes instead of pure whiffs', () => {
    const traj = solvePitchTrajectory('straight', 70, 0, 0.72, { seed: 42 });
    const hitField = simToField(traj.hitPlanePos);

    // Early foul band (0.085 < |dt| <= 0.155)
    const earlyFoul = evaluateSwingResolution({
      trajectory: traj,
      flightTimeSec: traj.hitPlaneTimeSec - 0.11,
      batX: hitField[0],
      batY: hitField[1],
      swingMode: 'normal',
      batterSide: 'L',
      seed: 101,
    });
    expect(earlyFoul.contact).toBe(true);
    if (earlyFoul.contact) {
      expect(earlyFoul.outcome).toBe('FOUL');
      expect(earlyFoul.label).toBe('EARLY FOUL');
    }

    // Late foul band
    const lateFoul = evaluateSwingResolution({
      trajectory: traj,
      flightTimeSec: traj.hitPlaneTimeSec + 0.11,
      batX: hitField[0],
      batY: hitField[1],
      swingMode: 'normal',
      batterSide: 'R',
      seed: 102,
    });
    expect(lateFoul.contact).toBe(true);
    if (lateFoul.contact) {
      expect(lateFoul.outcome).toBe('FOUL');
      expect(lateFoul.label).toBe('LATE FOUL');
    }

    // PCI-edge graze foul on horizontal barrel end (d_edge in (R_ball=0.038, 0.054])
    const grazeFoulX = evaluateSwingResolution({
      trajectory: traj,
      flightTimeSec: traj.hitPlaneTimeSec,
      batX: hitField[0] + 0.174, // normal halfW=0.128 -> d_edge = 0.046m in (0.038, 0.054]
      batY: hitField[1],
      swingMode: 'normal',
      batterSide: 'L',
      seed: 103,
    });
    expect(grazeFoulX.contact).toBe(true);
    if (grazeFoulX.contact) {
      expect(grazeFoulX.outcome).toBe('FOUL');
      expect(grazeFoulX.label).toBe('FOUL TIP');
    }

    // PCI-edge graze foul on top/bottom cylinder skin (d_edge in (R_ball=0.038, 0.054])
    const grazeFoulY = evaluateSwingResolution({
      trajectory: traj,
      flightTimeSec: traj.hitPlaneTimeSec,
      batX: hitField[0],
      batY: hitField[1] - 0.096, // normal halfH=0.050 -> d_edge = 0.046m in (0.038, 0.054]
      swingMode: 'normal',
      batterSide: 'R',
      seed: 104,
    });
    expect(grazeFoulY.contact).toBe(true);
    if (grazeFoulY.contact) {
      expect(grazeFoulY.outcome).toBe('FOUL');
      expect(grazeFoulY.label).toBe('FOUL TIP');
    }
  });

  it('supports ABS challenges in practice_bat and practice_pitch and auto-replenishes on new PA', () => {
    for (const mode of ['practice_bat', 'practice_pitch'] as const) {
      const m = createMatch(mode);
      if (mode === 'practice_bat') m.half = 'bottom';
      const preSnap = captureAbsPreSnapshot(m);
      const forcedCall = mode === 'practice_bat' ? 'strike' : 'ball';
      applyPitchResult(m, {
        plateX: 0.45,
        plateY: 0.72,
        swung: false,
        contacted: false,
        caughtByCatcher: true,
        reachesPassLine: false,
        forceCall: forcedCall,
      });
      recordChallengeableCall(m, {
        pitchSeq: 1,
        plateX: 0.45,
        plateY: 0.72,
        trueCall: forcedCall,
        umpireCall: forcedCall,
        marginM: 0.02,
        preSnapshot: preSnap,
      });
      const res = applyAbsChallenge(m, 'home');
      expect(res.ok).toBe(true);
      expect(m.absChallenges.home).toBe(1);

      // New plate appearance (hit) replenishes ABS challenges back to 2
      applyBattedOutcome(m, '1B');
      expect(m.absChallenges.home).toBe(2);
    }
  });

  it('supports ABS strike-zone margin, human umpire borderline misses, and challenge overturn/upheld', () => {
    // Margin checks (accounting for 0.015m cap radius)
    expect(computeStrikeZoneMarginM(0, 0.72)).toBeLessThan(0);
    expect(computeStrikeZoneMarginM(PLATE_WIDTH * 0.5 + 0.01, 0.72)).toBeLessThanOrEqual(0);
    expect(computeStrikeZoneMarginM(PLATE_WIDTH * 0.5 + 0.03, 0.72)).toBeGreaterThan(0);

    // Non-borderline pitches are never blown
    for (let s = 1; s <= 50; s++) {
      expect(evaluateUmpirePitchCall(0, 0.72, s).blownCall).toBe(false);
      expect(evaluateUmpirePitchCall(0.5, 0.72, s).blownCall).toBe(false);
    }

    // Borderline pitches have ~26% blown calls across seeds
    let blown = 0;
    let blownSeed = -1;
    let cleanSeed = -1;
    for (let s = 1; s <= 200; s++) {
      const ev = evaluateUmpirePitchCall(PLATE_WIDTH * 0.5 + 0.025, 0.72, s);
      if (ev.blownCall) {
        blown++;
        if (blownSeed === -1) blownSeed = s;
      } else if (cleanSeed === -1) {
        cleanSeed = s;
      }
    }
    expect(blown).toBeGreaterThan(25);
    expect(blown).toBeLessThan(80);
    expect(blownSeed).toBeGreaterThan(0);
    expect(cleanSeed).toBeGreaterThan(0);

    // Overturned challenge restores preSnapshot and retains challenge count
    const match = createMatch('quick3');
    expect(match.absChallenges).toEqual({ away: 2, home: 2 });
    match.balls = 3;
    match.strikes = 2;
    match.outs = 2;

    const blownEval = evaluateUmpirePitchCall(PLATE_WIDTH * 0.5 + 0.025, 0.72, blownSeed);
    expect(blownEval.trueCall).toBe('ball');
    expect(blownEval.umpireCall).toBe('strike');
    const preSnap = captureAbsPreSnapshot(match);
    applyPitchResult(match, {
      plateX: PLATE_WIDTH * 0.5 + 0.025,
      plateY: 0.72,
      swung: false,
      contacted: false,
      caughtByCatcher: true,
      reachesPassLine: false,
      forceCall: blownEval.umpireCall,
    });
    // Umpire rung up batter for 3rd out -> inning flipped to bottom 1st
    expect(match.half).toBe('bottom');
    expect(match.outs).toBe(0);

    recordChallengeableCall(match, {
      pitchSeq: 1,
      plateX: PLATE_WIDTH * 0.5 + 0.025,
      plateY: 0.72,
      trueCall: blownEval.trueCall,
      umpireCall: blownEval.umpireCall,
      marginM: blownEval.marginM,
      preSnapshot: preSnap,
      caughtByCatcher: true,
      reachesPassLine: false,
    });

    // Wrong team (home) cannot challenge a called strike against away batter
    expect(applyAbsChallenge(match, 'home').ok).toBe(false);

    // Away batter challenges -> OVERTURNED to Ball 4 walk, stays top 1st with 2 outs, runner on 1B, still 2 challenges!
    const overturn = applyAbsChallenge(match, 'away');
    expect(overturn.ok).toBe(true);
    expect(overturn.overturned).toBe(true);
    expect(match.half).toBe('top');
    expect(match.outs).toBe(2);
    expect(match.bases[0]).not.toBeNull();
    expect(match.away.walks).toBe(1);
    expect(match.absChallenges.away).toBe(2);

    // Upheld challenge deducts 1 challenge
    const cleanEval = evaluateUmpirePitchCall(PLATE_WIDTH * 0.5 + 0.025, 0.72, cleanSeed);
    expect(cleanEval.blownCall).toBe(false);
    expect(cleanEval.umpireCall).toBe('ball');
    const preSnap2 = captureAbsPreSnapshot(match);
    applyPitchResult(match, {
      plateX: PLATE_WIDTH * 0.5 + 0.025,
      plateY: 0.72,
      swung: false,
      contacted: false,
      caughtByCatcher: true,
      reachesPassLine: false,
      forceCall: cleanEval.umpireCall,
    });
    recordChallengeableCall(match, {
      pitchSeq: 2,
      plateX: PLATE_WIDTH * 0.5 + 0.025,
      plateY: 0.72,
      trueCall: cleanEval.trueCall,
      umpireCall: cleanEval.umpireCall,
      marginM: cleanEval.marginM,
      preSnapshot: preSnap2,
    });
    const upheld = applyAbsChallenge(match, 'home');
    expect(upheld.ok).toBe(true);
    expect(upheld.overturned).toBe(false);
    expect(match.absChallenges.home).toBe(1);

    // Compound ABS outcome classification & full stat rollback:
    // Case A: 0-2 blown BALL -> ABS STRIKEOUT
    const mA = createMatch('quick3');
    mA.strikes = 2;
    const snapA = captureAbsPreSnapshot(mA);
    applyPitchResult(mA, { plateX: 0.14, plateY: 0.72, swung: false, contacted: false, caughtByCatcher: true, reachesPassLine: false, forceCall: 'ball' });
    recordChallengeableCall(mA, { pitchSeq: 1, plateX: 0.14, plateY: 0.72, trueCall: 'strike', umpireCall: 'ball', marginM: -0.01, preSnapshot: snapA, caughtByCatcher: true, reachesPassLine: false, catchKind: 'caught' });
    const resA = applyAbsChallenge(mA, 'home');
    expect(resA.overturned).toBe(true);
    expect(resA.outcome).toBe('STRIKEOUT');
    expect(mA.outs).toBe(1);
    expect(mA.away.strikeouts).toBe(1);

    // Case B: 3-0 blown STRIKE -> ABS WALK
    const mB = createMatch('quick3');
    mB.balls = 3;
    const snapB = captureAbsPreSnapshot(mB);
    applyPitchResult(mB, { plateX: 0.18, plateY: 0.72, swung: false, contacted: false, caughtByCatcher: true, reachesPassLine: false, forceCall: 'strike' });
    recordChallengeableCall(mB, { pitchSeq: 2, plateX: 0.18, plateY: 0.72, trueCall: 'ball', umpireCall: 'strike', marginM: 0.02, preSnapshot: snapB, caughtByCatcher: true, reachesPassLine: false, catchKind: 'caught' });
    const resB = applyAbsChallenge(mB, 'away');
    expect(resB.overturned).toBe(true);
    expect(resB.outcome).toBe('WALK');
    expect(mB.away.walks).toBe(1);
    expect(mB.bases[0]).not.toBeNull();

    // Case C: 1-2 runner on 2B + catcher miss + blown STRIKE (originally Uncaught 3rd) -> ABS overturns to BALL -> WILD_PITCH (batter stays, runner advances to 3B, uncaughtThirdStrikes rolled back!)
    const mC = createMatch('quick3');
    mC.balls = 1;
    mC.strikes = 2;
    mC.bases = [null, 'away-1', null];
    const snapC = captureAbsPreSnapshot(mC);
    applyPitchResult(mC, { plateX: 0.18, plateY: 0.20, swung: false, contacted: false, caughtByCatcher: false, reachesPassLine: true, forceCall: 'strike' });
    expect(mC.stats.uncaughtThirdStrikes).toBe(1);
    expect(mC.bases).toEqual(['away-1', 'away-1', null]);
    recordChallengeableCall(mC, { pitchSeq: 3, plateX: 0.18, plateY: 0.20, trueCall: 'ball', umpireCall: 'strike', marginM: 0.03, preSnapshot: snapC, caughtByCatcher: false, reachesPassLine: true, catchKind: 'wild_pitch' });
    const resC = applyAbsChallenge(mC, 'away');
    expect(resC.overturned).toBe(true);
    expect(resC.outcome).toBe('WILD_PITCH');
    expect(mC.stats.uncaughtThirdStrikes).toBe(0);
    expect(mC.away.strikeouts).toBe(0);
    expect(mC.stats.wildPitches).toBe(1);
    expect(mC.away.batterIndex).toBe(0);
    expect(mC.bases).toEqual([null, null, 'away-1']);
    expect(mC.balls).toBe(2);

    // Case D: 0-2 bases empty + catcher miss + blown STRIKE (Uncaught 3rd) -> ABS overturns to BALL -> OUT_OVERTURNED (batter stays at plate)
    const mD = createMatch('quick3');
    mD.strikes = 2;
    const snapD = captureAbsPreSnapshot(mD);
    applyPitchResult(mD, { plateX: 0.18, plateY: 0.20, swung: false, contacted: false, caughtByCatcher: false, reachesPassLine: true, forceCall: 'strike' });
    recordChallengeableCall(mD, { pitchSeq: 4, plateX: 0.18, plateY: 0.20, trueCall: 'ball', umpireCall: 'strike', marginM: 0.03, preSnapshot: snapD, caughtByCatcher: false, reachesPassLine: true, catchKind: 'wild_pitch' });
    const resD = applyAbsChallenge(mD, 'away');
    expect(resD.overturned).toBe(true);
    expect(resD.outcome).toBe('OUT_OVERTURNED');
    expect(mD.stats.uncaughtThirdStrikes).toBe(0);
    expect(mD.stats.wildPitches).toBe(0);
    expect(mD.bases).toEqual([null, null, null]);
    expect(mD.balls).toBe(1);
    expect(mD.strikes).toBe(2);

    // Case E: 0-2 bases empty + catcher miss + blown BALL -> Defense challenges -> ABS UNCAUGHT_THIRD_STRIKE
    const mE = createMatch('quick3');
    mE.strikes = 2;
    const snapE = captureAbsPreSnapshot(mE);
    applyPitchResult(mE, { plateX: 0.14, plateY: 0.25, swung: false, contacted: false, caughtByCatcher: false, reachesPassLine: true, forceCall: 'ball' });
    recordChallengeableCall(mE, { pitchSeq: 5, plateX: 0.14, plateY: 0.25, trueCall: 'strike', umpireCall: 'ball', marginM: -0.01, preSnapshot: snapE, caughtByCatcher: false, reachesPassLine: true, catchKind: 'passed_ball' });
    const resE = applyAbsChallenge(mE, 'home');
    expect(resE.overturned).toBe(true);
    expect(resE.outcome).toBe('UNCAUGHT_THIRD_STRIKE');
    expect(mE.stats.uncaughtThirdStrikes).toBe(1);
    expect(mE.bases[0]).toBe('away-1');

    // Case F: UPHELD strikeout preserves preOutcome === 'STRIKEOUT'
    const mF = createMatch('quick3');
    mF.strikes = 2;
    const snapF = captureAbsPreSnapshot(mF);
    applyPitchResult(mF, { plateX: 0.12, plateY: 0.72, swung: false, contacted: false, caughtByCatcher: true, reachesPassLine: false, forceCall: 'strike' });
    recordChallengeableCall(mF, { pitchSeq: 6, plateX: 0.12, plateY: 0.72, trueCall: 'strike', umpireCall: 'strike', marginM: -0.02, preSnapshot: snapF, caughtByCatcher: true, reachesPassLine: false, catchKind: 'caught' });
    const resF = applyAbsChallenge(mF, 'away');
    expect(resF.overturned).toBe(false);
    expect(resF.outcome).toBe('STRIKEOUT');
  });

  it('continues quick3 extra innings with 0 outs & bases loaded (no HR Derby) until a winner is decided', () => {
    const match = createMatch('quick3');
    expect(match.regulationInnings).toBe(3);

    // 3 tied innings (0-0)
    for (let inning = 1; inning <= 3; inning++) {
      for (let o = 0; o < 3; o++) applyBattedOutcome(match, 'OUT');
      for (let o = 0; o < 3; o++) applyBattedOutcome(match, 'OUT');
    }

    // 4th inning: bases loaded, 0 outs for both top & bottom
    expect(match.inning).toBe(4);
    expect(match.half).toBe('top');
    expect(match.outs).toBe(0);
    expect(match.bases.every((b) => b !== null)).toBe(true);
    for (let o = 0; o < 3; o++) applyBattedOutcome(match, 'OUT');

    expect(match.half).toBe('bottom');
    expect(match.outs).toBe(0);
    expect(match.bases.every((b) => b !== null)).toBe(true);
    for (let o = 0; o < 3; o++) applyBattedOutcome(match, 'OUT');

    // Still tied after 4th -> NO HR Derby! Continues into 5th inning bases-loaded 0-outs tie-breaker!
    expect(match.isGameOver).toBe(false);
    expect(match.derby.active).toBe(false);
    expect(match.inning).toBe(5);
    expect(match.half).toBe('top');
    expect(match.outs).toBe(0);
    expect(match.bases.every((b) => b !== null)).toBe(true);

    // Away fails to score in top 5th; Home walks off in bottom 5th
    for (let o = 0; o < 3; o++) applyBattedOutcome(match, 'OUT');
    expect(match.half).toBe('bottom');
    expect(match.outs).toBe(0);
    expect(match.bases.every((b) => b !== null)).toBe(true);
    applyBattedOutcome(match, '1B');
    expect(match.isGameOver).toBe(true);
    expect(match.winner).toBe('home');
    expect(match.home.totalRuns).toBe(1);
  });

  it('enforces Pitch Clock (15s bases empty / 20s runners on base) and walk-off violation walk', () => {
    const match = createMatch('quick3');
    expect(getPitchClockSeconds(match)).toBe(15);

    const v1 = applyPitchClockViolation(match);
    expect(v1.applied).toBe(true);
    expect(v1.walked).toBe(false);
    expect(match.balls).toBe(1);

    applyPitchClockViolation(match);
    applyPitchClockViolation(match);
    const v4 = applyPitchClockViolation(match);
    expect(v4.walked).toBe(true);
    expect(match.balls).toBe(0);
    expect(match.bases[0]).not.toBeNull();
    // Runner on 1B -> clock switches to 20s
    expect(getPitchClockSeconds(match)).toBe(20);

    // Bases loaded, bottom of 3rd tied, 3 balls -> 4th ball clock violation triggers walk-off win!
    match.inning = 3;
    match.half = 'bottom';
    match.away.totalRuns = 1;
    match.home.totalRuns = 1;
    match.bases = ['r1', 'r2', 'r3'];
    match.balls = 3;
    const walkOff = applyPitchClockViolation(match);
    expect(walkOff.walked).toBe(true);
    expect(match.home.totalRuns).toBe(2);
    expect(match.isGameOver).toBe(true);
    expect(match.winner).toBe('home');
  });

  it('triggers Mercy Rule (Cold Game) the moment the run differential reaches 10, in any inning or half', () => {
    // Top of inning 1: away takes a 10-0 lead mid-play -> game over immediately
    const m = createMatch('quick3', { mercyRule: true });
    m.away.totalRuns = 8;
    m.away.runsByInning = [8];
    m.bases = [null, null, { id: 'r3' } as never];
    applyBattedOutcome(m, 'HR');
    expect(m.away.totalRuns).toBe(10);
    expect(m.isGameOver).toBe(true);
    expect(m.mercyTriggered).toBe(true);
    expect(m.endReason).toBe('mercy');
    expect(m.winner).toBe('away');

    // 9-run lead is not enough
    const m9 = createMatch('quick3', { mercyRule: true });
    m9.away.totalRuns = 9;
    m9.away.runsByInning = [9];
    for (let o = 0; o < 3; o++) applyBattedOutcome(m9, 'OUT');
    expect(m9.isGameOver).toBe(false);

    // Bottom of inning 2 walk-off mercy (home goes up by 10 during bottom 2)
    const mWalk = createMatch('quick3', { mercyRule: true });
    mWalk.inning = 2;
    mWalk.half = 'bottom';
    mWalk.away.totalRuns = 0;
    mWalk.home.totalRuns = 9;
    mWalk.home.runsByInning = [5, 4];
    applyBattedOutcome(mWalk, 'HR');
    expect(mWalk.home.totalRuns).toBe(10);
    expect(mWalk.isGameOver).toBe(true);
    expect(mWalk.mercyTriggered).toBe(true);
    expect(mWalk.winner).toBe('home');

    // When mercyRule: false (friend room toggle off), 10-0 after inning 2 continues to inning 3
    const mOff = createMatch('quick3', { mercyRule: false });
    mOff.inning = 2;
    mOff.half = 'bottom';
    mOff.away.totalRuns = 10;
    for (let o = 0; o < 3; o++) applyBattedOutcome(mOff, 'OUT');
    expect(mOff.isGameOver).toBe(false);
    expect(mOff.mercyTriggered).toBe(false);
    expect(mOff.inning).toBe(3);
  });

  it('distinguishes wild pitches vs passed balls (knuckleball flutter, high velocity, dirt bounce)', () => {
    // 1. Clean comfort-box 68 km/h fastball -> always caught
    const clean = evaluateCatcherCatch(0, 0.72, true, {
      pitchId: 'straight',
      speedKmh: 68,
      breakCm: 55,
      seed: 101,
    });
    expect(clean.caught).toBe(true);
    expect(clean.kind).toBe('caught');

    // 2. Far outside diving block box or dirt bounce (< 0.14m) -> wild_pitch
    const wildHigh = evaluateCatcherCatch(0.75, 0.8, true, {
      pitchId: 'straight',
      speedKmh: 70,
      seed: 101,
    });
    expect(wildHigh.caught).toBe(false);
    expect(wildHigh.kind).toBe('wild_pitch');

    const dirtSkip = evaluateCatcherCatch(0.05, 0.10, true, {
      pitchId: 'fork',
      speedKmh: 65,
      seed: 101,
    });
    expect(dirtSkip.caught).toBe(false);
    expect(dirtSkip.kind).toBe('wild_pitch');

    // 3. Knuckleball inside comfort box triggers higher deterministic passed_ball (~16-22% of the time)
    let knuPassed = 0;
    for (let s = 1; s <= 200; s++) {
      const r = evaluateCatcherCatch(0.12, 0.72, true, {
        pitchId: 'knuckle',
        speedKmh: 50,
        seed: s * 3571,
      });
      if (!r.caught) {
        expect(r.kind).toBe('passed_ball');
        knuPassed++;
      }
    }
    expect(knuPassed).toBeGreaterThanOrEqual(15);
    expect(knuPassed).toBeLessThanOrEqual(65);

    // 4. Blazing 76 km/h fastball near edge of tightened comfort box (|x| <= 0.34m) triggers passed_ball (~8-15%)
    let velPassed = 0;
    for (let s = 1; s <= 200; s++) {
      const r = evaluateCatcherCatch(0.30, 0.95, true, {
        pitchId: 'straight',
        speedKmh: 76,
        seed: s * 4099,
      });
      if (!r.caught) {
        expect(r.kind).toBe('passed_ball');
        velPassed++;
      }
    }
    expect(velPassed).toBeGreaterThanOrEqual(10);
    expect(velPassed).toBeLessThanOrEqual(55);
  });

  it('starts tiebreak mode at Inning 1 with 0 outs & bases loaded, carries tiebreak into Bottom 1 & extra innings, and enforces walk-off', () => {
    const m1 = createMatch('tiebreak');
    expect(m1.mode).toBe('tiebreak');
    expect(m1.regulationInnings).toBe(1);
    expect(m1.inning).toBe(1);
    expect(m1.half).toBe('top');
    expect(m1.outs).toBe(0);
    expect(m1.bases.every((b) => b !== null)).toBe(true);
    expect(m1.bases).toEqual(['away-5', 'away-4', 'away-3']);

    // Top 1: 3 outs without scoring -> transitions to Bottom 1 with 0 outs & bases loaded!
    for (let o = 0; o < 3; o++) applyBattedOutcome(m1, 'OUT');
    expect(m1.isGameOver).toBe(false);
    expect(m1.inning).toBe(1);
    expect(m1.half).toBe('bottom');
    expect(m1.outs).toBe(0);
    expect(m1.bases.every((b) => b !== null)).toBe(true);
    expect(m1.bases).toEqual(['home-5', 'home-4', 'home-3']);

    // Bottom 1: 3 outs without scoring -> still tied after regulation (1 inning) -> advances to Inning 2 Top with 0 outs & bases loaded!
    for (let o = 0; o < 3; o++) applyBattedOutcome(m1, 'OUT');
    expect(m1.isGameOver).toBe(false);
    expect(m1.inning).toBe(2);
    expect(m1.half).toBe('top');
    expect(m1.outs).toBe(0);
    expect(m1.bases.every((b) => b !== null)).toBe(true);

    // Separate game: Home scores in Bottom 1 to take lead -> immediate walk-off win!
    const m2 = createMatch('tiebreak');
    for (let o = 0; o < 3; o++) applyBattedOutcome(m2, 'OUT');
    expect(m2.half).toBe('bottom');
    expect(m2.bases.every((b) => b !== null)).toBe(true);
    applyBattedOutcome(m2, '1B');
    expect(m2.home.totalRuns).toBe(1);
    expect(m2.isGameOver).toBe(true);
    expect(m2.winner).toBe('home');
  });
});
