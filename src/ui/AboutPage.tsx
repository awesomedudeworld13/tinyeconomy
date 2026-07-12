export function AboutPage() {
  return (
    <div className="about-page">
      <h2>How this economy works</h2>
      <p>
        200 households, 20 firms and 3 banks trade every tick (one simulated month). Nobody scripts a recession —
        business cycles, bank runs, and inequality emerge from the rules below interacting. The "$" on GDP and wages
        is a currency-unit label for readability — the model's currency is an abstract unit, not literally pegged to
        real-world dollar amounts.
      </p>

      <h3>The tick loop</h3>
      <p>
        Each tick: the central bank may adjust its policy rate → firms plan production and borrow if they need cash →
        the unemployed look for jobs → firms produce → wages and benefits get paid → households shop → firms adjust
        prices → firms service debt (bankrupt if they run out of cash) → distressed banks see deposit flight or fail
        outright → metrics are recorded.
      </p>

      <h3>Sidebar controls</h3>
      <dl>
        <dt>Speed</dt>
        <dd>How many simulated ticks run per real-time frame. "max" runs as fast as your browser allows.</dd>
        <dt>Duration</dt>
        <dd>The run auto-pauses once it reaches this many simulated years, so it never just runs forever unattended.</dd>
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
          Neural (a small neural network trained by evolution strategies to minimize inflation/unemployment deviation
          and bank failures).
        </dd>
      </dl>

      <h3>Overview &amp; Analytics charts</h3>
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
          diverge, then partly compresses as flat benefits and taxation redistribute it back down — it does not just
          climb forever.
        </dd>
      </dl>
      <p>
        The Analytics page also has "Snapshot run" (freeze the current run as a dashed overlay, up to 3 at once) and
        "Banker duel" (replay the same seed once under the Taylor rule and once under the neural banker, side by
        side).
      </p>

      <h3>Scenarios</h3>
      <p>
        The four preset buttons inject a real shock into the running economy: a confidence shock (recession), a
        productivity shock (oil shock), a capital shock to whichever bank currently holds the most loans (banking
        crisis), or a one-time wage jump (wage spiral). Each injection is marked on every chart and logged in the
        crisis log, which also auto-detects recessions (6+ ticks of falling real GDP) and inflation spirals (above
        10% for 12+ ticks) on its own, without any shock needed.
      </p>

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
  );
}
