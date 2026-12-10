import { board, distance, nations, nationInfo, type NationId, type Stock } from './board.js';
export { board, distance, nations, nationInfo, type NationId, type Stock } from './board.js';
export const YEARS = 8;
export const AA_RADIUS = 3;
export type Installation = 'base' | 'aa' | 'port';
export const costs = { found: 5, base: 3, aa: 4, port: 3 } as const;
export type Policy = 'stateOil' | 'concession' | 'charter' | 'charterAlt';
export type Development = { kind: 'found' | Installation | Policy; at: string };
export type Move = { kind: 'march' | 'fly' | 'sail'; at: string };
export interface Plan {
  development: Development | null;
  move: Move | null;
}
export const hold = (): Plan => ({ development: null, move: null });
export interface City {
  at: string;
  name: string;
  pop: number;
  farms: number;
  mines: number;
  fields: string[];
  oil: 'stateOil' | 'concession' | null;
  charter: boolean | 'alternative';
}
export interface Faction {
  nation: NationId;
  stock: Stock;
  cities: City[];
  army: string;
  sites: { at: string; kind: Installation }[];
  stars: boolean[];
  heldYears: number;
}
export interface Campaign {
  year: number;
  finished: boolean;
  factions: Faction[];
  log: string[];
}
export interface CampaignView {
  session: string;
  game: Campaign;
  ready: NationId[];
  mine: Plan | null;
}
export const labels = {
  found: 'Основать город',
  base: 'Военная база',
  aa: 'ПВО',
  port: 'Порт',
  stateOil: 'Национализировать добычу',
  concession: 'Передать добычу соратнику',
  charter: 'Национальный проект',
  charterAlt: 'Национальный проект',
  march: 'Марш',
  fly: 'Переброска',
  sail: 'Морской переход',
} as const;
export const goals = [
  'Город с 4 жителями',
  'Производство за год: 6 еды, 4 материала, 3 топлива',
  'Две позиции за границей два года подряд',
];
type Bonus =
  | 'flight'
  | 'industry'
  | 'survey'
  | 'harvest'
  | 'engineering'
  | 'housing'
  | 'ships'
  | 'irrigation'
  | 'founding'
  | 'ports';
interface Project {
  name: string;
  effect: string;
  bonus: Bonus;
}
const projects: Record<NationId, [Project, Project]> = {
  usa: [
    {
      name: 'Воздушная почта',
      effect: 'Авиапереброски страны дешевле на 1 топливо.',
      bonus: 'flight',
    },
    {
      name: 'Фермерские кооперативы',
      effect: 'Каждая ферма города даёт ещё 1 еду за год.',
      bonus: 'harvest',
    },
  ],
  china: [
    {
      name: 'Промышленный парк',
      effect: 'Город получает ещё 2 материала за год.',
      bonus: 'industry',
    },
    { name: 'Рисовые террасы', effect: 'Город сразу получает две фермы.', bonus: 'irrigation' },
  ],
  russia: [
    {
      name: 'Геологическая экспедиция',
      effect: 'Сразу открывает два промысла возле города.',
      bonus: 'survey',
    },
    {
      name: 'Переселенческий фонд',
      effect: 'Основание городов страны стоит 3 материала вместо 5.',
      bonus: 'founding',
    },
  ],
  brazil: [
    {
      name: 'Аграрный институт',
      effect: 'Каждая ферма города даёт ещё 1 еду за год.',
      bonus: 'harvest',
    },
    {
      name: 'Атлантические терминалы',
      effect: 'Морские переходы страны бесплатны.',
      bonus: 'ships',
    },
  ],
  germany: [
    {
      name: 'Инженерная школа',
      effect: 'Каждый рудник города даёт ещё 1 материал за год.',
      bonus: 'engineering',
    },
    {
      name: 'Сеть аэроклубов',
      effect: 'Авиапереброски страны дешевле на 1 топливо.',
      bonus: 'flight',
    },
  ],
  india: [
    {
      name: 'Жилищный кооператив',
      effect: 'Рост этого города стоит 3 еды вместо 6.',
      bonus: 'housing',
    },
    {
      name: 'Текстильные мастерские',
      effect: 'Город получает ещё 2 материала за год.',
      bonus: 'industry',
    },
  ],
  japan: [
    { name: 'Верфи', effect: 'Морские переходы страны бесплатны.', bonus: 'ships' },
    {
      name: 'Вертикальные кварталы',
      effect: 'Рост этого города стоит 3 еды вместо 6.',
      bonus: 'housing',
    },
  ],
  egypt: [
    {
      name: 'Ирригационные каналы',
      effect: 'Город сразу получает две фермы.',
      bonus: 'irrigation',
    },
    {
      name: 'Портовые сборы',
      effect: 'Каждый порт страны даёт 2 материала за год.',
      bonus: 'ports',
    },
  ],
};
export const projectFor = (nation: NationId, alternative = false) =>
  projects[nation][alternative ? 1 : 0];
