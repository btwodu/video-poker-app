import { CRAPS, oddsLabel, type CrapsSettings } from '../../craps/storage';
import { Chips, Section } from '../common';

const dollars = (cents: number) => `$${cents / 100}`;

/** The rules that differ between tables. Shared by the bets screen and the session screen. */
export function TableRulesCard({ settings, update, full = true }: {
  settings: CrapsSettings; update: (change: Partial<CrapsSettings>) => void; full?: boolean;
}) {
  const { rules } = CRAPS;
  return (
    <Section title="Your table">
      <p className="muted small">Read these off the table placard and the layout.</p>
      <p className="field-label">Table minimum</p>
      <Chips label="Table minimum" options={rules.minimumChoicesCents} value={settings.minimumCents} onChange={(v) => update({ minimumCents: v })} format={dollars} />
      <p className="field-label">Odds allowed</p>
      <Chips label="Odds allowed" options={rules.oddsPresets.map((p) => p.id)} value={settings.oddsId} onChange={(v) => update({ oddsId: v })} format={oddsLabel} />
      {full && (
        <>
          <p className="field-label">Field pays on 12</p>
          <Chips label="Field pays on 12" options={rules.field12Choices} value={settings.field12} onChange={(v) => update({ field12: v })} format={(v) => (v === 3 ? 'Triple' : 'Double')} />
          <p className="field-label">Buy bet commission</p>
          <Chips
            label="Buy bet commission" options={['upfront', 'onWin'] as const} value={settings.buyCommission}
            onChange={(v) => update({ buyCommission: v })} format={(v) => (v === 'upfront' ? 'When you bet' : 'Only on a win')}
          />
        </>
      )}
    </Section>
  );
}
