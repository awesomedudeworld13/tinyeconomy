import { createSim, tick } from '../src/sim/sim';
import { createTaylorBanker } from '../src/sim/bankers';
import { defaultParams } from '../src/sim/params';

const state = createSim(defaultParams, 1, createTaylorBanker(defaultParams));
for (let i=0;i<600;i++){
  const m = tick(state);
  if (i>=95 && i<=135) {
    const aliveFirms = state.firms.filter(f=>f.alive);
    const avgDemandMA = aliveFirms.length? aliveFirms.reduce((s,f)=>s+f.demandMA,0)/aliveFirms.length : -1;
    const avgPrice = aliveFirms.length? aliveFirms.reduce((s,f)=>s+f.price,0)/aliveFirms.length : -1;
    const avgInv = aliveFirms.length? aliveFirms.reduce((s,f)=>s+f.inventory,0)/aliveFirms.length : -1;
    const totalVacancies = aliveFirms.reduce((s,f)=>s+f.vacancies,0);
    const totalEmp = aliveFirms.reduce((s,f)=>s+f.employees.length,0);
    const totalHHDeposits = state.households.reduce((s,h)=>s+h.deposits,0);
    console.log(`t${i} unemp=${(m.unemployment*100).toFixed(1)}% aliveFirms=${aliveFirms.length} totalEmp=${totalEmp} vac=${totalVacancies} demandMA=${avgDemandMA.toFixed(2)} price=${avgPrice.toFixed(3)} inv=${avgInv.toFixed(2)} hhDeposits=${totalHHDeposits.toFixed(1)} realGdp=${m.realGdp.toFixed(1)}`);
  }
}
