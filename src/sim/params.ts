export interface Params {
  numHouseholds: number;
  numFirms: number;
  numBanks: number;
  ticksPerPolicyDecision: number;

  taxRate: number;
  benefitRatio: number;

  initialProductivity: number;
  initialWageMin: number;
  initialWageMax: number;
  initialPriceMarkup: number; // price = (wageOffer / productivity) * markup * jitter
  initialPriceJitterMin: number;
  initialPriceJitterMax: number;
  initialHouseholdDeposits: number;
  initialFirmLiquidity: number;
  initialFirmInventory: number;
  initialUnemploymentRate: number;
  initialBankCapitalRatio: number;

  loanRateSpread: number;
  depositRateSpread: number;

  capitalReq: number; // [TUNE] min post-loan bank capital/loans ratio to grant a firm loan
  firmLeverageCap: number;
  productionTargetMultiplier: number;

  vacancyWageRaiseMax: number;
  wageCutMax: number;
  reservationWageDecay: number;
  jobSearchAttempts: number;

  consumptionWageShare: number; // [TUNE]
  consumptionWealthShare: number; // [TUNE]
  consumptionRealRateSensitivity: number; // [TUNE]
  realRateSignalClamp: number;
  numFirmsToSample: number;

  soldOutThreshold: number;
  priceRaiseMax: number;
  overstockMultiple: number;
  priceCutMax: number;
  demandMaDecay: number;

  loanPrincipalRepayRate: number;

  bankDistressCapitalRatio: number;
  bankRunProbability: number;
  depositHaircut: number;
  bankRecapitalizationTicks: number;
  bankRecapitalizationRatio: number;

  firmRespawnTicks: number;
  firmRespawnLiquidity: number;

  inflationEmaDecay: number;
  outputGapEmaDecay: number;
  inflationWindowTicks: number;
  outputGapMaWindowTicks: number;
  creditGrowthWindowTicks: number;

  taylorNeutralRate: number;
  taylorInflationCoeff: number;
  taylorOutputGapCoeff: number;
  taylorInflationTarget: number;
  taylorRateMin: number;
  taylorRateMax: number;
  taylorMaxMoveTick: number;
}

export const defaultParams: Params = {
  numHouseholds: 200,
  numFirms: 20,
  numBanks: 3,
  ticksPerPolicyDecision: 3,

  taxRate: 0.05,
  benefitRatio: 0.5,

  initialProductivity: 3.0,
  initialWageMin: 0.9,
  initialWageMax: 1.1,
  initialPriceMarkup: 1.15,
  initialPriceJitterMin: 0.95,
  initialPriceJitterMax: 1.05,
  initialHouseholdDeposits: 2.0,
  initialFirmLiquidity: 10,
  initialFirmInventory: 5,
  initialUnemploymentRate: 0.1,
  initialBankCapitalRatio: 0.1,

  loanRateSpread: 0.02,
  depositRateSpread: 0.01,

  capitalReq: 0.08,
  firmLeverageCap: 2,
  productionTargetMultiplier: 1.1,

  vacancyWageRaiseMax: 0.05,
  wageCutMax: 0.02,
  reservationWageDecay: 0.99,
  jobSearchAttempts: 5,

  consumptionWageShare: 0.9,
  consumptionWealthShare: 0.05,
  consumptionRealRateSensitivity: 5,
  realRateSignalClamp: 0.05,
  numFirmsToSample: 3,

  soldOutThreshold: 0.95,
  priceRaiseMax: 0.04,
  overstockMultiple: 2,
  priceCutMax: 0.03,
  demandMaDecay: 0.7,

  loanPrincipalRepayRate: 0.05,

  bankDistressCapitalRatio: 0.04,
  bankRunProbability: 0.3,
  depositHaircut: 0.2,
  bankRecapitalizationTicks: 12,
  bankRecapitalizationRatio: 0.08,

  firmRespawnTicks: 6,
  firmRespawnLiquidity: 10,

  inflationEmaDecay: 0.9,
  outputGapEmaDecay: 0.9,
  inflationWindowTicks: 12,
  outputGapMaWindowTicks: 60,
  creditGrowthWindowTicks: 12,

  taylorNeutralRate: 0.02,
  taylorInflationCoeff: 1.5,
  taylorOutputGapCoeff: 0.5,
  taylorInflationTarget: 0.02,
  taylorRateMin: 0,
  taylorRateMax: 0.25,
  taylorMaxMoveTick: 0.005,
};
