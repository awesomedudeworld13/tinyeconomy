import type { Params } from '../sim/params';
import type { SpeedMode, WorkerBankerKind } from '../worker/protocol';

export interface SidebarProps {
  seed: number;
  onSeedChange: (seed: number) => void;
  draft: Params;
  onDraftChange: (patch: Partial<Params>) => void;
  banker: WorkerBankerKind;
  onBankerChange: (banker: WorkerBankerKind) => void;
  neuralAvailable: boolean;
  manualRate: number;
  onManualRateChange: (rate: number) => void;
  speed: SpeedMode;
  onSpeedChange: (speed: SpeedMode) => void;
  running: boolean;
  onRun: () => void;
  onPause: () => void;
  onReset: () => void;
  onOpenHelp: () => void;
}

const SPEEDS: SpeedMode[] = [1, 10, 100, 'max'];

export function Sidebar(props: SidebarProps) {
  const { draft, onDraftChange } = props;

  return (
    <aside className="sidebar">
      <h1 className="sidebar-title">
        tinyeconomy
        <button className="btn btn-small" onClick={props.onOpenHelp} aria-label="How this works">
          ?
        </button>
      </h1>

      <div className="sidebar-section">
        <div className="sidebar-actions">
          {!props.running ? (
            <button className="btn btn-primary" onClick={props.onRun}>
              Run
            </button>
          ) : (
            <button className="btn" onClick={props.onPause}>
              Pause
            </button>
          )}
          <button className="btn" onClick={props.onReset}>
            Reset
          </button>
        </div>

        <div className="field" role="group" aria-label="Speed">
          <span>Speed</span>
          <div className="speed-group">
            {SPEEDS.map((s) => (
              <button
                key={String(s)}
                className={`btn btn-small ${props.speed === s ? 'btn-active' : ''}`}
                onClick={() => props.onSpeedChange(s)}
              >
                {s === 'max' ? 'max' : `${s}x`}
              </button>
            ))}
          </div>
        </div>

        <label className="field">
          <span>Seed</span>
          <input type="number" value={props.seed} onChange={(e) => props.onSeedChange(Number(e.target.value))} />
        </label>
      </div>

      <div className="sidebar-section">
        <p className="sidebar-section-title">Population</p>

        <label className="field">
          <span>
            Households <span className="mono">{draft.numHouseholds}</span>
          </span>
          <input
            type="range"
            min={20}
            max={500}
            step={10}
            value={draft.numHouseholds}
            onChange={(e) => onDraftChange({ numHouseholds: Number(e.target.value) })}
          />
        </label>

        <label className="field">
          <span>
            Firms <span className="mono">{draft.numFirms}</span>
          </span>
          <input
            type="range"
            min={5}
            max={60}
            step={1}
            value={draft.numFirms}
            onChange={(e) => onDraftChange({ numFirms: Number(e.target.value) })}
          />
        </label>

        <label className="field">
          <span>
            Banks <span className="mono">{draft.numBanks}</span>
          </span>
          <input
            type="range"
            min={1}
            max={6}
            step={1}
            value={draft.numBanks}
            onChange={(e) => onDraftChange({ numBanks: Number(e.target.value) })}
          />
        </label>
      </div>

      <div className="sidebar-section">
        <p className="sidebar-section-title">Fiscal &amp; bank policy</p>

        <label className="field">
          <span>
            Capital requirement <span className="mono">{(draft.capitalReq * 100).toFixed(0)}%</span>
          </span>
          <input
            type="range"
            min={0}
            max={0.3}
            step={0.01}
            value={draft.capitalReq}
            onChange={(e) => onDraftChange({ capitalReq: Number(e.target.value) })}
          />
        </label>

        <label className="field">
          <span>
            Tax rate <span className="mono">{(draft.taxRate * 100).toFixed(0)}%</span>
          </span>
          <input
            type="range"
            min={0}
            max={0.4}
            step={0.01}
            value={draft.taxRate}
            onChange={(e) => onDraftChange({ taxRate: Number(e.target.value) })}
          />
        </label>

        <label className="field">
          <span>
            Benefit ratio <span className="mono">{(draft.benefitRatio * 100).toFixed(0)}%</span>
          </span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={draft.benefitRatio}
            onChange={(e) => onDraftChange({ benefitRatio: Number(e.target.value) })}
          />
        </label>
      </div>

      <div className="sidebar-section">
        <p className="sidebar-section-title">Central bank</p>

        <label className="field">
          <span>Banker</span>
          <select value={props.banker} onChange={(e) => props.onBankerChange(e.target.value as WorkerBankerKind)}>
            <option value="taylor">Taylor rule</option>
            <option value="manual">Manual</option>
            <option value="neural" disabled={!props.neuralAvailable}>
              Neural {props.neuralAvailable ? '' : '(training…)'}
            </option>
          </select>
        </label>

        {props.banker === 'manual' && (
          <label className="field">
            <span>
              Manual rate <span className="mono">{(props.manualRate * 100).toFixed(2)}%</span>
            </span>
            <input
              type="range"
              min={0}
              max={0.25}
              step={0.0025}
              value={props.manualRate}
              onChange={(e) => props.onManualRateChange(Number(e.target.value))}
            />
          </label>
        )}
      </div>
    </aside>
  );
}
