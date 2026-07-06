import React, { createContext, useContext, useReducer, useCallback } from 'react';
import { getSetting, setSetting } from '../db/settings';
import { getAllFavoriteIds } from '../db/favorites';
import { DEFAULT_OVERVIEW_CACHE_PAGES, DEFAULT_PREVIEW_CACHE_COUNT } from '../utils/constants';

interface OverviewState {
  currentPage: number;
  scrollTop: number;
  currentPreviewId?: number;
  currentPreviewPage?: number;
}

interface AppState {
  overviewState: OverviewState | null;
  favoriteIds: Set<number>;
  favoritesVersion: number;
  downloadsVersion: number;
  scrollStates: Record<string, number>;
}

type AppAction =
  | { type: 'SAVE_OVERVIEW_STATE'; payload: OverviewState }
  | { type: 'CLEAR_OVERVIEW_STATE' }
  | { type: 'SET_FAVORITE_IDS'; payload: number[] }
  | { type: 'ADD_FAVORITE'; payload: number }
  | { type: 'REMOVE_FAVORITE'; payload: number }
  | { type: 'BUMP_FAVORITES' }
  | { type: 'BUMP_DOWNLOADS' }
  | { type: 'SAVE_SCROLL_STATE'; payload: { path: string; scrollTop: number } };

function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'SAVE_OVERVIEW_STATE':
      return { ...state, overviewState: action.payload };
    case 'CLEAR_OVERVIEW_STATE':
      return { ...state, overviewState: null };
    case 'SET_FAVORITE_IDS': {
      const favIds = new Set(action.payload);
      return { ...state, favoriteIds: favIds };
    }
    case 'ADD_FAVORITE': {
      if (state.favoriteIds.has(action.payload)) return state;
      const newIds = new Set(state.favoriteIds);
      newIds.add(action.payload);
      return { ...state, favoriteIds: newIds };
    }
    case 'REMOVE_FAVORITE': {
      if (!state.favoriteIds.has(action.payload)) return state;
      const filtered = new Set(state.favoriteIds);
      filtered.delete(action.payload);
      return { ...state, favoriteIds: filtered };
    }
    case 'BUMP_FAVORITES':
      return { ...state, favoritesVersion: state.favoritesVersion + 1 };
    case 'BUMP_DOWNLOADS':
      return { ...state, downloadsVersion: state.downloadsVersion + 1 };
    case 'SAVE_SCROLL_STATE':
      return { ...state, scrollStates: { ...state.scrollStates, [action.payload.path]: action.payload.scrollTop } };
    default:
      return state;
  }
}

interface AppContextValue {
  state: AppState;
  dispatch: React.Dispatch<AppAction>;
  toasts: ToastItem[];
  showToast: (message: string, type?: ToastType) => void;
}

export type ToastType = 'info' | 'error' | 'success';

export interface ToastItem {
  id: number;
  message: string;
  type: ToastType;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useAppContext() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppContext must be used within AppProvider');
  return ctx;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(appReducer, {
    overviewState: null,
    favoriteIds: new Set<number>(),
    favoritesVersion: 0,
    downloadsVersion: 0,
    scrollStates: {},
  });

  const [toasts, setToasts] = React.useState<ToastItem[]>([]);
  let toastIdRef = React.useRef(0);

  const showToast = useCallback((message: string, type: ToastType = 'info') => {
    const id = ++toastIdRef.current;
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 2500);
  }, []);

  // Load favorite IDs from dedicated favorites store on mount
  React.useEffect(() => {
    (async () => {
      const favIds = await getAllFavoriteIds();
      dispatch({ type: 'SET_FAVORITE_IDS', payload: favIds });
    })();
  }, []);

  return (
    <AppContext.Provider value={{ state, dispatch, toasts, showToast }}>
      {children}
    </AppContext.Provider>
  );
}

// Helper to get settings values (async, not context-reactive)
export async function getOverviewCacheSize(): Promise<number> {
  return getSetting('overviewCacheSize', DEFAULT_OVERVIEW_CACHE_PAGES);
}

export async function getPreviewCacheSize(): Promise<number> {
  return getSetting('previewCacheSize', DEFAULT_PREVIEW_CACHE_COUNT);
}

export async function getAutoRotate(): Promise<boolean> {
  return getSetting('autoRotate', false);
}
