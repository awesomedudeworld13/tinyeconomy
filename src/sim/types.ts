import type { Rng } from './rng';
import type { Params } from './params';

export interface Household {
  id: number;
  employerId: number | null;
  wage: number;
  deposits: number;
  bankId: number;
  reservationWage: number;
}

export interface Firm {
  id: number;
  price: number;
  wageOffer: number;
  inventory: number;
  liquidity: number;
  bankId: number;
  loan: number;
  employees: number[]; // household ids
  demandMA: number;
  vacancies: number;
  alive: boolean;
  respawnCountdown: number; // ticks until a dead firm respawns
}

export interface Bank {
  id: number;
  reserves: number;
  loans: number;
  failedTicksRemaining: number; // >0 while failed/recapitalizing
}

export type BankerKind = 'taylor' | 'manual' | 'neural';

export interface Observation {
  inflationEMA: number;
  unemployment: number;
  outputGapEMA: number;
  creditGrowth: number;
  lastRate: number;
  minBankCapitalRatio: number;
}

export type Banker = (obs: Observation) => number;

export type Shock =
  | { type: 'productivity'; factor: number }
  | { type: 'confidence'; factor: number; ticks: number }
  | { type: 'bankCapital'; bankId: number; loss: number }
  | { type: 'wageShock'; factor: number };

export interface Metrics {
  tick: number;
  gdp: number;
  realGdp: number;
  cpi: number;
  inflation: number;
  inflationEMA: number;
  unemployment: number;
  policyRate: number;
  avgWage: number;
  totalCredit: number;
  bankCapitalRatios: number[];
  giniWealth: number;
  bankruptciesThisTick: number;
  bankFailuresThisTick: number;
  moneySupply: number;
  govBalance: number;
  // Flow ledger for this tick — tracks every channel that can change moneySupply,
  // so the conservation invariant (moneySupply delta == these flows) is checkable.
  govSpendingFlow: number;
  govRevenueFlow: number;
  haircutsFlow: number;
  loansIssuedFlow: number;
  principalRepaidFlow: number;
  loanInterestFlow: number;
  depositInterestFlow: number;
}

/** Confidence shock currently suppressing/boosting consumption. */
export interface ActiveConfidenceShock {
  factor: number;
  ticksRemaining: number;
}

export interface TickFlows {
  govSpending: number;
  govRevenue: number;
  haircuts: number;
  loansIssued: number;
  principalRepaid: number;
  loanInterest: number;
  depositInterest: number;
  gdp: number;
  realGdp: number;
  bankruptcies: number;
  bankFailures: number;
}

export interface SimState {
  tick: number;
  params: Params;
  rng: Rng;
  banker: Banker;
  households: Household[];
  firms: Firm[];
  banks: Bank[];
  policyRate: number;
  govBalance: number;
  productivity: number;
  confidenceShock: ActiveConfidenceShock | null;
  cpiHistory: number[];
  realGdpHistory: number[];
  creditHistory: number[];
  inflationEMA: number;
  outputGapEMA: number;
  history: Metrics[];
}
