import { createRng, type Rng } from './rng';
import type { Params } from './params';
import type {
  Bank,
  Banker,
  Firm,
  Household,
  Metrics,
  Observation,
  Shock,
  SimState,
  TickFlows,
} from './types';
import { gini } from './metrics';

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

export function createSim(params: Params, seed: number, banker: Banker): SimState {
  const rng = createRng(seed);

  const banks: Bank[] = [];
  for (let i = 0; i < params.numBanks; i++) {
    banks.push({ id: i, reserves: 0, loans: 0, failedTicksRemaining: 0 });
  }

  const households: Household[] = [];
  const numUnemployed = Math.round(params.numHouseholds * params.initialUnemploymentRate);
  for (let i = 0; i < params.numHouseholds; i++) {
    households.push({
      id: i,
      employerId: null,
      wage: rng.uniform(params.initialWageMin, params.initialWageMax),
      deposits: params.initialHouseholdDeposits,
      bankId: i % params.numBanks,
      reservationWage: rng.uniform(params.initialWageMin, params.initialWageMax),
    });
  }

  const firms: Firm[] = [];
  for (let i = 0; i < params.numFirms; i++) {
    const wageOffer = rng.uniform(params.initialWageMin, params.initialWageMax);
    const jitter = rng.uniform(params.initialPriceJitterMin, params.initialPriceJitterMax);
    firms.push({
      id: i,
      price: (wageOffer / params.initialProductivity) * params.initialPriceMarkup * jitter,
      wageOffer,
      inventory: params.initialFirmInventory,
      liquidity: params.initialFirmLiquidity,
      bankId: i % params.numBanks,
      loan: 0,
      employees: [],
      demandMA: params.initialFirmInventory,
      vacancies: 0,
      alive: true,
      respawnCountdown: 0,
    });
  }

  // Assign employed households evenly across firms (skip the initial unemployment pool).
  const employedCount = params.numHouseholds - numUnemployed;
  for (let i = 0; i < employedCount; i++) {
    const h = households[i];
    const f = firms[i % firms.length];
    h.employerId = f.id;
    h.wage = f.wageOffer;
    h.reservationWage = f.wageOffer;
    f.employees.push(h.id);
  }
  // demandMA must reflect initial output (employees x productivity), not the inventory
  // constant — otherwise firm planning sees "demand" far below actual headcount and
  // fires most of the workforce on tick 0.
  for (const f of firms) {
    f.demandMA = f.employees.length * params.initialProductivity;
  }

  // Seed bank reserves so capital/loans-equivalent starting ratio matches initialBankCapitalRatio,
  // using each bank's initial deposit book (household + firm balances) as the base.
  for (const bank of banks) {
    const deposits =
      households.filter((h) => h.bankId === bank.id).reduce((s, h) => s + h.deposits, 0) +
      firms.filter((f) => f.bankId === bank.id).reduce((s, f) => s + f.liquidity, 0);
    bank.reserves = deposits * params.initialBankCapitalRatio;
  }

  return {
    tick: 0,
    params,
    rng,
    banker,
    households,
    firms,
    banks,
    policyRate: params.taylorNeutralRate,
    govBalance: 0,
    productivity: params.initialProductivity,
    confidenceShock: null,
    cpiHistory: [],
    realGdpHistory: [],
    creditHistory: [],
    inflationEMA: 0,
    outputGapEMA: 0,
    history: [],
  };
}

function bankDeposits(state: SimState, bankId: number): number {
  let sum = 0;
  for (const h of state.households) if (h.bankId === bankId) sum += h.deposits;
  for (const f of state.firms) if (f.alive && f.bankId === bankId) sum += f.liquidity;
  return sum;
}

function bankCapital(state: SimState, bank: Bank): number {
  return bank.reserves + bank.loans - bankDeposits(state, bank.id);
}

function bankCapitalRatio(state: SimState, bank: Bank): number {
  return bank.loans > 1e-9 ? bankCapital(state, bank) / bank.loans : 1;
}

