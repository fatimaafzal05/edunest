import { useState } from 'react';
import { rs, monthLabel } from '../api.js';

// Grouped bars: fees collected vs expenses per month. One y-axis (both in rupees),
// legend + hover tooltip + a table view (orange is below 3:1 contrast, so the table is the relief).
const SERIES = [
  { key: 'collected', label: 'Fees collected', color: 'var(--series-1)' },
  { key: 'expenses', label: 'Expenses', color: 'var(--series-2)' },
];

export default function TrendChart({ data }) {
  const [hover, setHover] = useState(null);
  const [table, setTable] = useState(false);
  const W = 760; const H = 240; const L = 56; const B = 26; const T = 10;
  const max = Math.max(1, ...data.flatMap((d) => SERIES.map((s) => d[s.key])));
  const nice = (() => { const p = 10 ** Math.floor(Math.log10(max)); return Math.ceil(max / p) * p; })();
  const y = (v) => T + (H - T - B) * (1 - v / nice);
  const band = (W - L) / data.length;
  const barW = Math.min(16, (band - 12) / 2);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * nice);
  const short = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${Math.round(v / 1e3)}k` : v);

  return (
    <div>
      <div className="row between" style={{ marginBottom: 8 }}>
        <div className="chart-legend">{SERIES.map((s) => <span key={s.key}><i style={{ background: s.color }} />{s.label}</span>)}</div>
        <button className="sm ghost" onClick={() => setTable(!table)}>{table ? 'Show chart' : 'Show table'}</button>
      </div>
      {table ? (
        <div className="table-wrap"><table>
          <thead><tr><th>Month</th>{SERIES.map((s) => <th key={s.key} className="num">{s.label}</th>)}</tr></thead>
          <tbody>{data.map((d) => <tr key={d.month}><td>{monthLabel(d.month)}</td>{SERIES.map((s) => <td key={s.key} className="num">{rs(d[s.key])}</td>)}</tr>)}</tbody>
        </table></div>
      ) : (
        <div style={{ position: 'relative' }}>
          <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Monthly fees collected and expenses">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={L} x2={W} y1={y(t)} y2={y(t)} stroke="var(--line-2)" />
                <text x={L - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--ink-3)">{short(t)}</text>
              </g>
            ))}
            {data.map((d, i) => {
              const x0 = L + i * band + (band - barW * 2 - 2) / 2;
              return (
                <g key={d.month} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                  <rect x={L + i * band} y={T} width={band} height={H - T - B} fill={hover === i ? 'rgba(19,33,31,.04)' : 'transparent'} />
                  {SERIES.map((s, j) => {
                    const top = y(d[s.key]); const h = Math.max(0, H - B - top);
                    const r = Math.min(4, h, barW / 2);
                    const x = x0 + j * (barW + 2);
                    // rounded top, square baseline
                    const path = h > 0 ? `M${x},${H - B} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${H - B} Z` : '';
                    return path && <path key={s.key} d={path} fill={s.color} />;
                  })}
                  <text x={L + i * band + band / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--ink-3)">{monthLabel(d.month).split(' ')[0]}</text>
                </g>
              );
            })}
            <line x1={L} x2={W} y1={H - B} y2={H - B} stroke="var(--line)" />
          </svg>
          {hover != null && (
            <div className="tooltip" style={{ left: `${((L + hover * band + band / 2) / W) * 100}%`, top: `${(y(Math.max(data[hover].collected, data[hover].expenses)) / H) * 100}%` }}>
              <b>{monthLabel(data[hover].month)}</b><br />
              {SERIES.map((s) => <div key={s.key}><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: s.color, marginRight: 6 }} />{s.label}: {rs(data[hover][s.key])}</div>)}
              <div>Billed: {rs(data[hover].billed)}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
