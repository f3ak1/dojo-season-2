import { describe, it, expect, beforeEach } from 'vitest';
import { useStore } from './useStore';

describe('useStore', () => {
  const initialState = useStore.getState();

  beforeEach(() => {
    // Reset Zustand store state
    useStore.setState(initialState, true);
    
    // Clear storage mocks
    localStorage.clear();
    sessionStorage.clear();
    
    // Reset classList on documentElement
    document.documentElement.className = '';
  });

  describe('initial state', () => {
    it('defaults theme to dark if not set in localStorage', () => {
      expect(useStore.getState().theme).toBe('dark');
    });

    it('defaults searchQuery to empty string', () => {
      expect(useStore.getState().searchQuery).toBe('');
    });

    it('defaults apiKey to empty string if storage/env are not set', () => {
      expect(useStore.getState().apiKey).toBe('');
    });
  });

  describe('theme actions', () => {
    it('sets theme and updates localStorage and document classList', () => {
      const { setTheme } = useStore.getState();
      
      setTheme('light');
      expect(useStore.getState().theme).toBe('light');
      expect(localStorage.getItem('theme')).toBe('light');
      expect(document.documentElement.classList.contains('dark')).toBe(false);

      setTheme('dark');
      expect(useStore.getState().theme).toBe('dark');
      expect(localStorage.getItem('theme')).toBe('dark');
      expect(document.documentElement.classList.contains('dark')).toBe(true);
    });

    it('toggles theme and updates localStorage and document classList', () => {
      const { toggleTheme } = useStore.getState();
      
      // Starts as 'dark' (default)
      toggleTheme();
      expect(useStore.getState().theme).toBe('light');
      expect(localStorage.getItem('theme')).toBe('light');
      expect(document.documentElement.classList.contains('dark')).toBe(false);

      toggleTheme();
      expect(useStore.getState().theme).toBe('dark');
      expect(localStorage.getItem('theme')).toBe('dark');
      expect(document.documentElement.classList.contains('dark')).toBe(true);
    });
  });

  describe('searchQuery actions', () => {
    it('updates searchQuery state', () => {
      const { setSearchQuery } = useStore.getState();
      setSearchQuery('test query');
      expect(useStore.getState().searchQuery).toBe('test query');
    });
  });

  describe('apiKey actions', () => {
    it('updates apiKey state and stores in sessionStorage', () => {
      const { setApiKey } = useStore.getState();
      setApiKey('test-key');
      expect(useStore.getState().apiKey).toBe('test-key');
      expect(sessionStorage.getItem('apiKey')).toBe('test-key');
    });
  });
});