const bonus = (f: Faction, c: City) =>
  c.charter ? projectFor(f.nation, c.charter === 'alternative').bonus : null;
const hasBonus = (f: Faction, b: Bonus) => f.cities.some((c) => bonus(f, c) === b);
export const foundingCost = (f: Faction) => (hasBonus(f, 'founding') ? 3 : costs.found);
export const growthCost = (f: Faction, c: City) => (bonus(f, c) === 'housing' ? 3 : 6);
export const fuelOutput = (f: Faction, c: City, g: Campaign) =>
  c.fields.filter(
    (at) => !g.factions.some((other) => other.nation !== f.nation && other.army === at),
  ).length * (c.oil === 'stateOil' ? 3 : 1);
export const score = (f: Faction) => f.stars.filter(Boolean).length;
export function income(f: Faction, game: Campaign, cities = f.cities): Stock {
  const total = { food: 0, materials: 0, fuel: 0 };
  if (hasBonus(f, 'ports'))
    total.materials = f.sites.filter((site) => site.kind === 'port').length * 2;
  for (const c of cities) {
    total.food += c.farms * (bonus(f, c) === 'harvest' ? 3 : 2);
    total.materials +=
      c.mines * (bonus(f, c) === 'engineering' ? 3 : 2) + (bonus(f, c) === 'industry' ? 2 : 0);
    total.fuel += fuelOutput(f, c, game);
  }
  return total;
}
function city(at: string, name: string, capital = false): City {
  return {
    at,
    name,
    pop: capital ? 2 : 1,
    farms: 1,
    mines: capital ? 1 : 0,
    fields: [],
    oil: null,
    charter: false,
  };
}
export function newCampaign(roster: NationId[]): Campaign {
  if (!roster.length || new Set(roster).size !== roster.length)
    throw Error('Некорректный состав партии');
  const g: Campaign = {
    year: 1,
    finished: false,
    log: [],
    factions: roster.map((n) => {
      const at = board().capitals[n];
      const c = city(at, nationInfo(n).capital, true);
      const field = [...board().cells.values()].find(
        (x) =>
          x.iso === nationInfo(n).iso &&
          x.resource === 'fuel' &&
          x.key !== at &&
          distance(x.key, at) <= 4,
      );
      if (field) c.fields.push(field.key);
      return {
        nation: n,
        stock: { food: 3, materials: 6, fuel: 5 },
        cities: [c],
        army: at,
        sites: [],
        stars: [false, false, false],
        heldYears: 0,
      };
    }),
  };
  return g;
}
export function covered(game: Campaign, nation: NationId, at: string) {
  return game.factions.some(
    (f) =>
      f.nation !== nation &&
      f.sites.some((s) => s.kind === 'aa' && distance(s.at, at) <= AA_RADIUS),
  );
}
export function moveCost(f: Faction, m: Move) {
  if (m.kind === 'march') return 0;
  if (m.kind === 'sail') return hasBonus(f, 'ships') ? 0 : 2;
  return Math.max(
    1,
    Math.min(4, 1 + Math.ceil(distance(f.army, m.at) / 30)) - (hasBonus(f, 'flight') ? 1 : 0),
  );
}
function developed(g: Campaign, at: string) {
  return g.factions.some(
    (f) =>
      f.sites.some((s) => s.at === at) ||
      f.cities.some((c) => c.at === at || c.fields.includes(at)),
  );
}
export function developmentError(
  g: Campaign,
  f: Faction,
  d: Development,
  move: Move | null = null,
): string | null {
  const t = board().cells.get(d.at);
  if (!t) return 'Выберите сушу.';
  const c = f.cities.find((c) => c.at === d.at);
  if (d.kind === 'charter' || d.kind === 'charterAlt')
    return !c ? 'Выберите свой город.' : c.charter ? 'Проект уже действует.' : null;
  if (d.kind === 'stateOil' || d.kind === 'concession')
    return !c ? 'Выберите свой город.' : c.oil ? 'Решение о добыче уже принято.' : null;
  if (f.stock.materials < (d.kind === 'found' ? foundingCost(f) : costs[d.kind]))
    return 'Недостаточно материалов.';
  if (developed(g, d.at)) return 'Место уже застроено.';
  if (g.factions.some((r) => r !== f && r.army === d.at)) return 'Здесь находится чужой отряд.';
  const home = t.iso === nationInfo(f.nation).iso;
  if (
    !home &&
    f.army !== d.at &&
    move?.at !== d.at &&
    !f.cities.some((c) => distance(c.at, d.at) <= 2)
  )
    return 'За границей стройте у своего города или на позиции отряда.';
  if (d.kind === 'found' && g.factions.some((r) => r.cities.some((c) => distance(c.at, d.at) < 3)))
    return 'Между городами нужно хотя бы три гекса.';
  if (d.kind === 'port' && !t.coastal) return 'Порт требует береговой клетки.';
  return null;
}
export function moveError(g: Campaign, f: Faction, m: Move): string | null {
  const t = board().cells.get(m.at);
  if (!t) return 'Место назначения должно быть на суше.';
  if (m.at === f.army) return 'Отряд уже здесь.';
  if (m.kind === 'march' && distance(f.army, m.at) !== 1) return 'Марш — один соседний гекс.';
  if (m.kind === 'fly' && covered(g, f.nation, m.at)) return 'Зону высадки прикрывает чужая ПВО.';
  if (
    m.kind === 'sail' &&
    (!t.coastal || !f.sites.some((s) => s.kind === 'port' && distance(s.at, f.army) <= 1))
  )
    return 'Для перехода нужны свой порт в пределах одного гекса и берег для высадки.';
  if (
    g.factions.some(
      (r) =>
        r.nation !== f.nation &&
        (r.army === m.at ||
          r.cities.some((c) => c.at === m.at) ||
          r.sites.some((s) => s.kind === 'base' && s.at === m.at)),
    )
  )
    return 'Клетку удерживает чужой город, гарнизон или отряд.';
  if (f.stock.fuel < moveCost(f, m)) return 'Недостаточно топлива.';
  return null;
}
export function planError(g: Campaign, n: NationId, p: Plan) {
  const f = g.factions.find((f) => f.nation === n);
  if (!f || g.finished) return 'Партия завершена или страна отсутствует.';
  return (
    (p.development && developmentError(g, f, p.development, p.move)) ||
    (p.move && moveError(g, f, p.move))
  );
}
function explore(g: Campaign, c: City) {
  const candidates = [...board().cells.values()].filter(
    (t) =>
      distance(c.at, t.key) <= 4 &&
      !developed(g, t.key) &&
      !g.factions.some((f) =>
        f.cities.some((other) => other !== c && distance(other.at, t.key) < distance(c.at, t.key)),
      ),
  );
  candidates.sort(
    (a, b) =>
      Number(b.resource === 'fuel') - Number(a.resource === 'fuel') ||
      distance(c.at, a.key) - distance(c.at, b.key) ||
      a.key.localeCompare(b.key),
  );
  if (candidates[0]) {
    c.fields.push(candidates[0].key);
    g.log.push(c.name + ' · открыт промысел ' + candidates[0].key);
  }
}
function develop(g: Campaign, f: Faction, d: Development) {
  const c = f.cities.find((c) => c.at === d.at);
  switch (d.kind) {
    case 'stateOil':
    case 'concession':
      c!.oil = d.kind;
      if (!c!.fields.length) explore(g, c!);
      break;
    case 'charter':
    case 'charterAlt':
      c!.charter = d.kind === 'charterAlt' ? 'alternative' : true;
      if (bonus(f, c!) === 'survey') {
        explore(g, c!);
        explore(g, c!);
      }
      if (bonus(f, c!) === 'irrigation') c!.farms += 2;
      break;
    case 'found':
      f.stock.materials -= foundingCost(f);
      f.cities.push(city(d.at, 'Поселение ' + (f.cities.length + 1)));
      break;
    default:
      f.stock.materials -= costs[d.kind];
      f.sites.push({ kind: d.kind, at: d.at });
  }
}
function economy(g: Campaign, f: Faction, activeCities: City[]) {
  const output = income(f, g, activeCities);
  for (const k of ['food', 'materials', 'fuel'] as const) f.stock[k] += output[k];
  // Smallest cities grow first. An extra resident automatically opens a farm or mine.
  for (const c of [...activeCities].sort((a, b) => a.pop - b.pop || a.at.localeCompare(b.at))) {
    const cost = growthCost(f, c);
    if (f.stock.food >= cost) {
      f.stock.food -= cost;
      c.pop++;
      if (c.pop % 2 === 0) c.mines++;
      else c.farms++;
      g.log.push(
        c.name +
          ' · ' +
          c.pop +
          ' жителей, ' +
          (c.pop % 2 === 0 ? 'открыт рудник.' : 'открыта ферма.'),
      );
    }
  }
  const positions = new Set(
    [f.army, ...f.sites.map((s) => s.at), ...f.cities.map((c) => c.at)].filter(
      (at) => board().cells.get(at)!.iso !== nationInfo(f.nation).iso,
    ),
  );
  f.heldYears = positions.size >= 2 ? f.heldYears + 1 : 0;
  f.stars[0] ||= f.cities.some((c) => c.pop >= 4);
  f.stars[1] ||= output.food >= 6 && output.materials >= 4 && output.fuel >= 3;
  f.stars[2] ||= f.heldYears >= 2;
}
// Resolve against a common starting position. Failed simultaneous orders spend nothing.
export function resolveYear(before: Campaign, plans: Partial<Record<NationId, Plan>>): Campaign {
  if (before.finished) return before;
  const g: Campaign = JSON.parse(JSON.stringify(before));
  g.log = [];
  const orders = g.factions.map((f) => {
    const p = plans[f.nation] ?? hold();
    return planError(before, f.nation, p) ? hold() : p;
  });
  g.factions.forEach((f, i) => {
    const m = orders[i]!.move;
    if (!m) return;
    const prefix = nationInfo(f.nation).name + ' · ';
    if (orders.filter((p) => p.move?.at === m.at).length > 1) {
      g.log.push(prefix + 'спор за высадку, отряд остался на месте.');
      return;
    }
    f.stock.fuel -= moveCost(f, m);
    f.army = m.at;
    g.log.push(prefix + labels[m.kind] + ' → ' + m.at);
  });
  for (const f of g.factions) {
    for (const rival of g.factions) {
      if (rival === f) continue;
      const taken = rival.sites.find((s) => s.at === f.army && s.kind !== 'base');
      if (!taken) continue;
      rival.sites = rival.sites.filter((s) => s !== taken);
      f.sites.push(taken);
      g.log.push(nationInfo(f.nation).name + ' · взят объект: ' + labels[taken.kind]);
    }
  }
  const conflicts = new Set<number>();
  orders.forEach((p, i) => {
    const a = p.development;
    if (!a || !(a.kind in costs)) return;
    orders.forEach((q, j) => {
      const b = q.development;
      if (
        j !== i &&
        b &&
        b.kind in costs &&
        (a.at === b.at || (a.kind === 'found' && b.kind === 'found' && distance(a.at, b.at) < 3))
      )
        conflicts.add(i);
    });
  });
  // Construction rights at the field army's old position survive its move unless a rival lands there.
  // Reserve all new building sites before geological projects choose vacant nearby cells.
  for (const construction of [true, false]) {
    g.factions.forEach((f, i) => {
      const d = orders[i]!.development;
      if (!d || Object.hasOwn(costs, d.kind) !== construction) return;
      const old = before.factions[i]!;
      const failedLanding =
        orders[i]?.move?.at === d.at &&
        f.army !== d.at &&
        developmentError(before, old, d) !== null;
      if (
        failedLanding ||
        conflicts.has(i) ||
        g.factions.some((other) => other !== f && other.army === d.at)
      ) {
        g.log.push(nationInfo(f.nation).name + ' · место оспорено, материалы сохранены.');
        return;
      }
      develop(g, f, d);
      g.log.push(
        nationInfo(f.nation).name +
          ' · ' +
          (d.kind === 'charter' || d.kind === 'charterAlt'
            ? projectFor(f.nation, d.kind === 'charterAlt').name
            : labels[d.kind]),
      );
    });
  }
  for (const f of g.factions) {
    const existing = new Set(
      before.factions.find((old) => old.nation === f.nation)!.cities.map((c) => c.at),
    );
    economy(
      g,
      f,
      f.cities.filter((c) => existing.has(c.at)),
    );
    for (const c of f.cities) {
      const previous = before.factions
        .find((n) => n.nation === f.nation)!
        .cities.find((old) => old.at === c.at);
      if (previous?.oil === 'concession' && c.fields.length < 6) explore(g, c);
    }
  }
  if (g.year === YEARS) g.finished = true;
  else g.year++;
  return g;
}
export function botPlan(g: Campaign, f: Faction): Plan {
  const c = f.cities[0]!,
    p = hold();
  if (!c.oil) p.development = { kind: f.nation === 'russia' ? 'concession' : 'stateOil', at: c.at };
  else if (!c.charter) p.development = { kind: 'charter', at: c.at };
  else {
    const kind =
      f.cities.length < 3 ? 'found' : f.sites.some((s) => s.kind === 'aa') ? 'base' : 'aa';
    const local = [...board().cells.values()]
      .filter((t) => distance(t.key, f.army) <= 5)
      .sort((a, b) => distance(a.key, f.army) - distance(b.key, f.army));
    const at = local.find((t) => !developmentError(g, f, { kind, at: t.key }))?.key;
    if (at) p.development = { kind, at };
  }
  const options = [...board().cells.values()].filter(
    (t) =>
      t.iso !== nationInfo(f.nation).iso &&
      t.key !== f.army &&
      distance(t.key, f.army) < 18 &&
      !developed(g, t.key),
  );
  const away =
    options[
      (g.year * 47 + nations.indexOf(nationInfo(f.nation)) * 17) % Math.max(1, options.length)
    ];
  if (away) {
    const m: Move = { kind: distance(f.army, away.key) === 1 ? 'march' : 'fly', at: away.key };
    if (!moveError(g, f, m)) p.move = m;
  }
  return p;
}
