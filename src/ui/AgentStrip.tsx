import { useEffect, useRef, useState } from 'react';
import type { AgentSnapshot } from '../worker/protocol';

export interface AgentStripProps {
  snapshot: AgentSnapshot | null;
}

type Hover =
  | { kind: 'household'; index: number; x: number; y: number }
  | { kind: 'firm'; index: number; x: number; y: number }
  | { kind: 'bank'; index: number; x: number; y: number }
  | null;

const HOUSEHOLDS_HEIGHT = 110;
const FIRMS_HEIGHT = 110;
const BANKS_HEIGHT = 110;

function gridDims(n: number): { cols: number; rows: number } {
  const cols = Math.max(1, Math.ceil(Math.sqrt(n * 2)));
  const rows = Math.max(1, Math.ceil(n / cols));
  return { cols, rows };
}

function drawHouseholds(canvas: HTMLCanvasElement, snapshot: AgentSnapshot) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  const n = snapshot.households.length;
  const { cols, rows } = gridDims(n);
  const cellW = width / cols;
  const cellH = height / rows;
  const r = Math.min(cellW, cellH) * 0.32;
  snapshot.households.forEach((h, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cx = col * cellW + cellW / 2;
    const cy = row * cellH + cellH / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = h.employed ? '#22c55e' : '#334155';
    ctx.fill();
  });
}

function drawFirms(canvas: HTMLCanvasElement, snapshot: AgentSnapshot) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  const n = snapshot.firms.length;
  const maxInventory = Math.max(10, ...snapshot.firms.map((f) => f.inventory));
  const barW = width / n;
  snapshot.firms.forEach((f, i) => {
    const h = Math.max(1, (f.inventory / maxInventory) * (height - 8));
    const x = i * barW + barW * 0.15;
    const w = barW * 0.7;
    const color = !f.alive ? '#334155' : f.liquidity <= 0 ? '#ef4444' : f.liquidity < 5 ? '#f59e0b' : '#22c55e';
    ctx.fillStyle = color;
    ctx.fillRect(x, height - h, w, h);
  });
}

function drawBanks(canvas: HTMLCanvasElement, snapshot: AgentSnapshot) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  const n = snapshot.banks.length;
  const scale = 0.2; // gauge maxes out visually at 20% capital ratio
  const slotW = width / n;
  snapshot.banks.forEach((b, i) => {
    const ratio = Math.max(0, Math.min(scale, b.capitalRatio)) / scale;
    const barH = ratio * (height - 24);
    const x = i * slotW + slotW * 0.25;
    const w = slotW * 0.5;
    const color = b.failed ? '#334155' : b.capitalRatio < 0.04 ? '#ef4444' : b.capitalRatio < 0.08 ? '#f59e0b' : '#22c55e';
    ctx.strokeStyle = '#334155';
    ctx.strokeRect(x, 4, w, height - 24);
    ctx.fillStyle = color;
    ctx.fillRect(x, height - 20 - barH, w, barH);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${(b.capitalRatio * 100).toFixed(1)}%`, x + w / 2, height - 6);
  });
}

export function AgentStrip(props: AgentStripProps) {
  const householdsRef = useRef<HTMLCanvasElement>(null);
  const firmsRef = useRef<HTMLCanvasElement>(null);
  const banksRef = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<Hover>(null);

  useEffect(() => {
    if (!props.snapshot) return;
    if (householdsRef.current) drawHouseholds(householdsRef.current, props.snapshot);
    if (firmsRef.current) drawFirms(firmsRef.current, props.snapshot);
    if (banksRef.current) drawBanks(banksRef.current, props.snapshot);
  }, [props.snapshot]);

  if (!props.snapshot) {
    return <div className="agent-strip agent-strip-empty">no agents yet — click Run</div>;
  }
  const snapshot = props.snapshot;

  function handleHouseholdsMove(e: React.MouseEvent<HTMLCanvasElement>) {
    const canvas = householdsRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const { cols, rows } = gridDims(snapshot.households.length);
    const col = Math.floor((x / rect.width) * cols);
    const row = Math.floor((y / rect.height) * rows);
    const index = row * cols + col;
    if (index >= 0 && index < snapshot.households.length) {
      setHover({ kind: 'household', index, x: e.clientX, y: e.clientY });
    } else {
      setHover(null);
    }
  }

  function handleFirmsMove(e: React.MouseEvent<HTMLCanvasElement>) {
    const canvas = firmsRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const index = Math.floor((x / rect.width) * snapshot.firms.length);
    if (index >= 0 && index < snapshot.firms.length) {
      setHover({ kind: 'firm', index, x: e.clientX, y: e.clientY });
    } else {
      setHover(null);
    }
  }

  function handleBanksMove(e: React.MouseEvent<HTMLCanvasElement>) {
    const canvas = banksRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const index = Math.floor((x / rect.width) * snapshot.banks.length);
    if (index >= 0 && index < snapshot.banks.length) {
      setHover({ kind: 'bank', index, x: e.clientX, y: e.clientY });
    } else {
      setHover(null);
    }
  }

  return (
    <div className="agent-strip">
      <div className="agent-panel">
        <h4>Households ({snapshot.households.length})</h4>
        <canvas
          ref={householdsRef}
          width={400}
          height={HOUSEHOLDS_HEIGHT}
          onMouseMove={handleHouseholdsMove}
          onMouseLeave={() => setHover(null)}
        />
      </div>
      <div className="agent-panel">
        <h4>Firms ({snapshot.firms.length})</h4>
        <canvas
          ref={firmsRef}
          width={400}
          height={FIRMS_HEIGHT}
          onMouseMove={handleFirmsMove}
          onMouseLeave={() => setHover(null)}
        />
      </div>
      <div className="agent-panel">
        <h4>Banks ({snapshot.banks.length})</h4>
        <canvas
          ref={banksRef}
          width={200}
          height={BANKS_HEIGHT}
          onMouseMove={handleBanksMove}
          onMouseLeave={() => setHover(null)}
        />
      </div>

      {hover && (
        <div className="agent-tooltip" style={{ left: hover.x + 12, top: hover.y + 12 }}>
          {hover.kind === 'household' &&
            (() => {
              const h = snapshot.households[hover.index];
              return (
                <>
                  <div>household {hover.index}</div>
                  <div>{h.employed ? 'employed' : 'unemployed'}</div>
                  <div>wage: {h.wage.toFixed(3)}</div>
                  <div>deposits: {h.deposits.toFixed(2)}</div>
                </>
              );
            })()}
          {hover.kind === 'firm' &&
            (() => {
              const f = snapshot.firms[hover.index];
              return (
                <>
                  <div>firm {hover.index}</div>
                  <div>{f.alive ? 'operating' : 'bankrupt'}</div>
                  <div>inventory: {f.inventory.toFixed(1)}</div>
                  <div>liquidity: {f.liquidity.toFixed(2)}</div>
                  <div>price: {f.price.toFixed(3)}</div>
                  <div>wage offer: {f.wageOffer.toFixed(3)}</div>
                  <div>employees: {f.employees}</div>
                </>
              );
            })()}
          {hover.kind === 'bank' &&
            (() => {
              const b = snapshot.banks[hover.index];
              return (
                <>
                  <div>bank {hover.index}</div>
                  <div>{b.failed ? 'failed/recapitalizing' : 'operating'}</div>
                  <div>capital ratio: {(b.capitalRatio * 100).toFixed(2)}%</div>
                  <div>reserves: {b.reserves.toFixed(2)}</div>
                  <div>loans: {b.loans.toFixed(2)}</div>
                </>
              );
            })()}
        </div>
      )}
    </div>
  );
}
