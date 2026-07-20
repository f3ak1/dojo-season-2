import { create } from 'zustand';

interface AppState {
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  setTheme: (theme: 'light' | 'dark') => void;
  // Shared filters or temporary UI states
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  apiKey: string;
  setApiKey: (key: string) => void;
}

export const useStore = create<AppState>((set) => ({
  theme: (localStorage.getItem('theme') as 'light' | 'dark') || 'dark', // Default to Dark Mode
  toggleTheme: () =>
    set((state) => {
      const nextTheme = state.theme === 'light' ? 'dark' : 'light';
      localStorage.setItem('theme', nextTheme);
      // Toggle class on documentElement
      if (nextTheme === 'dark') {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
      return { theme: nextTheme };
    }),
  setTheme: (theme) =>
    set(() => {
      localStorage.setItem('theme', theme);
      if (theme === 'dark') {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
      return { theme };
    }),
  searchQuery: '',
  setSearchQuery: (query) => set({ searchQuery: query }),
  apiKey: sessionStorage.getItem('apiKey') || import.meta.env.VITE_API_KEY || '',
  setApiKey: (key) =>
    set(() => {
      sessionStorage.setItem('apiKey', key);
      return { apiKey: key };
    }),
}));
