import React from 'react';

// Crisp, lightweight inline SVG comparing cumulative runs ball-by-ball (IND vs AUS).
export default function RunRaceChart({ scorecard }) {
  const maxBalls = (scorecard.oversPerInnings || 3) * 6;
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

  const W = 320;
  const H = 140;
  const padL = 28;
  const padR = 12;
  const padT = 12;
  const padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xFor = (ball) => padL + (Math.min(ball, maxBalls) / maxBalls) * plotW;
  const yFor = (runs) => padT + plotH - (runs / maxRuns) * plotH;

  const toPath = (pts) =>
    pts
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xFor(pt.legalBall).toFixed(1)} ${yFor(pt.runs).toFixed(1)}`)
      .join(' ');

  const midRuns = Math.round(maxRuns / 2);

  return (
    <section
      aria-label="Run race comparison chart"
      className="rounded-2xl bg-slate-900 border border-slate-800 p-4"
    >
      <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
        <h2 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
          {t1} vs {t2} Run Race
        </h2>
        <div className="flex items-center gap-3 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-3 rounded-sm bg-emerald-400 inline-block" />
            {t1}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-3 rounded-sm bg-sky-400 inline-block" />
            {t2}
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto"
        role="img"
        aria-label={`Cumulative runs comparison between ${t1} and ${t2}`}
      >
        {/* Grid lines */}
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
              fontSize="9"
              textAnchor="end"
              fill="#94a3b8"
            >
              {val}
            </text>
          </g>
        ))}

        {/* X-axis over markers */}
        {Array.from({ length: scorecard.oversPerInnings || 3 }, (_, i) => i + 1).map((ov) => (
          <text
            key={ov}
            x={xFor(ov * 6)}
            y={H - 5}
            fontSize="9"
            textAnchor="middle"
            fill="#94a3b8"
          >
            Ov {ov}
          </text>
        ))}

        {p1.length > 1 && (
          <path d={toPath(p1)} fill="none" stroke="#34d399" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        )}
        {p2.length > 1 && (
          <path d={toPath(p2)} fill="none" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        )}

        {p1.length > 0 && (
          <circle
            cx={xFor(p1[p1.length - 1].legalBall)}
            cy={yFor(p1[p1.length - 1].runs)}
            r="3.5"
            fill="#34d399"
          />
        )}
        {p2.length > 0 && (
          <circle
            cx={xFor(p2[p2.length - 1].legalBall)}
            cy={yFor(p2[p2.length - 1].runs)}
            r="3.5"
            fill="#38bdf8"
          />
        )}
      </svg>
    </section>
  );
}
