/// <reference lib="webworker" />
/** Runs the session simulation off the main thread so the screen stays responsive. */
import type { TableRules } from './bets';
import { bankrollNeed, simulate, type BankrollNeed, type SessionPlan, type Summary } from './simulate';
import { STRATEGIES } from './strategies';

export interface SimRequest { id: number; rules: TableRules; plan: SessionPlan; sessions: number; needSessions: number }
export interface StrategyResult { strategyId: string; summary: Summary; need: BankrollNeed }
export interface SimResponse { id: number; results: StrategyResult[] }

export function runAll(request: SimRequest): SimResponse {
  const results = STRATEGIES.map((s) => ({
    strategyId: s.id,
    summary: simulate(s, request.rules, request.plan, request.sessions),
    need: bankrollNeed(s, request.rules, request.plan.rolls, request.needSessions),
  }));
  return { id: request.id, results };
}

self.onmessage = (event: MessageEvent<SimRequest>) => {
  (self as DedicatedWorkerGlobalScope).postMessage(runAll(event.data));
};
