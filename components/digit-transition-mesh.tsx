'use client';

import { useMemo, useState } from 'react';
import { Localize } from '@deriv-com/translations';
import { cn } from '@/lib/utils';
import { formatPercent } from '@/lib/locale-format';
import { useAppTranslations } from '@/components/custom/i18n-provider';
import { getLastDigit } from '../lib/digit-stats';

export const MESH_WINDOWS = [50, 100, 150] as const;
export type MeshWindow = (typeof MESH_WINDOWS)[number];

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

export interface TransitionMesh {
  /** counts[from][to] — how often digit `from` was immediately followed by `to`. */
  counts: number[][];
  /** Total transitions leaving each `from` digit. */
  rowTotals: number[];
  /** Number of ticks actually analysed (≤ window). */
  ticks: number;
  /** Transitions where the next digit equalled the previous one. */
  repeats: number;
}

/** Build the 10×10 last-digit transition matrix over the most recent `window` ticks. */
export function computeTransitionMesh(prices: number[], pipSize: number, window: number): TransitionMesh {
  const counts = DIGITS.map(() => new Array(10).fill(0) as number[]);
  const rowTotals = new Array(10).fill(0) as number[];
  const recent = prices.slice(-window);
  let repeats = 0;
  for (let i = 1; i < recent.length; i++) {
    const from = getLastDigit(recent[i - 1], pipSize);
    const to = getLastDigit(recent[i], pipSize);
    counts[from][to]++;
    rowTotals[from]++;
    if (from === to) repeats++;
  }
  return { counts, rowTotals, ticks: recent.length, repeats };
}

interface DigitTransitionMeshProps {
  prices: number[];
  pipSize: number;
  /** The digit of the latest tick — its row is the one that predicts the next tick. */
  lastDigit: number | null;
  /** The digit currently chosen for the Matches/Differs (or Over/Under) prediction. */
  selectedDigit: number;
  onDigitSelect: (digit: number) => void;
  className?: string;
}