// Single O(households + firms) pass for all banks' deposits, indexed by bankId —
// used at the few points in the tick where every bank's ratio is needed at once,
// instead of the O(banks x (households + firms)) cost of calling bankDeposits per bank.
function depositsByBank(state: SimState): number[] {
  const deposits = new Array<number>(state.banks.length).fill(0);
  for (const h of state.households) deposits[h.bankId] += h.deposits;
  for (const f of state.firms) if (f.alive) deposits[f.bankId] += f.liquidity;
  return deposits;
}

function capitalRatioFromDeposits(bank: Bank, deposits: number): number {
  return bank.loans > 1e-9 ? (bank.reserves + bank.loans - deposits) / bank.loans : 1;
}

// Partial Fisher-Yates against a scratch array that's copied from the source ONCE per
// tick and reused (re-scrambled a little further) across every household's draw within
// that tick — each draw only touches k positions instead of re-copying/reshuffling all
// n firms. Order doesn't need to reset between households: the scratch array always
// contains every firm exactly once, so k fresh random swaps yield a uniformly random
// k-subset regardless of what order it was already in. Called once per household per
// tick (200x), so this is the hottest inner loop in the whole simulation.
function sampleFirmsInto(rng: Rng, scratch: Firm[], k: number): Firm[] {
  const n = scratch.length;
  if (k >= n) return scratch.slice();
  for (let i = 0; i < k; i++) {
    const j = i + Math.floor(rng.next() * (n - i));
    const tmp = scratch[i];
    scratch[i] = scratch[j];
    scratch[j] = tmp;
  }
  return scratch.slice(0, k);
}

function applyShock(state: SimState, shock: Shock): void {
  switch (shock.type) {
    case 'productivity':
      state.productivity *= shock.factor;
      break;
    case 'confidence':
      state.confidenceShock = { factor: shock.factor, ticksRemaining: shock.ticks };
      break;
    case 'bankCapital': {
      const bank = state.banks[shock.bankId];
      if (bank) bank.reserves -= bankCapital(state, bank) * shock.loss;
      break;
    }
    case 'wageShock':
      for (const h of state.households) h.wage *= shock.factor;
      for (const f of state.firms) f.wageOffer *= shock.factor;
      break;
    default:
      break;
  }
}

