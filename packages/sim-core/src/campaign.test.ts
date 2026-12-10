import { describe, expect, it } from 'vitest';
import {
  board,
  botPlan,
  covered,
  developmentError,
  distance,
  hold,
  income,
  moveCost,
  moveError,
  nations,
  newCampaign,
  resolveYear,
  YEARS,
} from './campaign.js';

describe('Earth campaign', () => {
  it('has a shared land board, eight national starts and reachable deposits', () => {
    expect(board().cells.size).toBeGreaterThan(3500);
    const game = newCampaign(nations.map((n) => n.id));
    for (const f of game.factions) {
      const c = f.cities[0]!;
      expect(board().cells.get(c.at)?.iso).toBe(nations.find((n) => n.id === f.nation)!.iso);
      expect(c.fields).toHaveLength(1);
      expect(board().cells.get(c.fields[0]!)?.resource).toBe('fuel');
    }
  });
  it('trades immediate efficiency for a later network and grows towns automatically', () => {
    const initial = newCampaign(['russia']);
    const at = initial.factions[0]!.army;
    let state = resolveYear(initial, {
      russia: { development: { kind: 'stateOil', at }, move: null },
    });
    let delegate = resolveYear(initial, {
      russia: { development: { kind: 'concession', at }, move: null },
    });
    expect(income(state.factions[0]!, state).fuel).toBe(3);
    expect(income(delegate.factions[0]!, delegate).fuel).toBe(1);
    for (let i = 0; i < 5; i++) {
      state = resolveYear(state, {});
      delegate = resolveYear(delegate, {});
    }
    expect(income(delegate.factions[0]!, delegate).fuel).toBeGreaterThan(
      income(state.factions[0]!, state).fuel,
    );
    expect(delegate.factions[0]!.cities[0]!.pop).toBeGreaterThan(2);
    expect(initial.year).toBe(1);
  });
  it('lands across the Atlantic in a single year and respects hostile air cover', () => {
    const g = newCampaign(['russia', 'usa']);
    const [ru, us] = g.factions;
    const dest = [...board().cells.values()].find(
      (c) => c.iso === 840 && distance(c.key, us!.army) === 2,
    )!.key;
    const m = { kind: 'fly' as const, at: dest };
    expect(moveError(g, ru!, { ...m, kind: 'march' })).toBeTruthy();
    expect(moveError(g, ru!, m)).toBeNull();
    const next = resolveYear(g, { russia: { development: null, move: m } });
    expect(next.factions[0]!.army).toBe(dest);
    expect(next.factions[0]!.stock.fuel).toBe(ru!.stock.fuel - moveCost(ru!, m) + 1);
    us!.sites.push({ kind: 'aa', at: us!.army });
    expect(covered(g, 'russia', dest)).toBe(true);
    expect(moveError(g, ru!, m)).toContain('ПВО');
    expect(moveError(g, ru!, { kind: 'fly', at: '-300,99' })).toBeTruthy();
  });
  it('returns both competing moves without spending fuel and rejects colliding foundations', () => {
    const g = newCampaign(['russia', 'usa']);
    const [a, b] = g.factions;
    const dest = [...board().cells.values()].find((t) => t.iso === 36)!.key;
    const fly = { development: null, move: { kind: 'fly' as const, at: dest } };
    const next = resolveYear(g, { russia: fly, usa: fly });
    expect(next.factions.map((f) => f.army)).toEqual(g.factions.map((f) => f.army));
    expect(next.factions.map((f) => f.stock.fuel)).toEqual([6, 6]);
    a!.army = dest;
    b!.army = [...board().cells.values()].find((t) => distance(t.key, dest) === 1)!.key;
    const build = (at: string) => ({ move: null, development: { kind: 'found' as const, at } });
    const tied = resolveYear(g, { russia: build(a!.army), usa: build(b!.army) });
    expect(tied.factions.map((f) => f.cities.length)).toEqual([1, 1]);
  });
  it('founds a city on the chosen hex and can complete every year with bots', () => {
    let g = newCampaign(['japan', 'egypt', 'germany']);
    const f = g.factions[0]!;
    const dest = [...board().cells.values()].find(
      (t) => !developmentError(g, f, { kind: 'found', at: t.key }),
    )!.key;
    g = resolveYear(g, { japan: { development: { kind: 'found', at: dest }, move: null } });
    expect(g.factions[0]!.cities[1]!.at).toBe(dest);
    while (!g.finished)
      g = resolveYear(g, Object.fromEntries(g.factions.map((n) => [n.nation, botPlan(g, n)])));
    expect(g.year).toBe(YEARS);
    expect(resolveYear(g, { japan: hold() })).toBe(g);
    expect(g.factions.every((n) => Object.values(n.stock).every((v) => v >= 0))).toBe(true);
  });

  it('lets a city specialise in either Russian project, with a lasting opportunity cost', () => {
    const initial = newCampaign(['russia']),
      capital = initial.factions[0]!.army;
    const charter = (kind: 'charter' | 'charterAlt') => ({
      development: { kind, at: capital },
      move: null,
    });
    const survey = resolveYear(initial, { russia: charter('charter') });
    const fund = resolveYear(initial, { russia: charter('charterAlt') });
    expect(survey.factions[0]!.cities[0]!.fields).toHaveLength(3);
    const f = fund.factions[0]!;
    expect(f.cities[0]!.fields).toHaveLength(1);
    expect(developmentError(fund, f, charter('charter').development)).toBeTruthy();
    f.stock.materials = 3;
    const site = [...board().cells.values()].find(
      (c) => !developmentError(fund, f, { kind: 'found', at: c.key }),
    )!.key;
    const built = resolveYear(fund, {
      russia: { development: { kind: 'found', at: site }, move: null },
    });
    expect(built.factions[0]!.cities).toHaveLength(2);
    expect(built.factions[0]!.stock.materials).toBe(2);
  });
  it('builds after a successful landing and cancels the build if the landing is contested', () => {
    const g = newCampaign(['russia', 'usa']),
      dest = [...board().cells.values()].find((c) => c.iso === 36)!.key;
    const m = { kind: 'fly' as const, at: dest },
      d = { kind: 'found' as const, at: dest };
    const success = resolveYear(g, { russia: { development: d, move: m } });
    expect(success.factions[0]!.cities[1]?.at).toBe(dest);
    expect(success.factions[0]!.stock.food).toBe(5);
    const tied = resolveYear(g, {
      russia: { development: d, move: m },
      usa: { development: null, move: m },
    });
    expect(tied.factions[0]!.cities).toHaveLength(1);
    expect(tied.factions[0]!.stock.materials).toBe(8);
  });
  it('concession overtakes national production across eight years', () => {
    const g = newCampaign(['russia']),
      at = g.factions[0]!.army;
    let a = resolveYear(g, { russia: { development: { at, kind: 'concession' }, move: null } });
    let b = resolveYear(g, { russia: { development: { at, kind: 'stateOil' }, move: null } });
    expect(a.factions[0]!.stock.fuel).toBeLessThan(b.factions[0]!.stock.fuel);
    while (!a.finished) {
      a = resolveYear(a, {});
      b = resolveYear(b, {});
    }
    expect(a.factions[0]!.stock.fuel).toBeGreaterThan(b.factions[0]!.stock.fuel);
  });
});
