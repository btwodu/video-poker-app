import { useState } from 'react';
import type { Cents } from '../../planner/math';

/** Dollar entry on the numeric keypad. Reports integer cents, or null while empty. */
export function MoneyInput({ label, initial, onChange }: { label: string; initial?: Cents; onChange: (cents: Cents | null) => void }) {
  const [text, setText] = useState(initial === undefined ? '' : (initial / 100).toFixed(2));
  return (
    <div className="currency money-input">
      <span aria-hidden="true">$</span>
      <input
        aria-label={label} inputMode="decimal" placeholder="0.00" value={text}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const cleaned = e.target.value.replace(/[^0-9.]/g, '');
          setText(cleaned);
          const n = Number(cleaned);
          onChange(cleaned === '' || !Number.isFinite(n) ? null : Math.round(n * 100));
        }}
      />
    </div>
  );
}