export function tick(state: SimState, pendingShocks: Shock[] = []): Metrics {
  const { params, rng } = state;
  for (const shock of pendingShocks) applyShock(state, shock);

  const flows: TickFlows = {
    govSpending: 0,
    govRevenue: 0,
    haircuts: 0,
    loansIssued: 0,
    principalRepaid: 0,
    loanInterest: 0,
    depositInterest: 0,
    gdp: 0,
    realGdp: 0,
    bankruptcies: 0,
    bankFailures: 0,
  };

  // --- Step 1: policy ---------------------------------------------------
  if (state.tick % params.ticksPerPolicyDecision === 0) {
    const depositsSnapshot0 = depositsByBank(state);
    const totalCredit = state.banks.reduce((s, b) => s + b.loans, 0);
    const creditNTicksAgo = state.creditHistory[0] ?? totalCredit;
    const creditGrowth = creditNTicksAgo > 1e-9 ? totalCredit / creditNTicksAgo - 1 : 0;
    const obs: Observation = {
      inflationEMA: state.inflationEMA,
      unemployment: unemploymentRate(state),
      outputGapEMA: state.outputGapEMA,
      creditGrowth,
      lastRate: state.policyRate,
      minBankCapitalRatio: Math.min(...state.banks.map((b, i) => capitalRatioFromDeposits(b, depositsSnapshot0[i]))),
    };
    state.policyRate = clamp(state.banker(obs), 0, 1);
  }
  const loanRate = state.policyRate + params.loanRateSpread;
  const depositRate = Math.max(0, state.policyRate - params.depositRateSpread);

  // --- Step 2: firm planning ---------------------------------------------
  const plannedVacancies = new Map<number, number>();
  // Kept in sync as loans are issued below, so each firm's check reflects loans already
  // granted to earlier firms this tick — same as recomputing bankDeposits per firm, in O(1).
  const step2Deposits = depositsByBank(state);
  for (const firm of state.firms) {
    if (!firm.alive) continue;
    const target = firm.demandMA * params.productionTargetMultiplier;
    const current = firm.employees.length;
    // A firm with 0 employees produces nothing, so it can never realize a sale to
    // grow demandMA off zero — probe-hire 1 worker to break that zero-employment trap.
    const neededWorkers = current === 0 ? Math.max(1, Math.ceil(target / state.productivity)) : Math.ceil(target / state.productivity);
    if (neededWorkers > current) {
      firm.vacancies = neededWorkers - current;
    } else if (neededWorkers < current) {
      firm.vacancies = 0;
      const excess = current - neededWorkers;
      for (let i = 0; i < excess; i++) {
        const idx = Math.floor(rng.next() * firm.employees.length);
        const hId = firm.employees.splice(idx, 1)[0];
        const h = state.households[hId];
        h.employerId = null;
      }
    } else {
      firm.vacancies = 0;
    }
    plannedVacancies.set(firm.id, firm.vacancies);

    const projectedWageBill = firm.employees.length * firm.wageOffer + firm.vacancies * firm.wageOffer;
    const cashNeeded = projectedWageBill - firm.liquidity;
    if (cashNeeded > 0) {
      const bank = state.banks[firm.bankId];
      // A new loan raises both firm liquidity (deposits) and bank.loans by cashNeeded,
      // so capital (reserves + loans - deposits) is unchanged by the loan itself.
      const postLoanCapital = bank.reserves + bank.loans - step2Deposits[bank.id];
      const postLoanLoans = bank.loans + cashNeeded;
      const postLoanRatio = postLoanLoans > 1e-9 ? postLoanCapital / postLoanLoans : 1;
      const annualizedRevenue = firm.demandMA * firm.price * 12;
      const leverage = annualizedRevenue > 1e-9 ? (firm.loan + cashNeeded) / annualizedRevenue : Infinity;
      if (bank.failedTicksRemaining === 0 && postLoanRatio >= params.capitalReq && leverage < params.firmLeverageCap) {
        firm.liquidity += cashNeeded;
        firm.loan += cashNeeded;
        bank.loans += cashNeeded;
        step2Deposits[bank.id] += cashNeeded;
        flows.loansIssued += cashNeeded;
      }
    }
  }

  // --- Step 3: labor market -----------------------------------------------
  const unemployed = state.households.filter((h) => h.employerId === null);
  rng.shuffle(unemployed);
  // Maintained instead of re-filtered every attempt (same content/order a fresh filter
  // would give at each point — removed exactly when a firm's vacancies reach 0).
  const activeVacancyFirms = state.firms.filter((f) => f.alive && f.vacancies > 0);
  for (const h of unemployed) {
    for (let attempt = 0; attempt < params.jobSearchAttempts; attempt++) {
      if (activeVacancyFirms.length === 0) break;
      const idx = Math.floor(rng.next() * activeVacancyFirms.length);
      const firm = activeVacancyFirms[idx];
      if (firm.wageOffer >= h.reservationWage) {
        h.employerId = firm.id;
        h.wage = firm.wageOffer;
        firm.employees.push(h.id);
        firm.vacancies -= 1;
        if (firm.vacancies === 0) activeVacancyFirms.splice(idx, 1);
        break;
      }
    }
  }
  for (const firm of state.firms) {
    if (!firm.alive) continue;
    if (firm.vacancies > 0) {
      firm.wageOffer *= 1 + rng.uniform(0, params.vacancyWageRaiseMax);
    } else if (plannedVacancies.get(firm.id) === 0) {
      firm.wageOffer *= 1 - rng.uniform(0, params.wageCutMax);
    }
    // else: had vacancies and filled them all this tick — no wage change.
  }
  for (const h of state.households) {
    if (h.employerId === null) {
      h.reservationWage *= params.reservationWageDecay;
    } else {
      h.reservationWage = h.wage;
    }
  }

  // --- Step 4: production ---------------------------------------------------
  for (const firm of state.firms) {
    if (!firm.alive) continue;
    firm.inventory += state.productivity * firm.employees.length;
  }

  // --- Step 5: income ---------------------------------------------------
  const employedWages = state.households.filter((h) => h.employerId !== null).map((h) => h.wage);
  const avgWage = employedWages.length > 0 ? employedWages.reduce((a, b) => a + b, 0) / employedWages.length : 1;
  const benefit = params.benefitRatio * avgWage;

  for (const h of state.households) {
    if (h.employerId !== null) {
      const firm = state.firms[h.employerId];
      firm.liquidity -= h.wage;
      const net = h.wage * (1 - params.taxRate);
      h.deposits += net;
      flows.govRevenue += h.wage * params.taxRate;
    } else {
      h.deposits += benefit;
      flows.govSpending += benefit;
    }
  }

  for (const h of state.households) {
    const bank = state.banks[h.bankId];
    const interest = (depositRate / 12) * h.deposits;
    h.deposits += interest;
    bank.reserves -= interest;
    flows.depositInterest += interest;
  }
  for (const firm of state.firms) {
    if (!firm.alive) continue;
    const bank = state.banks[firm.bankId];
    const interest = (depositRate / 12) * firm.liquidity;
    firm.liquidity += interest;
    bank.reserves -= interest;
    flows.depositInterest += interest;
  }

  // --- Step 6: consumption ---------------------------------------------------
  const realRateSignal = clamp(state.policyRate - state.inflationEMA, -params.realRateSignalClamp, params.realRateSignalClamp);
  const confidenceFactor = state.confidenceShock ? state.confidenceShock.factor : 1;
  const soldByFirm = new Array<number>(state.firms.length).fill(0);
  const aliveFirms = state.firms.filter((f) => f.alive); // firm.alive doesn't change during consumption
  const shopScratch = aliveFirms.slice();
  for (const h of state.households) {
    const monthlyIncome = h.employerId !== null ? h.wage * (1 - params.taxRate) : benefit;
    const wageShare = params.consumptionWageShare * confidenceFactor;
    let budget =
      wageShare * monthlyIncome + params.consumptionWealthShare * h.deposits * (1 - params.consumptionRealRateSensitivity * realRateSignal);
    budget = Math.max(0, budget);

    if (aliveFirms.length === 0) continue;
    const sampleSize = Math.min(params.numFirmsToSample, aliveFirms.length);
    const sample = sampleFirmsInto(rng, shopScratch, sampleSize).sort((a, b) => a.price - b.price);
    for (const firm of sample) {
      if (budget <= 1e-9 || firm.inventory <= 1e-9) continue;
      const units = Math.min(budget / firm.price, firm.inventory);
      const cost = units * firm.price;
      firm.inventory -= units;
      firm.liquidity += cost;
      h.deposits -= cost;
      budget -= cost;
      soldByFirm[firm.id] += units;
    }
  }
  if (state.confidenceShock) {
    state.confidenceShock.ticksRemaining -= 1;
    if (state.confidenceShock.ticksRemaining <= 0) state.confidenceShock = null;
  }

  for (const firm of state.firms) {
    if (!firm.alive) continue;
    const sold = soldByFirm[firm.id];
    flows.gdp += sold * firm.price;
    flows.realGdp += sold;
    firm.demandMA = params.demandMaDecay * firm.demandMA + (1 - params.demandMaDecay) * sold;
  }

  // --- Step 7: pricing ---------------------------------------------------
  for (const firm of state.firms) {
    if (!firm.alive) continue;
    const sold = soldByFirm[firm.id];
    const inventoryBeforeSale = firm.inventory + sold;
    if (inventoryBeforeSale > 1e-9 && sold >= params.soldOutThreshold * inventoryBeforeSale) {
      firm.price *= 1 + rng.uniform(0, params.priceRaiseMax);
    } else if (firm.inventory > params.overstockMultiple * firm.demandMA) {
      firm.price *= 1 - rng.uniform(0, params.priceCutMax);
    }
    const floor = firm.wageOffer / state.productivity;
    firm.price = Math.max(firm.price, floor);
  }

  // --- Step 8: debt service & bankruptcy ---------------------------------
  for (const firm of state.firms) {
    if (!firm.alive) continue;
    if (firm.loan > 1e-9) {
      const bank = state.banks[firm.bankId];
      const interest = firm.loan * (loanRate / 12);
      const principal = Math.min(firm.loan, firm.loan * params.loanPrincipalRepayRate);
      firm.liquidity -= interest + principal;
      bank.reserves += interest;
      bank.loans -= principal;
      firm.loan -= principal;
      flows.loanInterest += interest;
      flows.principalRepaid += principal;
    }
    if (firm.liquidity < 0) {
      for (const hId of firm.employees) state.households[hId].employerId = null;
      firm.employees = [];
      const bank = state.banks[firm.bankId];
      bank.loans -= firm.loan;
      firm.loan = 0;
      firm.inventory = 0;
      flows.govSpending += -firm.liquidity;
      firm.liquidity = 0;
      firm.alive = false;
      firm.respawnCountdown = params.firmRespawnTicks;
      flows.bankruptcies += 1;
    }
  }
  for (const firm of state.firms) {
    if (firm.alive) continue;
    firm.respawnCountdown -= 1;
    if (firm.respawnCountdown <= 0) {
      const peers = state.firms.filter((f) => f.alive);
      firm.price = median(peers.map((f) => f.price)) || 1;
      firm.wageOffer = median(peers.map((f) => f.wageOffer)) || 1;
      firm.liquidity = params.firmRespawnLiquidity;
      firm.inventory = 0;
      firm.demandMA = 0;
      firm.vacancies = 0;
      firm.alive = true;
      flows.govSpending += params.firmRespawnLiquidity;
    }
  }

  // --- Step 9: bank stress -------------------------------------------------
  for (const bank of state.banks) {
    if (bank.failedTicksRemaining > 0) {
      bank.failedTicksRemaining -= 1;
      if (bank.failedTicksRemaining === 0) recapitalizeBank(state, bank);
      continue;
    }
    const ratio = bankCapitalRatio(state, bank);
    if (ratio <= 0 || bank.reserves < 0) {
      failBank(state, bank, flows);
    } else if (ratio < params.bankDistressCapitalRatio) {
      runOnBank(state, bank);
    }
  }

  // --- Step 10: metrics ---------------------------------------------------
  const realGdp = flows.realGdp;
  const gdp = flows.gdp;
  const cpi = realGdp > 1e-9 ? gdp / realGdp : state.cpiHistory[state.cpiHistory.length - 1] ?? mean(state.firms.filter((f) => f.alive).map((f) => f.price));

  state.cpiHistory.push(cpi);
  if (state.cpiHistory.length > params.inflationWindowTicks + 1) state.cpiHistory.shift();
  const cpiNTicksAgo = state.cpiHistory[0];
  const inflation = state.cpiHistory.length > params.inflationWindowTicks && cpiNTicksAgo > 1e-9 ? cpi / cpiNTicksAgo - 1 : 0;
  state.inflationEMA = params.inflationEmaDecay * state.inflationEMA + (1 - params.inflationEmaDecay) * inflation;

  state.realGdpHistory.push(realGdp);
  if (state.realGdpHistory.length > params.outputGapMaWindowTicks) state.realGdpHistory.shift();
  const realGdpMA = mean(state.realGdpHistory);
  const outputGap = realGdpMA > 1e-9 ? realGdp / realGdpMA - 1 : 0;
  state.outputGapEMA = params.outputGapEmaDecay * state.outputGapEMA + (1 - params.outputGapEmaDecay) * outputGap;

  const totalCredit = state.banks.reduce((s, b) => s + b.loans, 0);
  state.creditHistory.push(totalCredit);
  if (state.creditHistory.length > params.creditGrowthWindowTicks + 1) state.creditHistory.shift();

  state.govBalance += flows.govRevenue - flows.govSpending;

  // moneySupply = sum of household deposits + alive firm liquidity, which is exactly
  // what finalDeposits already sums (grouped by bank) — reuse it instead of a second
  // full households+firms pass.
  const finalDeposits = depositsByBank(state);
  const moneySupplyAfter = finalDeposits.reduce((a, b) => a + b, 0);

  const metrics: Metrics = {
    tick: state.tick,
    gdp,
    realGdp,
    cpi,
    inflation,
    inflationEMA: state.inflationEMA,
    unemployment: unemploymentRate(state),
    policyRate: state.policyRate,
    avgWage,
    totalCredit,
    bankCapitalRatios: state.banks.map((b, i) => capitalRatioFromDeposits(b, finalDeposits[i])),
    giniWealth: gini(state.households.map((h) => h.deposits)),
    bankruptciesThisTick: flows.bankruptcies,
    bankFailuresThisTick: flows.bankFailures,
    moneySupply: moneySupplyAfter,
    govBalance: state.govBalance,
    govSpendingFlow: flows.govSpending,
    govRevenueFlow: flows.govRevenue,
    haircutsFlow: flows.haircuts,
    loansIssuedFlow: flows.loansIssued,
    principalRepaidFlow: flows.principalRepaid,
    loanInterestFlow: flows.loanInterest,
    depositInterestFlow: flows.depositInterest,
  };

  state.history.push(metrics);
  state.tick += 1;
  return metrics;
}

