import type { Params } from '../sim/params';
import type { Metrics, Shock } from '../sim/types';

export type SpeedMode = 1 | 10 | 100 | 'max';
export type WorkerBankerKind = 'taylor' | 'manual' | 'neural';

export interface HouseholdSnapshot {
  employed: boolean;
  wage: number;
  deposits: number;
}

export interface FirmSnapshot {
  alive: boolean;
  inventory: number;
  liquidity: number;
  price: number;
  wageOffer: number;
  employees: number;
}

export interface BankSnapshot {
  capitalRatio: number;
  reserves: number;
  loans: number;
  failed: boolean;
}

export interface AgentSnapshot {
  tick: number;
  households: HouseholdSnapshot[];
  firms: FirmSnapshot[];
  banks: BankSnapshot[];
}

export type WorkerInMessage =
  | { type: 'init'; params: Params; seed: number; banker: WorkerBankerKind; neuralWeights?: number[]; durationTicks?: number }
  | { type: 'setSpeed'; speed: SpeedMode }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'setManualRate'; rate: number }
  | { type: 'reset' }
  | { type: 'injectShock'; shock: Shock; label: string };

export type WorkerOutMessage =
  | { type: 'metrics'; rows: Metrics[] }
  | { type: 'agentSnapshot'; snapshot: AgentSnapshot }
  | { type: 'shockApplied'; tick: number; label: string }
  | { type: 'runComplete' };
