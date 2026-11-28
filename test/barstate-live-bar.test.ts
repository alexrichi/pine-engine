import { describe, expect, it } from 'vitest';
import { runPineScript, type PineBar } from '../src';

const HOUR = 3_600_000;
const PAST = 1_700_000_000_000;

function series(count: number, start = PAST): PineBar[] {
  return Array.from({ length: count }, (_, index) => {
    const value = 100 + index;
    return {
      time: start + index * HOUR,
      open: value,
      high: value + 1,
      low: value - 1,
      close: value,
      volume: 10,
    };
  });
}

/** The trailing bar opens "now", so it closes an hour from now. */
function liveSeries(count: number): PineBar[] {
  return series(count, Math.floor(Date.now() / HOUR) * HOUR);
}

const SCRIPT = `//@version=6
indicator("t", overlay = false)
plot(barstate.isconfirmed ? 1 : 0, "confirmed")
plot(barstate.isrealtime ? 1 : 0, "realtime")
plot(barstate.islastconfirmedhistory ? 1 : 0, "lastConfirmedHistory")`;

function last(result: ReturnType<typeof runPineScript>, plot: number): number {
  const values = result.plots[plot]?.values ?? [];
  return values[values.length - 1] ?? Number.NaN;
}

function at(result: ReturnType<typeof runPineScript>, plot: number, index: number): number {
  return result.plots[plot]?.values[index] ?? Number.NaN;
}

describe('barstate on a live forming bar', () => {
  it('reports the trailing bar as unconfirmed while it is still forming', () => {
    const live = runPineScript({ source: SCRIPT, bars: liveSeries(5), timeframe: '60', live: true });
    expect(last(live, 0)).toBe(0);
    expect(last(live, 1)).toBe(1);
  });

  it('keeps history bars confirmed in the same live run', () => {
    const live = runPineScript({ source: SCRIPT, bars: liveSeries(5), timeframe: '60', live: true });
    for (let index = 0; index < 4; index++) {
      expect(at(live, 0, index)).toBe(1);
      expect(at(live, 1, index)).toBe(0);
    }
  });

  it('marks the last closed bar as islastconfirmedhistory', () => {
    const live = runPineScript({ source: SCRIPT, bars: liveSeries(5), timeframe: '60', live: true });
    expect(at(live, 2, 4)).toBe(0);
    expect(at(live, 2, 3)).toBe(1);
    expect(at(live, 2, 2)).toBe(0);
  });

  it('applies the same rule to a static pass over a live chart', () => {
    const pass = runPineScript({ source: SCRIPT, bars: liveSeries(5), timeframe: '60', liveChart: true });
    expect(last(pass, 0)).toBe(0);
    expect(last(pass, 1)).toBe(0);
  });

  it('treats a closed history run as confirmed', () => {
    const history = runPineScript({ source: SCRIPT, bars: series(5), timeframe: '60' });
    expect(last(history, 0)).toBe(1);
    expect(last(history, 1)).toBe(0);
    expect(last(history, 2)).toBe(1);
  });

  it('keeps the wait-for-bar-close pattern honest through an input override', () => {
    const gated = `//@version=6
indicator("g", overlay = false)
wait = input.bool(true, "Wait for Bar Close")
plot((wait ? barstate.isconfirmed : true) ? 1 : 0, "process")`;
    const live = liveSeries(5);
    expect(last(runPineScript({ source: gated, bars: live, timeframe: '60', live: true }), 0)).toBe(0);
    const off = runPineScript({
      source: gated,
      bars: live,
      timeframe: '60',
      live: true,
      inputs: { 'Wait for Bar Close': false },
    });
    expect(last(off, 0)).toBe(1);
  });
});
