import React from 'react';

// Compact inline SVG comparing cumulative runs ball-by-ball (both innings).
export default function RunRaceChart({ scorecard }) {
  const oversPerInnings = scorecard.oversPerInnings || 3;
  const maxBalls = oversPerInnings * 6;
  const p1 = scorecard.innings1Summary?.progression || [];
  const p2 = scorecard.innings2Summary?.progression || [];
  const t1 = scorecard.innings1Summary?.battingTeam || 'IND';
  const t2 = scorecard.innings2Summary?.battingTeam || 'AUS';

  if (p1.length <= 1 && p2.length <= 1) return null;

  const maxRuns = Math.max(
    10,
    ...p1.map((pt) => pt.runs),
    ...p2.map((pt) => pt.runs)
  );
  const midRuns = Math.round(maxRuns / 2);

  const W = 320;
  const H = 112;
  const padL = 32;
  const padR = 34;
  const padT = 12;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xFor = (ball) => padL + (Math.min(ball, maxBalls) / maxBalls) * plotW;
  const yFor = (runs) => padT + plotH - (runs / maxRuns) * plotH;

  const toPath = (pts) =>
    pts
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xFor(pt.legalBall).toFixed(1)} ${yFor(pt.runs).toFixed(1)}`)
      .join(' ');

  const last1 = p1[p1.length - 1];
  const last2 = p2[p2.length - 1];

  return (
    <section
      aria-label="Run race comparison chart"
      className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5"
    >
      <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
        <h2 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
          {t1} vs {t2} Run Race
        </h2>
        <div className="flex items-center gap-3 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-3 rounded-sm bg-emerald-400 inline-block" />
            Inn 1 ({t1})
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-3 rounded-sm bg-sky-400 inline-block" />
            Inn 2 ({t2})
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full max-h-[160px] h-auto"
        role="img"
        aria-label={`Cumulative runs comparison between ${t1} and ${t2} across ${oversPerInnings} overs`}
      >
        {/* Y-axis runs labels & grid lines */}
        {[0, midRuns, maxRuns].map((val) => (
          <g key={val}>
            <line
              x1={padL}
              y1={yFor(val)}
              x2={W - padR}
              y2={yFor(val)}
              stroke="#1e293b"
              strokeWidth="1"
            />
            <text
              x={padL - 5}
              y={yFor(val) + 3}
              fontSize="8.5"
              textAnchor="end"
              fill="#94a3b8"
            >
              {val}
            </text>
          </g>
        ))}

        {/* Axis titles */}
        <text
          x={8}
          y={padT + plotH / 2}
          fontSize="7.5"
          fill="#64748b"
          textAnchor="middle"
          transform={`rotate(-90 8 ${padT + plotH / 2})`}
        >
          Runs
        </text>
        <text
          x={padL + plotW / 2}
          y={H - 2}
          fontSize="7.5"
          fill="#64748b"
          textAnchor="middle"
        >
          Overs
        </text>

        {/* X-axis over markers */}
        {Array.from({ length: oversPerInnings + 1 }, (_, i) => i).map((ov) => (
          <text
            key={ov}
            x={xFor(ov * 6)}
            y={H - 12}
            fontSize="8.5"
            textAnchor="middle"
            fill="#94a3b8"
          >
            {ov}
          </text>
        ))}

        {/* Both innings lines */}
        {p1.length > 1 && (
          <path d={toPath(p1)} fill="none" stroke="#34d399" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        )}
        {p2.length > 1 && (
          <path d={toPath(p2)} fill="none" stroke="#38bdf8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        )}

        {/* End dots + score labels */}
        {last1 && (
          <g>
            <circle cx={xFor(last1.legalBall)} cy={yFor(last1.runs)} r="3" fill="#34d399" />
            <text
              x={xFor(last1.legalBall) + 4}
              y={yFor(last1.runs) - 2}
              fontSize="8"
              fontWeight="bold"
              fill="#34d399"
            >
              {last1.runs}
            </text>
          </g>
        )}
        {last2 && (
          <g>
            <circle cx={xFor(last2.legalBall)} cy={yFor(last2.runs)} r="3" fill="#38bdf8" />
            <text
              x={xFor(last2.legalBall) + 4}
              y={yFor(last2.runs) + 8}
              fontSize="8"
              fontWeight="bold"
              fill="#38bdf8"
            >
              {last2.runs}
            </text>
          </g>
        )}
      </svg>
    </section>
  );
}
