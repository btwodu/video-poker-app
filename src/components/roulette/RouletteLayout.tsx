import { colourOf, spotsFor, type Pattern, type Spot, type Wheel } from '../../roulette/bets';
import { modeOf, spotPoint, spotRect, VIEW, type DotMode } from '../../roulette/layout';

const short = (cents: number) => (cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`);
const signedShort = (cents: number) => `${cents > 0 ? '+' : cents < 0 ? '−' : ''}${Math.abs(Math.round(cents / 100))}`;

function Chip({ x, y, amount }: { x: number; y: number; amount: number }) {
  return (
    <g className="felt-chip felt-chip-flat" aria-hidden="true">
      <circle cx={x} cy={y} r={10} />
      <text x={x} y={y + 3}>{short(amount)}</text>
    </g>
  );
}

const OUTSIDE_TEXT: Record<string, string> = { low: '1–18', high: '19–36', even: 'EVEN', odd: 'ODD', red: 'RED', black: 'BLACK', 'dozen:1': '1st 12', 'dozen:2': '2nd 12', 'dozen:3': '3rd 12' };

/**
 * The roulette felt as buttons. Numbers and outside bets are boxes; splits, corners,
 * streets and six lines are dots, shown one kind at a time so each is big enough to tap.
 * Each number shows what the whole pattern would win or lose if it came up.
 */
export function RouletteLayout({ wheel, pattern, mode = 'number', selected = null, results = null, onTap, lit = null, caption = 'Roulette layout' }: {
  wheel: Wheel; pattern: Pattern; mode?: DotMode | 'number'; selected?: string | null;
  /** Result of the whole pattern on each pocket, in cents; omitted when nothing is bet. */
  results?: Map<string, number> | null;
  /** Without `onTap` the layout is a picture: `lit` names the boxes to draw attention to and the rest are faded. */
  onTap?: (spot: Spot) => void; lit?: string[] | null; caption?: string;
}) {
  const spots = spotsFor(wheel);
  const picture = !onTap;
  const key = (s: Spot) => (e: React.KeyboardEvent) => { if (onTap && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onTap(s); } };
  const press = (s: Spot) => (onTap
    ? { role: 'button', tabIndex: 0, 'aria-label': label(s), 'aria-pressed': selected === s.id, onClick: () => onTap(s), onKeyDown: key(s) }
    : { 'aria-hidden': true });
  const label = (s: Spot) => `${s.label}${pattern[s.id] ? `, ${short(pattern[s.id])} bet` : ''}`;

  return (
    <svg className={`felt-layout roulette-layout${picture ? ' picture' : ''}`} viewBox={`0 0 ${VIEW.w} ${VIEW.h}`} role={picture ? 'img' : 'group'} aria-label={caption}>
      {spots.map((s) => {
        const r = spotRect(s, wheel);
        if (!r) return null;
        const straight = s.type === 'straight';
        const colour = straight ? colourOf(s.pockets[0]) : s.id === 'red' ? 'red' : s.id === 'black' ? 'black' : 'felt';
        const net = straight && results ? results.get(s.pockets[0]) : undefined;
        const vertical = r.h > r.w * 1.4;
        const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
        return (
          <g
            key={s.id} data-spot={s.id} {...press(s)}
            className={`felt-area r-${colour}${selected === s.id ? ' selected' : ''}${picture && lit ? (lit.includes(s.id) ? ' lit' : ' faded') : ''}`}
          >
            <rect x={r.x} y={r.y} width={r.w} height={r.h} rx={3} />
            {straight ? (
              <>
                <text className="r-number" x={r.x + 17} y={cy + 6}>{s.pockets[0]}</text>
                {net !== undefined && <text className={`r-net ${net > 0 ? 'pos' : net < 0 ? 'neg' : ''}`} x={r.x + r.w - 15} y={r.y + r.h - 6}>{signedShort(net)}</text>}
                {pattern[s.id] > 0 && <Chip x={r.x + r.w - 26} y={r.y + 14} amount={pattern[s.id]} />}
              </>
            ) : (
              <>
                <text className="r-outside" x={cx} y={cy + 4} transform={vertical ? `rotate(-90 ${cx} ${cy})` : undefined}>
                  {s.type === 'column' ? '2 to 1' : OUTSIDE_TEXT[s.id]}
                </text>
                {pattern[s.id] > 0 && <Chip x={vertical ? cx : r.x + r.w - 14} y={vertical ? r.y + r.h - 16 : r.y + 13} amount={pattern[s.id]} />}
              </>
            )}
          </g>
        );
      })}
      {spots.map((s) => {
        const p = spotPoint(s, wheel);
        if (!p) return null;
        const active = !picture && modeOf(s) === mode;
        const amount = pattern[s.id] ?? 0;
        if (!active) return amount > 0 ? <Chip key={s.id} x={p.x} y={p.y} amount={amount} /> : null;
        return (
          <g key={s.id} {...press(s)} className={`r-dot${selected === s.id ? ' selected' : ''}${amount > 0 ? ' has-bet' : ''}`}>
            <circle className="r-dot-hit" cx={p.x} cy={p.y} r={s.type === 'sixLine' || s.type === 'street' ? 10 : 12} />
            {amount > 0 ? <Chip x={p.x} y={p.y} amount={amount} /> : <circle className="r-dot-mark" cx={p.x} cy={p.y} r={5} />}
          </g>
        );
      })}
    </svg>
  );
}
