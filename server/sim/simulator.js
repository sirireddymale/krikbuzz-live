import { buildMatchScript } from './script.js';

export function createDemoSimulator({
  store,
  matchId = 'demo',
  intervalMs = 2500,
  onBall = () => {},
}) {
  const script = buildMatchScript();
  let timer = null;
  let running = false;
  let stepIndex = 0;
  let loopNumber = 1;
  let initialized = false;
  let pendingStep = false;

  async function init() {
    if (initialized) return;
    initialized = true;

    const lastBall = await store.getLastBall(matchId);
    if (!lastBall) {
      stepIndex = 0;
      loopNumber = 1;
      return;
    }

    // Resume from where we left off so seq and loops stay consistent after restart
    loopNumber = lastBall.loopNumber || 1;
    const matchIndex = script.findIndex((b) => b.eventKey === lastBall.eventKey);
    if (matchIndex >= 0) {
      if (matchIndex === script.length - 1) {
        stepIndex = 0;
        loopNumber += 1;
      } else {
        stepIndex = matchIndex + 1;
      }
    } else {
      stepIndex = 0;
      loopNumber += 1;
    }
  }

  async function emitNextBall(customOverride = null) {
    if (pendingStep) return null;
    pendingStep = true;
    try {
      await init();

      const seq = await store.nextBallSeq(matchId);
      const template = script[stepIndex];

      const ballData = {
        matchId,
        seq,
        loopNumber,
        innings: customOverride?.innings ?? template.innings,
        over: customOverride?.over ?? template.over,
        ballInOver: customOverride?.ballInOver ?? template.ballInOver,
        legal: customOverride?.legal ?? template.legal,
        battingTeam: customOverride?.battingTeam ?? template.battingTeam,
        bowlingTeam: customOverride?.bowlingTeam ?? template.bowlingTeam,
        batter: customOverride?.batter ?? template.batter,
        nonStriker: customOverride?.nonStriker ?? template.nonStriker,
        creaseBatters: customOverride?.creaseBatters ?? template.creaseBatters,
        bowler: customOverride?.bowler ?? template.bowler,
        runs: customOverride?.runs ?? template.runs,
        batterRuns: customOverride?.batterRuns ?? template.batterRuns,
        extras: customOverride?.extras ?? template.extras,
        extraType: customOverride?.extraType ?? template.extraType,
        isWicket: customOverride?.isWicket ?? template.isWicket,
        wicketKind: customOverride?.wicketKind ?? template.wicketKind,
        inningsEnded: customOverride?.inningsEnded ?? template.inningsEnded,
        matchEnded: customOverride?.matchEnded ?? template.matchEnded,
        eventKey: customOverride?.eventKey ?? template.eventKey,
        description: customOverride?.description ?? template.description,
        commentary: null,
        timestamp: new Date().toISOString(),
      };

      const saved = await store.saveBall(ballData);

      // Advance script pointer only when using the scripted ball
      if (!customOverride || Object.keys(customOverride).length === 0) {
        stepIndex += 1;
        if (stepIndex >= script.length) {
          stepIndex = 0;
          loopNumber += 1;
        }
      }

      // Notify listeners (WebSocket hub, prediction scorer, commentary generator)
      await onBall(saved);
      return saved;
    } finally {
      pendingStep = false;
    }
  }

  function start() {
    if (running) return;
    running = true;
    timer = setInterval(() => {
      emitNextBall().catch((err) => {
        console.error('Simulator tick error:', err.message);
      });
    }, intervalMs);
    console.log(`Demo simulator started (1 ball every ${intervalMs}ms)`);
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    running = false;
  }

  return { init, emitNextBall, start, stop, scriptLength: script.length };
}
