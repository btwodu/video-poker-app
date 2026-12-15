import type { KeyboardEvent } from 'react';
import type { TableRules } from '../../craps/bets';
import { areaFacts, areaOf, betName, MENU, menuAmount, menuBlocked, type MenuItem } from '../../craps/coach';
import type { Table, TableBet } from '../../craps/table';

/**
 * One end of a craps table, simplified to fit a phone held upright. Every betting
 * area is a button: tapping it is reported to the screen, which decides what happens.
 * Sizes are in the SVG's own units (the drawing is 360 wide).
 */
interface Box { x: number; y: number; w: number; h: number }
interface Area extends Box { id: string; title: string; sub?: string }

const BAR = (id: string, y: number, h: number, title: string, sub?: string): Area => ({ id, x: 0, y, w: 360, h, title, sub });
const ROW = (y: number, h: number, cells: [string, string, string?][]): Area[] =>
  cells.map(([id, title, sub], i): Area => ({ id, x: i * (364 / cells.length), y, w: 364 / cells.length - 4, h, title, sub }));
/** `sub` text of "pays" is filled in from the bet maths when drawn. */
const AREAS: Area[] = [
  BAR('dontCome', 0, 36, "DON'T COME BAR", '12 pushes'),
  ...[4, 5, 6, 8, 9, 10].map((n, i): Area => ({ id: `place${n}`, x: (i % 3) * 122, y: 40 + Math.floor(i / 3) * 60, w: 116, h: 56, title: String(n), sub: 'pays' })),
  ...ROW(160, 36, [['buy4', 'BUY 4', '2 to 1, 5% fee'], ['big6', 'BIG 6', 'pays'], ['big8', 'BIG 8', 'pays'], ['buy10', 'BUY 10', '2 to 1, 5% fee']]),
  BAR('come', 200, 40, 'COME'),
  BAR('field', 244, 48, 'FIELD', '2 · 3 · 4 · 9 · 10 · 11 · 12'),
  BAR('dontPass', 296, 36, "DON'T PASS BAR", '12 pushes'),
  BAR('pass', 336, 44, 'PASS LINE'),
  BAR('anySeven', 388, 34, 'ANY SEVEN', 'pays'),
  ...ROW(426, 44, [['hard4', 'HARD 4', 'pays'], ['hard6', 'HARD 6', 'pays'], ['hard8', 'HARD 8', 'pays'], ['hard10', 'HARD 10', 'pays']]),
  ...ROW(474, 44, [['aces', 'TWO', 'pays'], ['aceDeuce', 'THREE', 'pays'], ['yo', 'YO 11', 'pays'], ['boxcars', 'TWELVE', 'pays']]),
  ...ROW(522, 36, [['horn', 'HORN', '2 · 3 · 11 · 12'], ['anyCraps', 'ANY CRAPS', 'pays']]),
];
const HEIGHT = 558;

const short = (cents: number) => `$${Math.round(cents / 100)}`;

function Chip({ x, y, amount, kind }: { x: number; y: number; amount: number; kind: 'flat' | 'odds' | 'dont' }) {
  return (
    <g className={`felt-chip felt-chip-${kind}`} aria-hidden="true">
      <circle cx={x} cy={y} r={11} />
      <text x={x} y={y + 3}>{short(amount)}</text>
    </g>
  );
}

/** Where each bet's chip, and its odds chip, sits inside its area. */
function chipSpots(area: Area, b: TableBet): { flat: [number, number]; odds: [number, number] } {
  const mid = area.y + area.h / 2;
  if (area.id.startsWith('place')) {
    // Top row: come bet, its odds, then the place bet. Bottom row: don't come bet and its odds.
    if (b.kind === 'come') return { flat: [area.x + 54, area.y + 14], odds: [area.x + 78, area.y + 14] };
    if (b.kind === 'dontCome') return { flat: [area.x + 78, area.y + 42], odds: [area.x + 102, area.y + 42] };
    return { flat: [area.x + 102, area.y + 14], odds: [area.x + 102, area.y + 14] };
  }
  if (area.w < 360) return { flat: [area.x + area.w - 14, area.y + area.h - 14], odds: [area.x + area.w - 14, area.y + area.h - 14] };
  return { flat: [306, mid], odds: [334, mid] };
}

/** The height of the layout down to the pass line, leaving out the centre bets. */
export const LINE_HEIGHT = 380;

