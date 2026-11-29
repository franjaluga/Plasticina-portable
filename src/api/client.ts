import type { PlasticinaApi } from '../types/api';

declare global {
  interface Window {
    plasticina: {
      call(method: string, payload?: unknown): Promise<unknown>;
    };
  }
}

export const api = new Proxy({} as PlasticinaApi, {
  get(_target, method: string) {
    return (payload?: unknown) => window.plasticina.call(method, payload);
  },
});
