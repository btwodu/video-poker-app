import { useEffect, useState } from 'react';
import { findGame } from './data';
import type { GoalId } from './data/types';
import { loadGoal, saveGoal } from './storage/store';
import { Home } from './components/Home';
import { BaseGameDetail } from './components/BaseGameDetail';
import { FeatureDetail } from './components/FeatureDetail';
import { LogScreen } from './components/planner/LogScreen';
import { MachineScreen } from './components/planner/MachineScreen';
import { PlannerHelp } from './components/planner/PlannerHelp';
import { PlanScreen } from './components/planner/PlanScreen';
import { SettingsScreen } from './components/planner/SettingsScreen';
import { BetsScreen } from './components/craps/BetsScreen';
import { TableScreen } from './components/craps/TableScreen';
import { PrimerScreen } from './components/craps/PrimerScreen';
import { RoulettePrimerScreen } from './components/roulette/RoulettePrimerScreen';
import { RouletteMethodScreen } from './components/roulette/RouletteMethodScreen';
import { CrapsHelp } from './components/craps/CrapsHelp';
import { CrapsSystemsScreen } from './components/craps/CrapsSystemsScreen';
import { DrillScreen } from './components/craps/DrillScreen';
import { CrapsPlanScreen } from './components/craps/CrapsPlanScreen';
import { RouletteHelp } from './components/roulette/RouletteHelp';
import { RouletteScreen } from './components/roulette/RouletteScreen';
import { RouletteDrillScreen } from './components/roulette/RouletteDrillScreen';
import { RouletteTableScreen } from './components/roulette/RouletteTableScreen';
import { SystemsScreen } from './components/roulette/SystemsScreen';
import { Trainer } from './components/Trainer';
import { ObservationLog } from './components/ObservationLog';
import { SourcesPage } from './components/Sources';

const currentRoute = () => window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);

export function App() {
  const [route, setRoute] = useState(currentRoute);
  const [goal, setGoalState] = useState<GoalId>(loadGoal);

  useEffect(() => {
    const onHash = () => { setRoute(currentRoute()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const setGoal = (next: GoalId) => { setGoalState(next); saveGoal(next); };
  const [page, id] = route;
  const game = id ? findGame(id) : undefined;

  if (page === 'game' && game) {
    if (game.kind === 'base') return <BaseGameDetail key={game.id} game={game} goal={goal} />;
    return <FeatureDetail key={game.id} game={game} goal={goal} />;
  }
  if (page === 'train' && game?.kind === 'base') return <Trainer key={game.id} game={game} />;
  if (page === 'planner') return <PlanScreen />;
  if (page === 'session') return <MachineScreen />;
  if (page === 'sessions') return <LogScreen />;
  if (page === 'planner-settings') return <SettingsScreen />;
  if (page === 'planner-help') return <PlannerHelp />;
  if (page === 'craps') return <BetsScreen />;
  if (page === 'craps-table') return <TableScreen />;
  if (page === 'craps-primer') return <PrimerScreen />;
  if (page === 'roulette-primer') return <RoulettePrimerScreen />;
  if (page === 'roulette-method') return <RouletteMethodScreen />;
  if (page === 'craps-help') return <CrapsHelp />;
  if (page === 'craps-systems') return <CrapsSystemsScreen />;
  if (page === 'craps-drills') return <DrillScreen />;
  if (page === 'craps-plan') return <CrapsPlanScreen goal={goal} />;
  if (page === 'roulette-help') return <RouletteHelp />;
  if (page === 'roulette-drills') return <RouletteDrillScreen />;
  if (page === 'roulette-table') return <RouletteTableScreen />;
  if (page === 'roulette-systems') return <SystemsScreen />;
  if (page === 'roulette') return <RouletteScreen />;
  if (page === 'log') return <ObservationLog />;
  if (page === 'sources') return <SourcesPage />;
  return <Home goal={goal} setGoal={setGoal} />;
}
