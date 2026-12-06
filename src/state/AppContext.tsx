import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { api } from '../api/client';
import type { FlashMessage } from '../components';
import type { PlasticinaApi, Snapshot } from '../types/api';

interface AppContextValue {
  snapshot: Snapshot | null;
  messages: FlashMessage[];
  busy: boolean;
  loadError: string | null;
  refresh: () => Promise<Snapshot>;
  retryLoad: () => void;
  flash: (type: string, text: string) => void;
  dismiss: (id: number) => void;
  run: <K extends keyof PlasticinaApi>(
    method: K,
    ...args: Parameters<PlasticinaApi[K]>
  ) => Promise<Awaited<ReturnType<PlasticinaApi[K]>>>;
}

const AppContext = createContext<AppContextValue | null>(null);

function isSnapshot(value: unknown): value is Snapshot {
  return Boolean(value && typeof value === 'object' && 'settings' in value && 'owners' in value);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [messages, setMessages] = useState<FlashMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const sequenceRef = useRef(0);
  const requestSeqRef = useRef(0);
  const inFlightRef = useRef(0);
  const timersRef = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const flash = useCallback((type: string, text: string) => {
    sequenceRef.current += 1;
    const id = sequenceRef.current;
    setMessages((current) => [...current.slice(-3), { id, type, text }]);
    if (type === 'error') return;
    const timer = setTimeout(() => {
      timersRef.current.delete(id);
      setMessages((current) => current.filter((message) => message.id !== id));
    }, 2000);
    timersRef.current.set(id, timer);
  }, []);

  const dismiss = useCallback((id: number) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setMessages((current) => current.filter((message) => message.id !== id));
  }, []);

  useEffect(() => () => {
    timersRef.current.forEach((timer) => clearTimeout(timer));
    timersRef.current.clear();
  }, []);

  const applySnapshot = useCallback((token: number, next: Snapshot) => {
    if (token !== requestSeqRef.current) return false;
    setSnapshot(next);
    setLoadError(null);
    return true;
  }, []);

  const refresh = useCallback(async () => {
    requestSeqRef.current += 1;
    const token = requestSeqRef.current;
    const next = await api.getSnapshot();
    applySnapshot(token, next);
    return next;
  }, [applySnapshot]);

  const retryLoad = useCallback(() => {
    setLoadError(null);
    refresh().catch((error) => {
      setLoadError(errorMessage(error));
      flash('error', errorMessage(error));
    });
  }, [refresh, flash]);

  useEffect(() => {
    refresh().catch((error) => {
      setLoadError(errorMessage(error));
      flash('error', errorMessage(error));
    });
  }, [refresh, flash]);

  const run = useCallback(
    async <K extends keyof PlasticinaApi>(
      method: K,
      ...args: Parameters<PlasticinaApi[K]>
    ): Promise<Awaited<ReturnType<PlasticinaApi[K]>>> => {
      requestSeqRef.current += 1;
      const token = requestSeqRef.current;
      inFlightRef.current += 1;
      setBusy(true);
      try {
        const result = (await (api[method] as (...params: unknown[]) => Promise<unknown>)(
          ...args,
        )) as Awaited<ReturnType<PlasticinaApi[K]>>;
        if (isSnapshot(result)) applySnapshot(token, result);
        else if (result && typeof result === 'object' && 'snapshot' in result && isSnapshot(result.snapshot)) {
          applySnapshot(token, result.snapshot);
        }
        return result;
      } catch (error) {
        flash('error', errorMessage(error));
        throw error;
      } finally {
        inFlightRef.current = Math.max(0, inFlightRef.current - 1);
        if (inFlightRef.current === 0) setBusy(false);
      }
    },
    [flash, applySnapshot],
  );

  const value = useMemo<AppContextValue>(
    () => ({ snapshot, messages, busy, loadError, refresh, retryLoad, flash, dismiss, run }),
    [snapshot, messages, busy, loadError, refresh, retryLoad, flash, dismiss, run],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp debe usarse dentro de AppProvider');
  return context;
}
