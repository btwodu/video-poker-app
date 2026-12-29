import { machineById, MACHINES, saveMachine, type Machine } from '../../roulette/storage';
import { Chips } from '../common';

/** Which machine is being played. One choice, shared by the bet builder, the systems screen and the practice table. */
export function MachineSwitch({ value, onChange, onFelt = false }: { value: Machine; onChange: (m: Machine) => void; onFelt?: boolean }) {
  return (
    <>
      <p className={onFelt ? 'field-label on-felt-label' : 'field-label'}>Machine</p>
      <Chips
        label="Machine" options={MACHINES.map((m) => m.id)} value={value.id} format={(id) => machineById(id).name}
        onChange={(id) => { if (id !== value.id) { saveMachine(id); onChange(machineById(id)); } }}
      />
    </>
  );
}
