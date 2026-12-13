import type { TableRules } from '../../craps/bets';
import { areaOf, betName, MENU, menuAmount, menuBlocked, type MenuItem } from '../../craps/coach';
import type { Table, TableBet } from '../../craps/table';

/**
 * One end of a craps table, simplified to fit a phone held upright. Every betting
 * area is a button: tapping it is reported to the screen, which decides what happens.
 * Sizes are in the SVG's own units (the drawing is 360 wide).
 */
interface Box { x: number; y: number; w: number; h: number }
interface Area extends Box { id: string; title: string; sub?: string }

const BAR = (id: string, y: number, h: number, title: string, sub?: string): Area => ({ id, x: 0, y, w: 360, h, title, sub });
const AREAS: Area[] = [
  BAR('dontCome', 0, 40, "DON'T COME BAR", '12 pushes'),
  ...[4, 5, 6, 8, 9, 10].map((n, i): Area => ({ id: `place${n}`, x: (i % 3) * 122, y: 44 + Math.floor(i / 3) * 60, w: 116, h: 56, title: String(n) })),
  BAR('come', 164, 44, 'COME'),
  BAR('field', 212, 52, 'FIELD', '2 · 3 · 4 · 9 · 10 · 11 · 12'),
  BAR('dontPass', 268, 40, "DON'T PASS BAR", '12 pushes'),
  BAR('pass', 312, 48, 'PASS LINE'),
  ...[['hard6', 'HARD 6', '3 · 3'], ['hard8', 'HARD 8', '4 · 4'], ['anySeven', 'ANY 7', 'one roll'], ['yo', 'YO 11', 'one roll']]
    .map(([id, title, sub], i): Area => ({ id, x: i * 91, y: 366, w: 87, h: 48, title, sub })),
];
const HEIGHT = 414;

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
    if (b.kind === 'come') return { flat: [area.x + 56, area.y + 16], odds: [area.x + 80, area.y + 16] };
    if (b.kind === 'dontCome') return { flat: [area.x + 56, area.y + 41], odds: [area.x + 80, area.y + 41] };
    return { flat: [area.x + 102, area.y + 29], odds: [area.x + 102, area.y + 29] };
  }
  if (area.w < 360) return { flat: [area.x + area.w - 16, area.y + 15], odds: [area.x + area.w - 16, area.y + 15] };
  return { flat: [306, mid], odds: [334, mid] };
}

export function TableLayout({ table, rules, rack, selected, onTap }: {
  table: Table; rules: TableRules; rack: number; selected: string | null; onTap: (item: MenuItem) => void;
}) {
  return (
    <svg className="felt-layout" viewBox={`-2 -2 364 ${HEIGHT + 4}`} role="group" aria-label="Craps table layout">
      {AREAS.map((area) => {
        const item = MENU.find((m) => m.id === area.id) as MenuItem;
        const bets = table.bets.filter((b) => areaOf(b) === area.id);
        const blocked = menuBlocked(table, item, rules, rack);
        const dim = blocked !== null && bets.length === 0;
        const isNumber = area.id.startsWith('place');
        const pointHere = isNumber && table.point === item.number;
        const label = bets.length === 0
          ? `${item.label} ${short(menuAmount(item, rules))}`
          : `${item.label}: ${bets.map((b) => `${betName(b)} ${short(b.amount)}${b.odds ? ` with ${short(b.odds)} odds` : ''}`).join(', ')}`;
        return (
          <g
            key={area.id} role="button" tabIndex={0} aria-label={label} aria-disabled={dim || undefined} aria-pressed={selected === area.id}
            className={`felt-area${selected === area.id ? ' selected' : ''}${dim ? ' dim' : ''}${pointHere ? ' point' : ''}`}
            onClick={() => onTap(item)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTap(item); } }}
          >
            <rect x={area.x} y={area.y} width={area.w} height={area.h} rx={5} />
            {isNumber ? (
              <text className="felt-number" x={area.x + 24} y={area.y + 44}>{area.title}</text>
            ) : area.w < 360 ? (
              <>
                <text className="felt-title small" x={area.x + 8} y={area.y + 20}>{area.title}</text>
                <text className="felt-sub" x={area.x + 8} y={area.y + 36}>{area.sub}</text>
              </>
            ) : (
              <>
                <text className="felt-title" x={14} y={area.y + (area.sub ? area.h / 2 - 1 : area.h / 2 + 5)}>{area.title}</text>
                {area.sub && <text className="felt-sub" x={14} y={area.y + area.h / 2 + 14}>{area.sub}</text>}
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
        <g className="felt-puck off" aria-hidden="true"><circle cx={338} cy={20} r={11} /><text x={338} y={23}>OFF</text></g>
      )}
    </svg>
  );
}
