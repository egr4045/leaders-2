import { create } from 'zustand';

export type MenuItem = { separator: true; action?: () => void } | {
  label: string;
  action: () => void;
  disabled?: boolean;
  separator?: false;
  danger?: boolean;
}

interface MenuState {
  menu: {
    x: number;
    y: number;
    items: MenuItem[];
  } | null;
  openMenu: (x: number, y: number, items: MenuItem[]) => void;
  closeMenu: () => void;
}

export const useMenuStore = create<MenuState>((set) => ({
  menu: null,
  openMenu: (x, y, items) => set({ menu: { x, y, items } }),
  closeMenu: () => set({ menu: null }),
}));
