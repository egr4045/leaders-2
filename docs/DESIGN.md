# CIVA — базовая партия

Партия длится восемь одновременных ходов. В начале у страны есть столица, два жителя, ферма, рудник, промысел и один полевой отряд. На карте можно выбрать любую клетку суши. Сервер и клиент используют одну проекцию и одну сетку Земли.

## Приказы

Каждый год страна может выбрать одно внутреннее решение или строительство и один приказ отряду. Можно пропустить любой приказ. В комнате разрешено отозвать подтверждение, пока другие участники планируют. Когда все подтвердили ход, сначала движутся отряды, затем появляются постройки, начисляется доход и растут города.

- Марш на соседнюю клетку бесплатен. Самолёт переносит отряд на свободную сушу за один ход. Обычная цена составляет 2–4 топлива и видна до отправки.
- Чужая ПВО прикрывает место высадки в пределах трёх гексов. Порт даёт морской переход на свободный берег за два топлива, если отряд находится у порта. При одновременном движении на одну клетку оба остаются на месте и сохраняют топливо.
- За границей можно строить под отрядом, в месте успешной высадки или в пределах двух гексов от своего города. На родной земле доступен любой свободный участок. Между городами требуется не меньше трёх гексов. Встречные заявки на одно место отменяются с сохранением материалов.
- Город стоит 5 материалов, база и порт по 3, ПВО 4. Город и гарнизон удерживают свою клетку. Отряд может занять чужой незащищённый порт или ПВО. Присутствие чужого отряда на промысле приостанавливает добычу.

## Экономика городов

Еда расходуется на рост, материалы на строительство, топливо на перемещение. Сначала растут самые маленькие города. При запасе в 6 еды город получает жителя и автоматически открывает ферму или рудник. Обычная ферма и рудник производят по две единицы в год. Новый город начинает работать на следующий год.

Нефтяной курс выбирается один раз для каждого города. Национализация сразу повышает добычу до трёх единиц с промысла. Концессия даёт по одной единице. Начиная со следующего года после добычи она ежегодно открывает ещё один свободный промысел в окрестностях, пока их меньше шести. Первые скважины выгоднее национализировать для немедленного рейса. Ранняя концессия даёт преимущество в конце партии.

Отдельно город может выбрать один из двух национальных проектов. У России это геологическая экспедиция или переселенческий фонд. Экспедиция открывает два промысла, фонд снижает цену основания города до трёх материалов. Доступные альтернативы и точные эффекты каждой из восьми стран видны в карточке города.

## Победа и сохранение

По звезде присуждается за город с четырьмя жителями, год с одновременным выпуском 6 еды, 4 материалов и 3 топлива, а также за удержание двух разных зарубежных позиций два года подряд. Заработанные звёзды сохраняются. После восьмого года страны с максимальным числом звёзд делят победу.

Одиночная партия с четырьмя ботами сохраняется в браузере после каждого года. Сетевой сервер хранит партию в памяти комнаты и передаёт участнику его подтверждённые приказы при переподключении. Чужие приказы открываются через последствия после расчёта хода.

## Эскиз политического слоя для следующих версий

Ниже сохранён ранний вариант дипломатической игры. Действующие правила базовой партии описаны выше и реализованы в `packages/sim-core/src/campaign.ts`.

## Design criteria (the bar every mechanic must clear)

1. **Pushes social interaction** — biome deficits make trade necessary; conquest, vassalage, the
   exchange and vote-buying all run through other players.
2. **Legible at first glance** — flat economy, few resources, no hidden chains.
3. **Obvious consequences** — every build/recruit shows its exact per-tick effect (ProductionPreview).
4. **Multiple viable win strategies** — a single Influence score reachable four different ways.

## Economy (flat, no chains)

Five economic resources + one victory currency. **Population** is a city stat (workers + taxes),
not a stored/traded resource.

| Resource | Source | Use |
|---|---|---|
| 🌾 Food | Farm | Feeds population & armies |
| 🧱 Materials | Mine (merged wood+ore) | Build everything; recruit units |
| ⛽ Fuel | Fuel Rig (extracted directly — no oil→fuel chain) | The single military logistics resource (attacks at range burn fuel) |
| 💰 Money | Market (taxes) | Recruit, buy on the exchange, **buy votes** |
| 🔬 Science | University | Tech tree (3 branches × 3 tiers) |
| ⭐ Influence | the four sources below | **Victory currency** |

Buildings produce a **final resource directly** — no intermediate goods, no electricity. Mini-city
structures (Military Base, Warehouse, Airfield, Port) are founded on tiles. **Air Defense** is a
building (not a unit) that intercepts aircraft & missiles.

Units are **four roles**: Infantry (R1, loots 15%), Tank (R2, anti-armor), Aircraft (R5, ignores
armor), Missile (R10, one-shot). Attacking at range costs **fuel ∝ distance**. Defenders keep +30%
armor; you need forward bases to project power.

## Victory: a single Influence score (5 years → elected UN Leader)

Most Influence after 5 years wins. **Vassals' influence feeds their overlord's bloc**; blocs are
secret until the final screen reveals them. Four sources (`influenceConfig`):

| Source | Strategy | How |
|---|---|---|
| ⚔️ Conquest / vassalage | **Military hegemon** | Beat a player → they pay **tribute** or become a **secret vassal** (their influence flows to you) |
| 💰 Bought votes | **Trade tycoon** | Spend large sums of money to buy votes (Influence not earned passively) |
| 🔬 Tech races | **Technologist** | First to each tech tier wins an Influence bounty |
| 🕊️ Diplomacy | **Diplomat** | Pacts, reputation, brokering; peacefully recruit vassals |

Balance is rock-paper-scissors: conquest is countered by alliances; the trader funds everyone but is
militarily soft; the technologist is a slow-starting force multiplier; the diplomat depends on money
and partners. The `influenceConfig` weights are the primary tuning lever.

On-map visibility (the UN screen is untouched for now): the **StandingsPanel** shows the bloc
leaderboard, secret vassals, and the breakdown of your four Influence sources + per-tick gain.

## Where it lives

- Types: `packages/shared-types` (resources, units, buildings, `DiplomaticRelation` incl. vassal/overlord).
- Numbers: `packages/game-config` (`buildings`, `units`, `combatConfig`, `influenceConfig`, `victoryConfig`).
- UI (mocks): `apps/web/src/mock/*`, `components/ProductionPreview.tsx`, `panels/StandingsPanel.tsx`,
  `dialogs/AttackDialog.tsx` (tribute/vassal), `panels/DiplomacyPanel.tsx` (buy votes / vassalage),
  `screens/FinaleScreen.tsx` (bloc reveal).
