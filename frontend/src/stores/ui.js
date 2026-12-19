import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const useUi = create(persist((set) => ({
  theme: 'system',
  sidebarCollapsed: false,
  closedGroups: {},
  paletteOpen: false,
  setTheme: (theme) => set({ theme }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setGroupClosed: (group, closed) => set((s) => ({ closedGroups: { ...s.closedGroups, [group]: closed } })),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
}), { name: 'gv-ui', partialize: ({ theme, sidebarCollapsed, closedGroups }) => ({ theme, sidebarCollapsed, closedGroups }) }));
