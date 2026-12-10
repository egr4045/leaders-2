import { create } from 'zustand';
import {
  botPlan,
  hold,
  nations,
  newCampaign,
  planError,
  resolveYear,
  type CampaignView,
  type NationId,
  type Plan,
} from '@civa/sim-core/campaign';
import { useClientStore } from './clientStore.js';

const saveKey = 'civa.practice.v1';
type SendOrders = (session: string, year: number, plan: Plan | null) => void;
interface CampaignUI {
  view: CampaignView | null;
  nation: NationId;
  practice: boolean;
  draft: Plan;
  notice: string;
  focus: { at: string; seq: number } | null;
  showAA: boolean;
  toggleAA: () => void;
  send: SendOrders | null;
  start: (nation: NationId, resume?: boolean) => void;
  receive: (view: CampaignView, nation: NationId, send: SendOrders) => void;
  edit: (change: Partial<Plan>) => void;
  confirm: () => void;
  cancel: () => void;
  locate: (at: string) => void;
  clear: () => void;
}
export const useCampaign = create<CampaignUI>((set, get) => ({
  showAA: false,
  toggleAA: () => set((s) => ({ showAA: !s.showAA })),
  view: null,
  nation: 'russia',
  practice: false,
  draft: hold(),
  notice: '',
  send: null,
  focus: null,
  start: (nation, resume = false) => {
    let view: CampaignView | null = null;
    if (resume)
      try {
        const data = JSON.parse(localStorage.getItem(saveKey) ?? 'null');
        if (
          data?.view?.session === 'practice' &&
          data.view.game.factions.some((f: { nation: string }) => f.nation === data.nation)
        ) {
          view = data.view;
          nation = data.nation;
        }
      } catch {
        /* missing or unavailable browser storage */
      }
    if (!view) {
      const ids = [nation, ...nations.filter((n) => n.id !== nation).map((n) => n.id)].slice(0, 5);
      view = { session: 'practice', game: newCampaign(ids), mine: null, ready: [] };
    }
    set({ view, nation, practice: true, draft: hold(), notice: '', send: null, focus: null });
    save(view, nation);
    useClientStore.getState().selectHex(null);
    useClientStore.getState().setPhase('year');
  },
  receive: (view, nation, send) => {
    const old = get().view;
    const changed =
      old?.session !== view.session || old?.game.year !== view.game.year || view.game.finished;
    set({
      view,
      nation,
      send,
      practice: false,
      notice: '',
      draft: view.mine ?? (changed ? hold() : get().draft),
    });
    if (old?.session !== view.session) useClientStore.getState().selectHex(null);
    useClientStore.getState().setPhase('year');
  },
  edit: (change) => set((s) => ({ draft: { ...s.draft, ...change }, notice: '' })),
  confirm: () => {
    const { view, nation, draft, practice, send } = get();
    if (!view) return;
    const err = planError(view.game, nation, draft);
    if (err) {
      set({ notice: err });
      return;
    }
    if (!practice) {
      send?.(view.session, view.game.year, draft);
      return;
    }
    const plans = Object.fromEntries(
      view.game.factions.map((f) => [
        f.nation,
        f.nation === nation ? draft : botPlan(view.game, f),
      ]),
    );
    const next = { ...view, game: resolveYear(view.game, plans) };
    save(next, nation);
    set({ view: next, draft: hold(), notice: '' });
  },
  cancel: () => {
    const { view, send } = get();
    if (view) send?.(view.session, view.game.year, null);
  },
  locate: (at) => set((s) => ({ focus: { at, seq: (s.focus?.seq ?? 0) + 1 } })),
  clear: () =>
    set({ view: null, send: null, draft: hold(), notice: '', focus: null, practice: false }),
}));
function save(view: CampaignView, nation: NationId) {
  try {
    localStorage.setItem(saveKey, JSON.stringify({ view, nation }));
  } catch {
    /* storage may be disabled */
  }
}
