import { useEffect, useRef } from 'react';

export interface HelpDialogProps {
  open: boolean;
  onClose: () => void;
}

export function HelpDialog(props: HelpDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (props.open && !dialog.open) dialog.showModal();
    if (!props.open && dialog.open) dialog.close();
  }, [props.open]);

  return (
    <dialog ref={ref} className="help-dialog" onClose={props.onClose} onCancel={props.onClose}>
      <div className="help-dialog-body">
        <button className="btn btn-small help-dialog-close" onClick={props.onClose}>
          Close
        </button>
        <h2>How this economy works</h2>
        <p>
          200 households, 20 firms and 3 banks trade every tick (one simulated month). Nobody scripts a recession —
          business cycles, bank runs, and inequality emerge from the rules below interacting.
        </p>

        <h3>The tick loop</h3>
        <p>
          Each tick: the central bank may adjust its policy rate → firms plan production and borrow if they need
          cash → the unemployed look for jobs → firms produce → wages and benefits get paid → households shop → firms
          adjust prices → firms service debt (bankrupt if they run out of cash) → distressed banks see deposit
          flight or fail outright → metrics are recorded.
        </p>

        <h3>Sidebar controls</h3>
        <dl>
          <dt>Speed</dt>
          <dd>How many simulated ticks run per real-time frame. "max" runs as fast as your browser allows.</dd>
          <dt>Seed</dt>
          <dd>Same seed + same settings always plays out identically — the randomness is deterministic.</dd>
          <dt>Households / Firms / Banks</dt>
          <dd>Population sizes. More households means less sampling noise in the unemployment rate.</dd>
          <dt>Capital requirement</dt>
          <dd>Minimum capital-to-loans ratio a bank must keep after issuing a loan, or it refuses the loan.</dd>
          <dt>Tax rate</dt>
          <dd>Flat tax on wages, funding unemployment benefits.</dd>
          <dt>Benefit ratio</dt>
          <dd>Unemployment benefit as a fraction of the current average wage.</dd>
          <dt>Banker</dt>
          <dd>
            Taylor rule (a standard textbook formula reacting to inflation and output), Manual (you set the rate), or
            Neural (a small neural network trained by evolution strategies to minimize inflation/unemployment
            deviation and bank failures).
          </dd>
        </dl>

        <h3>Charts</h3>
        <dl>
          <dt>Real GDP</dt>
          <dd>Total units sold this tick. Orange dots mark ticks with a bankruptcy; red lines mark bank failures.</dd>
          <dt>Inflation</dt>
          <dd>Annualized 12-tick change in the sales-weighted average price. Dashed line is the 2% target.</dd>
          <dt>Unemployment</dt>
          <dd>Share of households without an employer this tick.</dd>
          <dt>Policy rate</dt>
          <dd>The central bank's current interest rate, set by whichever banker is active.</dd>
          <dt>Total credit</dt>
          <dd>Sum of all outstanding firm loans across all banks.</dd>
          <dt>Gini (wealth)</dt>
          <dd>
            Inequality of household deposits (0 = perfectly equal). It typically spikes early as income histories
            diverge, then partly compresses as flat benefits and taxation redistribute it back down — it does not
            just climb forever.
          </dd>
        </dl>

        <h3>Agent strip</h3>
        <dl>
          <dt>Households</dt>
          <dd>One dot per household — green if employed this tick, grey if not.</dd>
          <dt>Firms</dt>
          <dd>Bar height is inventory; color is liquidity health (green healthy, amber low, red bankrupt).</dd>
          <dt>Banks</dt>
          <dd>Capital-to-loans ratio. Green is healthy, amber is under 8%, red is under the 4% distress line.</dd>
        </dl>
        <p>Hover any dot, bar, or gauge for its exact numbers.</p>
      </div>
    </dialog>
  );
}
