import { useState } from 'react';
import type { InputField } from '../slots/types';

/** Dollar entry: the player types exactly what the cabinet shows. */
export function Currency({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(value ? String(value) : '');
  return (
    <div className="currency">
      <span aria-hidden="true">$</span>
      <input
        aria-label={label} inputMode="decimal" placeholder="0.00" value={text}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const cleaned = e.target.value.replace(/[^0-9.]/g, '');
          setText(cleaned);
          const n = Number(cleaned);
          onChange(Number.isFinite(n) ? Math.round(n * 100) / 100 : 0);
        }}
      />
    </div>
  );
}

/** One input, with the control matched to its range: buttons, slider with fine controls, or dollars. */
export function SlotInput({ field, value, onChange }: { field: InputField; value: number; onChange: (v: number) => void }) {
  const step = field.step ?? 1;
  const count = Math.round((field.max - field.min) / step) + 1;
  const widget = field.widget ?? (field.choices || count <= 12 ? 'buttons' : 'slider_fine');
  const clamp = (v: number) => Math.min(field.max, Math.max(field.min, v));

  if (widget === 'currency') return <Currency label={field.label} value={value} onChange={onChange} />;
  if (widget === 'buttons') {
    const choices = field.choices ?? Array.from({ length: count }, (_, i) => ({ value: field.min + i * step, label: String(field.min + i * step) }));
    return (
      <div className="chips" role="group" aria-label={field.label}>
        {choices.map((c) => (
          <button type="button" key={c.value} className={c.value === value ? 'chip on' : 'chip'} onClick={() => onChange(c.value)}>{c.label}</button>
        ))}
      </div>
    );
  }
  return (
    <div className="slider-fine">
      <input
        type="range" aria-label={`${field.label} (coarse)`} min={field.min} max={field.max} step={field.coarseStep ?? step}
        value={value} onChange={(e) => onChange(clamp(Number(e.target.value)))}
      />
      <div className="stepper">
        <button type="button" aria-label={`Decrease ${field.label}`} onClick={() => onChange(clamp(value - step))}>−</button>
        <input
          aria-label={field.label} inputMode="numeric" pattern="[0-9]*" value={value}
          onFocus={(e) => e.target.select()}
          onChange={(e) => onChange(clamp(Number(e.target.value.replace(/\D/g, '')) || field.min))}
        />
        <button type="button" aria-label={`Increase ${field.label}`} onClick={() => onChange(clamp(value + step))}>+</button>
      </div>
    </div>
  );
}