function unemploymentRate(state: SimState): number {
  const unemployedCount = state.households.filter((h) => h.employerId === null).length;
  return unemployedCount / state.households.length;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function healthiestBank(state: SimState, excludeId: number): Bank | null {
  const candidates = state.banks.filter((b) => b.id !== excludeId && b.failedTicksRemaining === 0);
  if (candidates.length === 0) return null;
  return candidates.reduce((best, b) => (bankCapitalRatio(state, b) > bankCapitalRatio(state, best) ? b : best));
}

function runOnBank(state: SimState, bank: Bank): void {
  const target = healthiestBank(state, bank.id);
  if (!target) return;
  for (const h of state.households) {
    if (h.bankId !== bank.id) continue;
    if (state.rng.next() < state.params.bankRunProbability) {
      bank.reserves -= h.deposits;
      target.reserves += h.deposits;
      h.bankId = target.id;
    }
  }
  for (const f of state.firms) {
    if (!f.alive || f.bankId !== bank.id) continue;
    if (state.rng.next() < state.params.bankRunProbability) {
      bank.reserves -= f.liquidity;
      target.reserves += f.liquidity;
      f.bankId = target.id;
    }
  }
}

function failBank(state: SimState, bank: Bank, flows: TickFlows): void {
  const target = healthiestBank(state, bank.id);
  for (const h of state.households) {
    if (h.bankId !== bank.id) continue;
    const cut = h.deposits * state.params.depositHaircut;
    h.deposits -= cut;
    flows.haircuts += cut;
    if (target) h.bankId = target.id;
  }
  for (const f of state.firms) {
    if (!f.alive || f.bankId !== bank.id) continue;
    const cut = f.liquidity * state.params.depositHaircut;
    f.liquidity -= cut;
    flows.haircuts += cut;
    f.loan = 0;
    if (target) f.bankId = target.id;
  }
  bank.loans = 0;
  bank.reserves = 0;
  bank.failedTicksRemaining = state.params.bankRecapitalizationTicks;
  flows.bankFailures += 1;
}

function recapitalizeBank(state: SimState, bank: Bank): void {
  const deposits = bankDeposits(state, bank.id);
  const desiredCapital = state.params.bankRecapitalizationRatio * Math.max(deposits, 1);
  bank.reserves = desiredCapital - bank.loans + deposits;
  state.govBalance -= desiredCapital;
}
