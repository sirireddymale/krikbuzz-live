// Fixed, seeded T20-style mini match script (2 innings x 3 overs each).
// Each loop replays the same realistic cricket sequence, while `seq` always increases.

export const TEAMS = {
  IND: {
    name: 'India',
    code: 'IND',
    batters: ['R. Sharma', 'S. Gill', 'V. Kohli', 'S. Yadav', 'H. Pandya', 'R. Jadeja'],
    bowlers: ['J. Bumrah', 'M. Shami', 'M. Siraj'],
  },
  AUS: {
    name: 'Australia',
    code: 'AUS',
    batters: ['T. Head', 'D. Warner', 'M. Marsh', 'G. Maxwell', 'M. Stoinis', 'T. David'],
    bowlers: ['M. Starc', 'P. Cummins', 'A. Zampa'],
  },
};

export const OVERS_PER_INNINGS = 3;

// Outcomes: runs (off bat), extraType ('wide' | 'noball' | null), isWicket, wicketKind
const INNINGS_1_SCRIPT = [
  // Over 1 (IND batting vs AUS) — 9 runs
  { runs: 0 },
  { runs: 4 },
  { runs: 1 },
  { runs: 0, extraType: 'wide' },
  { runs: 2 },
  { runs: 1 },
  { runs: 0 },
  // Over 2 — 13 runs, 1 wicket
  { runs: 6 },
  { runs: 1 },
  { runs: 0, isWicket: true, wicketKind: 'caught' },
  { runs: 4 },
  { runs: 2 },
  { runs: 0 },
  // Over 3 — 15 runs, 1 wicket
  { runs: 4 },
  { runs: 6 },
  { runs: 0, isWicket: true, wicketKind: 'bowled' },
  { runs: 1, extraType: 'noball' },
  { runs: 0 },
  { runs: 2 },
  { runs: 2 },
];

const INNINGS_2_SCRIPT = [
  // Over 1 (AUS chasing vs IND) — 8 runs
  { runs: 1 },
  { runs: 4 },
  { runs: 0 },
  { runs: 2 },
  { runs: 1 },
  { runs: 0 },
  // Over 2 — 12 runs, 1 wicket
  { runs: 0, isWicket: true, wicketKind: 'lbw' },
  { runs: 6 },
  { runs: 1 },
  { runs: 0, extraType: 'wide' },
  { runs: 4 },
  { runs: 0 },
  { runs: 0 },
  // Over 3 — thrilling finish (16 runs, 1 wicket)
  { runs: 2 },
  { runs: 4 },
  { runs: 6 },
  { runs: 0, isWicket: true, wicketKind: 'caught' },
  { runs: 2 },
  { runs: 2 },
];

export function buildMatchScript() {
  const deliveries = [];
  deliveries.push(...buildInnings(1, 'IND', 'AUS', INNINGS_1_SCRIPT));
  deliveries.push(...buildInnings(2, 'AUS', 'IND', INNINGS_2_SCRIPT));
  return deliveries;
}

function buildInnings(innings, battingCode, bowlingCode, outcomes) {
  const batting = TEAMS[battingCode];
  const bowling = TEAMS[bowlingCode];

  let strikerIdx = 0;
  let nonStrikerIdx = 1;
  let nextBatterIdx = 2;
  let legalBalls = 0;

  const balls = [];

  for (let i = 0; i < outcomes.length; i += 1) {
    const raw = outcomes[i];
    const extraType = raw.extraType || null;
    const isLegal = extraType === null;
    const extras = extraType ? 1 : 0;
    const batterRuns = raw.runs || 0;
    const totalRuns = batterRuns + extras;
    const isWicket = Boolean(raw.isWicket);
    const wicketKind = isWicket ? raw.wicketKind || 'caught' : null;

    const over = Math.floor(legalBalls / 6) + 1;
    const ballInOver = (legalBalls % 6) + 1;
    const bowler = bowling.bowlers[(over - 1) % bowling.bowlers.length];
    const batter = batting.batters[strikerIdx % batting.batters.length];
    const nonStriker = batting.batters[nonStrikerIdx % batting.batters.length];

    if (isLegal) {
      legalBalls += 1;
    }

    // Update striker/non-striker AFTER this delivery (exact cricket strike rotation)
    let nextStrikerIdx = strikerIdx;
    let nextNonStrikerIdx = nonStrikerIdx;
    if (isWicket) {
      nextStrikerIdx = nextBatterIdx % batting.batters.length;
      nextBatterIdx += 1;
    } else if (batterRuns % 2 === 1) {
      // Odd runs off the bat (including off a no-ball) rotate strike
      nextStrikerIdx = nonStrikerIdx;
      nextNonStrikerIdx = strikerIdx;
    }

    // Rotate strike at end of each completed over (legal balls only)
    if (isLegal && legalBalls % 6 === 0) {
      const tmp = nextStrikerIdx;
      nextStrikerIdx = nextNonStrikerIdx;
      nextNonStrikerIdx = tmp;
    }

    const creaseBatters = [
      batting.batters[nextStrikerIdx % batting.batters.length],
      batting.batters[nextNonStrikerIdx % batting.batters.length],
    ];

    const inningsEnded = i === outcomes.length - 1;
    const matchEnded = innings === 2 && inningsEnded;

    const description = formatBallDescription({
      batter,
      bowler,
      batterRuns,
      extraType,
      isWicket,
      wicketKind,
    });

    const eventKey = [
      innings,
      over,
      ballInOver,
      extraType || 'legal',
      isWicket ? `W-${wicketKind}` : batterRuns,
      batter,
      bowler,
    ].join('|');

    balls.push({
      innings,
      over,
      ballInOver,
      legal: isLegal,
      battingTeam: battingCode,
      bowlingTeam: bowlingCode,
      batter,
      nonStriker,
      creaseBatters,
      bowler,
      runs: totalRuns,
      batterRuns,
      extras,
      extraType,
      isWicket,
      wicketKind,
      inningsEnded,
      matchEnded,
      eventKey,
      description,
    });

    strikerIdx = nextStrikerIdx;
    nonStrikerIdx = nextNonStrikerIdx;
  }

  return balls;
}

function formatBallDescription({ batter, bowler, batterRuns, extraType, isWicket, wicketKind }) {
  if (isWicket) {
    return `${bowler} to ${batter}: OUT! (${wicketKind})`;
  }
  if (extraType === 'wide') {
    return `${bowler} to ${batter}: Wide ball (+1 extra)`;
  }
  if (extraType === 'noball') {
    return batterRuns > 0
      ? `${bowler} to ${batter}: No ball! ${batterRuns} run(s) off the bat (+1 extra)`
      : `${bowler} to ${batter}: No ball (+1 extra)`;
  }
  if (batterRuns === 6) return `${bowler} to ${batter}: SIX! Over the boundary!`;
  if (batterRuns === 4) return `${bowler} to ${batter}: FOUR! Cracked through the gap.`;
  if (batterRuns === 0) return `${bowler} to ${batter}: Dot ball.`;
  return `${bowler} to ${batter}: ${batterRuns} run${batterRuns === 1 ? '' : 's'}.`;
}