/**
 * With `onTap` the areas are buttons. Without it the layout is a picture: `lit` names the
 * areas to draw attention to (the rest are faded) and `height` can cut the drawing short.
 */
export function TableLayout({ table, rules, rack = 0, selected = null, onTap, lit = null, height = HEIGHT, label = 'Craps table layout' }: {
  table: Table; rules: TableRules; rack?: number; selected?: string | null; onTap?: (item: MenuItem) => void;
  lit?: string[] | null; height?: number; label?: string;
}) {
  const picture = !onTap;
  return (
    <svg className={`felt-layout${picture ? ' picture' : ''}`} viewBox={`-2 -2 364 ${height + 4}`} role={picture ? 'img' : 'group'} aria-label={label}>
      {AREAS.filter((area) => area.y + area.h <= height).map((area) => {
        const item = MENU.find((m) => m.id === area.id) as MenuItem;
        const bets = table.bets.filter((b) => areaOf(b) === area.id);
        const blocked = menuBlocked(table, item, rules, rack);
        const dim = !picture && blocked !== null && bets.length === 0;
        const shade = picture && lit ? (lit.includes(area.id) ? ' lit' : ' faded') : '';
        const isNumber = area.id.startsWith('place');
        const pointHere = isNumber && table.point === item.number;
        const pays = areaFacts(item, rules).pays;
        const sub = area.sub === 'pays' ? (isNumber ? `place ${pays}` : pays) : area.sub;
        const areaLabel = bets.length === 0
          ? `${item.label} ${short(menuAmount(item, rules))}`
          : `${item.label}: ${bets.map((b) => `${betName(b)} ${short(b.amount)}${b.odds ? ` with ${short(b.odds)} odds` : ''}`).join(', ')}`;
        return (
          <g
            key={area.id} data-area={area.id}
            {...(onTap ? {
              role: 'button', tabIndex: 0, 'aria-label': areaLabel, 'aria-disabled': dim || undefined, 'aria-pressed': selected === area.id,
              onClick: () => onTap(item),
              onKeyDown: (e: KeyboardEvent<SVGGElement>) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTap(item); } },
            } : { 'aria-hidden': true })}
            className={`felt-area${selected === area.id ? ' selected' : ''}${dim ? ' dim' : ''}${pointHere ? ' point' : ''}${shade}`}
          >
            <rect x={area.x} y={area.y} width={area.w} height={area.h} rx={5} />
            {isNumber ? (
              <>
                <text className="felt-number" x={area.x + 24} y={area.y + 38}>{area.title}</text>
                <text className="felt-sub" x={area.x + 6} y={area.y + 51}>{sub}</text>
              </>
            ) : area.w < 360 ? (
              <>
                <text className="felt-title small" x={area.x + 7} y={area.y + (area.h < 40 ? 15 : 19)}>{area.title}</text>
                <text className="felt-sub" x={area.x + 7} y={area.y + (area.h < 40 ? 29 : 35)}>{sub}</text>
              </>
            ) : (
              <>
                <text className="felt-title" x={14} y={area.y + (area.sub && area.sub !== 'pays' ? area.h / 2 - 1 : area.h / 2 + 5)}>{area.title}</text>
                {sub && <text className="felt-sub" x={area.sub === 'pays' ? 130 : 14} y={area.sub === 'pays' ? area.y + area.h / 2 + 4 : area.y + area.h / 2 + 14}>{sub}</text>}
              </>
            )}
            {pointHere && (
              <g className="felt-puck on" aria-hidden="true"><circle cx={area.x + 16} cy={area.y + 14} r={10} /><text x={area.x + 16} y={area.y + 17}>ON</text></g>
            )}
            {bets.map((b) => {
              const spot = chipSpots(area, b);
              const dont = b.kind === 'dontCome' || b.kind === 'dontPass';
              return (
                <g key={`${b.kind}:${b.number}`}>
                  <Chip x={spot.flat[0]} y={spot.flat[1]} amount={b.amount} kind={dont ? 'dont' : 'flat'} />
                  {b.odds > 0 && <Chip x={spot.odds[0]} y={spot.odds[1]} amount={b.odds} kind="odds" />}
                </g>
              );
            })}
          </g>
        );
      })}
      {table.point === null && (
        <g className="felt-puck off" aria-hidden="true"><circle cx={338} cy={18} r={11} /><text x={338} y={21}>OFF</text></g>
      )}
    </svg>
  );
}