export function DigitTransitionMesh({
  prices,
  pipSize,
  lastDigit,
  selectedDigit,
  onDigitSelect,
  className,
}: DigitTransitionMeshProps) {
  const { locale } = useAppTranslations();
  const [tickWindow, setTickWindow] = useState<MeshWindow>(100);

  const mesh = useMemo(() => computeTransitionMesh(prices, pipSize, tickWindow), [prices, pipSize, tickWindow]);

  // Row-conditional probabilities: P(next = to | previous = from).
  const rowPct = mesh.counts.map((row, from) =>
    row.map((count) => (mesh.rowTotals[from] > 0 ? (count / mesh.rowTotals[from]) * 100 : 0))
  );
  const maxPct = Math.max(1, ...rowPct.flat());
  const transitions = Math.max(0, mesh.ticks - 1);

  const activeRow = lastDigit ?? null;
  const matchCount = activeRow !== null ? mesh.counts[activeRow][selectedDigit] : 0;
  const matchTotal = activeRow !== null ? mesh.rowTotals[activeRow] : 0;
  const matchPct = matchTotal > 0 ? (matchCount / matchTotal) * 100 : null;
  const repeatPct = transitions > 0 ? (mesh.repeats / transitions) * 100 : null;

  return (
    <section className={cn('flex flex-col gap-3', className)} aria-labelledby="transition-mesh-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 id="transition-mesh-title" className="text-sm font-semibold text-foreground">
            <Localize i18n_default_text="Digit transition mesh" />
          </h2>
          <p className="text-xs text-muted-foreground">
            <Localize i18n_default_text="Row = previous digit, column = next digit" />
          </p>
        </div>
        <div role="radiogroup" aria-label="Tick window" className="inline-flex rounded-lg border bg-muted/50 p-0.5">
          {MESH_WINDOWS.map((w) => (
            <button
              key={w}
              type="button"
              role="radio"
              aria-checked={tickWindow === w}
              onClick={() => setTickWindow(w)}
              className={cn(
                'rounded-md px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors',
                tickWindow === w
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {w}
            </button>
          ))}
        </div>
      </div>

      {/* Headline: the cell that matters for a Matches contract right now. */}
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-lg bg-muted/50 px-3 py-2">
          <div className="text-muted-foreground">
            {activeRow !== null ? (
              <Localize
                i18n_default_text="After {{from}}, next is {{to}}"
                values={{ from: activeRow, to: selectedDigit }}
              />
            ) : (
              <Localize i18n_default_text="Waiting for ticks…" />
            )}
          </div>
          <div className="text-base font-semibold tabular-nums text-foreground">
            {matchPct !== null ? formatPercent(matchPct, 1, locale) : '—'}
            <span className="ml-1 text-xs font-normal text-muted-foreground">
              ({matchCount}/{matchTotal})
            </span>
          </div>
        </div>
        <div className="rounded-lg bg-muted/50 px-3 py-2">
          <div className="text-muted-foreground">
            <Localize i18n_default_text="Same digit repeats" />
          </div>
          <div className="text-base font-semibold tabular-nums text-foreground">
            {repeatPct !== null ? formatPercent(repeatPct, 1, locale) : '—'}
            <span className="ml-1 text-xs font-normal text-muted-foreground">
              ({mesh.repeats}/{transitions})
            </span>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-separate [border-spacing:2px] text-center tabular-nums">
          <caption className="sr-only">
            Probability of each next last digit given the previous last digit, over the last {mesh.ticks} ticks
          </caption>
          <thead>
            <tr>
              <th scope="col" className="w-6 text-[10px] font-normal text-muted-foreground" aria-label="Previous digit">
                ↓→
              </th>
              {DIGITS.map((to) => (
                <th
                  key={to}
                  scope="col"
                  className={cn(
                    'p-0 text-[11px] sm:text-xs font-semibold',
                    to === selectedDigit ? 'text-primary' : 'text-muted-foreground'
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onDigitSelect(to)}
                    className={cn(
                      'w-full rounded py-0.5 hover:bg-muted',
                      to === selectedDigit && 'underline underline-offset-2'
                    )}
                    aria-label={`Select digit ${to}`}
                  >
                    {to}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {DIGITS.map((from) => {
              const isActiveRow = from === activeRow;
              return (
                <tr key={from}>
                  <th
                    scope="row"
                    className={cn(
                      'text-[11px] sm:text-xs font-semibold',
                      isActiveRow ? 'text-primary' : 'text-muted-foreground'
                    )}
                  >
                    {from}
                  </th>
                  {DIGITS.map((to) => {
                    const count = mesh.counts[from][to];
                    const pct = rowPct[from][to];
                    const hasRow = mesh.rowTotals[from] > 0;
                    // Sequential, single hue: primary at an opacity proportional to the value.
                    const alpha = hasRow ? Math.min(0.9, 0.08 + (pct / maxPct) * 0.82) : 0;
                    const isFocus = isActiveRow && to === selectedDigit;
                    return (
                      <td
                        key={to}
                        title={`${from} → ${to}: ${count}/${mesh.rowTotals[from]} (${pct.toFixed(1)}%)`}
                        onClick={() => onDigitSelect(to)}
                        className={cn(
                          'h-7 sm:h-8 min-w-[26px] cursor-pointer rounded-[4px] p-0 text-[10px] sm:text-[11px] leading-none transition-colors',
                          !hasRow && 'bg-muted/40 text-muted-foreground/60',
                          hasRow && (alpha > 0.5 ? 'text-primary-foreground' : 'text-foreground'),
                          isActiveRow && 'outline outline-1 outline-primary/40',
                          isFocus && 'outline-2 outline-foreground'
                        )}
                        style={hasRow ? { backgroundColor: `rgb(var(--primary) / ${alpha.toFixed(3)})` } : undefined}
                      >
                        {hasRow ? Math.round(pct) : '·'}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <div className="flex items-center gap-2">
          <span>0%</span>
          <span
            aria-hidden="true"
            className="h-2 w-24 rounded-full"
            style={{
              background: 'linear-gradient(to right, rgb(var(--primary) / 0.08), rgb(var(--primary) / 0.9))',
            }}
          />
          <span>{formatPercent(maxPct, 0, locale)}</span>
        </div>
        <span>
          {mesh.ticks < tickWindow ? (
            <Localize
              i18n_default_text="{{ticks}} of {{window}} ticks loaded"
              values={{ ticks: mesh.ticks, window: tickWindow }}
            />
          ) : (
            <Localize i18n_default_text="Last {{window}} ticks" values={{ window: tickWindow }} />
          )}
        </span>
      </div>
    </section>
  );
}
