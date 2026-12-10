import { useEffect, useState } from 'react';
import { hexKey } from '@civa/hex-core';
import {
  board,
  developmentError,
  goals,
  income,
  labels,
  moveCost,
  moveError,
  nationInfo,
  nations,
  projectFor,
  foundingCost,
  growthCost,
  fuelOutput,
  score,
  YEARS,
  type Development,
  type Move,
  type NationId,
} from '@civa/sim-core/campaign';
import { useCampaign } from '../state/campaignStore.js';
import { useClientStore } from '../state/clientStore.js';
import { useLobbyStore } from '../state/lobbyStore.js';
import '../styles/campaign.css';

const materials = { food: 'Еда', materials: 'Материалы', fuel: 'Топливо' } as const;
const icons = { food: '🌾', materials: '▦', fuel: '⛽' };
export function CampaignScreen() {
  const ui = useCampaign(),
    client = useClientStore(),
    lobby = useLobbyStore();
  const [tab, setTab] = useState<'country' | 'site' | 'report'>('country');
  const [menu, setMenu] = useState(false),
    [nextNation, setNextNation] = useState<NationId>(ui.nation);
  const [showRules, setRules] = useState(false);
  const selected = client.selectedHex ? hexKey(client.selectedHex) : null;
  useEffect(() => {
    if (selected) setTab('site');
  }, [selected, client.selectedHex]);
  const v = ui.view;
  if (!v) return <div className="campaign-loading">Подключаемся к партии…</div>;
  const g = v.game,
    f = g.factions.find((n) => n.nation === ui.nation)!;
  const n = nationInfo(f.nation),
    ready = !!v.mine;
  const disconnected = !ui.practice && lobby.status !== 'connected';
  const locked = ready || g.finished || disconnected;
  const plan = v.mine ?? ui.draft,
    prod = income(f, g);
  const at = selected ?? f.cities[0]!.at;
  const cell = board().cells.get(at)!;
  const pick = (key: string) => {
    client.selectHex(board().cells.get(key)!.hex);
    ui.locate(key);
    setTab('site');
  };
  const ownCity = f.cities.find((c) => c.at === at);
  const owner =
    g.factions.find(
      (r) =>
        r.cities.some((c) => c.at === at || c.fields.includes(at)) ||
        r.sites.some((s) => s.at === at),
    ) ?? g.factions.find((r) => r.army === at);
  const city = owner?.cities.find((c) => c.at === at);
  const field = owner?.cities.find((c) => c.fields.includes(at));
  const site = owner?.sites.find((s) => s.at === at);
  const title =
    city?.name ??
    (field
      ? 'Нефтепромысел'
      : site
        ? labels[site.kind]
        : owner?.army === at
          ? 'Полевой отряд'
          : cell.coastal
            ? 'Побережье'
            : 'Участок суши');
  const issue = (kind: Development['kind'], subtitle: string) => {
    const d = { kind, at },
      why = developmentError(g, f, d, plan.move);
    const chosen = plan.development?.kind === kind && plan.development.at === at;
    return (
      <button
        key={kind}
        className={'decision ' + (chosen ? 'chosen' : '')}
        disabled={locked || !!why}
        onClick={() => ui.edit({ development: chosen ? null : d })}
        title={why ?? subtitle}
      >
        <strong>
          {kind === 'charter' || kind === 'charterAlt'
            ? projectFor(f.nation, kind === 'charterAlt').name
            : labels[kind]}{' '}
          {chosen ? '✓' : ''}
        </strong>
        <span>{why ?? subtitle}</span>
      </button>
    );
  };
  const troop = (kind: Move['kind']) => {
    const m = { kind, at },
      why = moveError(g, f, m);
    const chosen = plan.move?.kind === kind && plan.move.at === at;
    return (
      <button
        className={'decision ' + (chosen ? 'chosen' : '')}
        key={kind}
        disabled={locked || !!why}
        onClick={() => ui.edit({ move: chosen ? null : m })}
        title={why ?? labels[kind]}
      >
        <strong>
          {labels[kind]} {chosen ? '✓' : ''}
        </strong>
        <span>{why ?? 'Один ход · ' + moveCost(f, m) + ' топлива'}</span>
      </button>
    );
  };
  const exit = () => {
    if (!ui.practice) lobby.leave();
    ui.clear();
    client.selectHex(null);
    client.setPhase('lobby');
    if (location.search.includes('play=solo') || location.search.includes('preview=map'))
      history.replaceState(null, '', location.pathname);
  };
  function cityChoices() {
    if (!ownCity) return null;
    return (
      <>
        <p className="muted">
          {ownCity.pop} жит. · {ownCity.farms} ферм · {ownCity.mines} рудн. ·{' '}
          {ownCity.fields.length} скв.
        </p>
        {ownCity.fields.length > 0 && (
          <details>
            <summary>Промыслы города · {ownCity.fields.length}</summary>
            {ownCity.fields.map((key) => (
              <button key={key} className="settlement" onClick={() => pick(key)}>
                Нефтекачка <span>{key} ↗</span>
              </button>
            ))}
          </details>
        )}
        <p>
          Город расходует {growthCost(f, ownCity)} еды на жителя. С ростом сам открывает фермы и
          рудники.
        </p>
        {ownCity.oil ? (
          <p className="edict">
            {labels[ownCity.oil]} · {fuelOutput(f, ownCity, g)} топлива/год
          </p>
        ) : (
          <>
            {issue('stateOil', '3 топлива с каждой скважины уже в этом году.')}
            {issue(
              'concession',
              '1 топливо со скважины. Со следующего года после добычи открывается ещё одна, до шести.',
            )}
          </>
        )}
        {ownCity.charter ? (
          <p className="edict">
            {projectFor(f.nation, ownCity.charter === 'alternative').name} ·{' '}
            {projectFor(f.nation, ownCity.charter === 'alternative').effect}
          </p>
        ) : (
          <>
            <h3>Выберите один городской проект</h3>
            {issue('charter', projectFor(f.nation).effect)}
            {issue('charterAlt', projectFor(f.nation, true).effect)}
          </>
        )}
      </>
    );
  }
  return (
    <main className="campaign">
      <header className="campaign-bar">
        <button className="campaign-brand" onClick={() => setMenu(!menu)} title="Меню партии">
          CIVA <small>⌄</small>
        </button>
        <div className="campaign-year">
          <b>{g.finished ? 'Финал' : 'Год ' + g.year}</b>
          <small>из {YEARS}</small>
        </div>
        <div className="stocks">
          {(Object.keys(materials) as (keyof typeof materials)[]).map((k) => (
            <div
              key={k}
              title={materials[k] + ' · валовое производство за год до роста городов и приказов'}
            >
              <i>{icons[k]}</i>
              <span>{materials[k]}</span>
              <b>{f.stock[k]}</b>
              <small>+{prod[k]}</small>
            </div>
          ))}
        </div>
      </header>
      <div className="map-options" aria-label="Режим карты">
        <select
          aria-label="Режим карты"
          value={client.mapMode}
          onChange={(e) => client.setMapMode(e.target.value as typeof client.mapMode)}
        >
          <option value="combined">Сводная карта</option>
          <option value="geographic">Рельеф</option>
          <option value="political">Границы</option>
        </select>
        <button
          onClick={client.toggleFog}
          aria-pressed={!client.fog}
          title="Показать залежи при приближении"
        >
          Залежи {client.fog ? '○' : '●'}
        </button>
        <button onClick={ui.toggleAA} aria-pressed={ui.showAA} title="Зоны воздушного прикрытия">
          ПВО {ui.showAA ? '●' : '○'}
        </button>
      </div>
      <aside className="campaign-panel">
        <div className="nation-line">
          <i style={{ background: '#' + n.color.toString(16) }} />
          <h1>{n.name}</h1>
          <button onClick={() => setRules(!showRules)} aria-label="Правила">
            ?
          </button>
        </div>
        <nav>
          {(['country', 'site', 'report'] as const).map((t, i) => (
            <button
              key={t}
              aria-pressed={tab === t}
              onClick={() => {
                setTab(t);
                setRules(false);
              }}
            >
              {['Страна', 'На карте', 'Итоги'][i]}
            </button>
          ))}
        </nav>
        <section className="campaign-body">
          {showRules ? (
            <>
              <h2>Как играть</h2>
              <p>
                За год можно отдать один гражданский и один военный приказ. Оба можно пропустить.
                Игроки планируют одновременно.
              </p>
              <p>
                Стройте на родной земле, в двух гексах от своего города или под своим отрядом.
                Города разделяют минимум три гекса.
              </p>
              <p>
                Марш — один гекс. Самолёт доставляет отряд на любую свободную сушу за год. Чужая ПВО
                закрывает место высадки в радиусе трёх гексов. Порт открывает переход на другой
                берег. Отряд захватывает свободный порт или ПВО и останавливает добычу, пока стоит
                на чужой скважине.
              </p>
              <p>
                При споре за одну клетку оба отряда остаются на месте и сохраняют топливо. Затем
                идут стройки, доход и рост.
              </p>
              <h3>Победа после восьмого года</h3>
              {goals.map((x) => (
                <p key={x}>☆ {x}</p>
              ))}
              <p>Побеждает страна с наибольшим числом звёзд. При равенстве — общая победа.</p>
            </>
          ) : g.finished || tab === 'report' ? (
            <>
              <h2>{g.finished ? 'Итоги партии' : 'Положение стран'}</h2>
              {g.finished && (
                <p className="edict">
                  Победа ·{' '}
                  {g.factions
                    .filter((r) => score(r) === Math.max(...g.factions.map(score)))
                    .map((r) => nationInfo(r.nation).name)
                    .join(', ')}
                </p>
              )}
              {[...g.factions]
                .sort((a, b) => score(b) - score(a))
                .map((r) => (
                  <div className="ledger" key={r.nation}>
                    <span>{nationInfo(r.nation).name}</span>
                    <b>{score(r)} ★</b>
                  </div>
                ))}
              <h3>Ваши цели</h3>
              {goals.map((goal, i) => (
                <p key={goal}>
                  {f.stars[i] ? '★' : '☆'} {goal}
                </p>
              ))}
              <h3>События последнего года</h3>
              {g.log.length ? (
                g.log.map((l, i) => <p key={i}>{l}</p>)
              ) : (
                <p>Первый год только начался.</p>
              )}
            </>
          ) : tab === 'country' ? (
            <>
              <h2>Города</h2>
              {f.cities.map((c) => (
                <button className="settlement" key={c.at} onClick={() => pick(c.at)}>
                  <b>{c.name}</b>
                  <span>{c.pop} жит. ↗</span>
                </button>
              ))}
              <h3>Экспедиция</h3>
              <button className="settlement" onClick={() => pick(f.army)}>
                <b>⚑ Полевой отряд</b>
                <span>{f.army} ↗</span>
              </button>
              <p>
                Выберите город для внутреннего решения или клетку на карте для стройки и
                перемещения.
              </p>
              {f.sites.map((s) => (
                <button className="settlement" key={s.at} onClick={() => pick(s.at)}>
                  {labels[s.kind]} <span>{s.at} ↗</span>
                </button>
              ))}
            </>
          ) : (
            <>
              <div className="tile-title">
                <h2>{title}</h2>
                <small>{at}</small>
              </div>
              <p className="muted">
                {owner
                  ? nationInfo(owner.nation).name
                  : (nations.find((n) => n.iso === cell.iso)?.name ?? 'Свободный участок')}
                {cell.resource ? ' · ' + materials[cell.resource] : ''}
              </p>
              {ownCity ? (
                cityChoices()
              ) : field ? (
                <p>
                  Промысел города {field.name}.{' '}
                  {g.factions.some((r) => r !== owner && r.army === at)
                    ? 'Добыча приостановлена чужим отрядом.'
                    : 'Добыча — ' + (field.oil === 'stateOil' ? 3 : 1) + ' топлива в год.'}
                </p>
              ) : null}
              {!city && !site && !field && (
                <>
                  <h3>Строительство</h3>
                  {issue('found', foundingCost(f) + ' мат. · ферма даст еду со следующего года')}
                  {issue('base', '3 материала · гарнизон удерживает клетку')}
                  {issue('aa', '4 материала · закрывает высадку в радиусе 3 гексов')}
                  {issue('port', '3 материала · открывает морские переходы')}
                </>
              )}
              {at !== f.army && (
                <>
                  <h3>Направить отряд</h3>
                  {(['march', 'fly', 'sail'] as const).map(troop)}
                </>
              )}
              {site?.kind === 'aa' && <p>Воздушное прикрытие в радиусе трёх гексов.</p>}
            </>
          )}
        </section>
        <footer>
          {!g.finished && (
            <>
              <div className="order-list">
                {(['development', 'move'] as const).map((k, i) => (
                  <div key={k}>
                    <span>{i ? 'Отряд' : 'Развитие'}</span>
                    <b>{plan[k] ? labels[plan[k]!.kind] : 'Без приказа'}</b>
                    {plan[k] && !locked && (
                      <button
                        aria-label={'Снять приказ ' + (i ? 'отряда' : 'развития')}
                        onClick={() => ui.edit({ [k]: null })}
                      >
                        ×
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {(ui.notice || (!ui.practice && lobby.error)) && (
                <p role="alert">{ui.notice || lobby.error}</p>
              )}
              <button
                className="end-turn"
                disabled={disconnected}
                onClick={ready ? ui.cancel : ui.confirm}
              >
                {disconnected
                  ? 'Восстанавливаем связь…'
                  : ready
                    ? 'Отозвать приказы'
                    : 'Завершить год ' + g.year + ' →'}
              </button>
              {!ui.practice && (
                <small>
                  Подтвердили ход: {v.ready.length} из{' '}
                  {lobby.room?.players.filter((p) => !p.isBot).length ?? 0}
                </small>
              )}
            </>
          )}
          {g.finished && (
            <button className="end-turn" onClick={ui.practice ? () => setMenu(true) : exit}>
              {ui.practice ? 'Новая партия' : 'Вернуться в лобби'}
            </button>
          )}
        </footer>
      </aside>
      {menu && (
        <section className="campaign-menu">
          <h2>{ui.practice ? 'Партия с ботами' : 'Сетевая партия'}</h2>
          {ui.practice && (
            <>
              <label>
                Страна новой партии
                <select
                  value={nextNation}
                  onChange={(e) => setNextNation(e.target.value as NationId)}
                >
                  {nations.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="end-turn"
                onClick={() => {
                  ui.start(nextNation);
                  setTab('country');
                  setMenu(false);
                }}
              >
                Начать новую партию
              </button>
            </>
          )}
          <button onClick={exit}>Выйти в лобби</button>
          <button onClick={() => setMenu(false)}>Продолжить</button>
        </section>
      )}
    </main>
  );
}
