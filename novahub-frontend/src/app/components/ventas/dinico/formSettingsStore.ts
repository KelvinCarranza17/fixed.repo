import { api } from '../../../services/api';

/**
 * Los ajustes de impresión viven en el servidor (por empresa) y en el navegador como copia.
 * Así no se pierden al cambiar de equipo, limpiar el navegador ni al publicar una versión nueva.
 */
const safeKey = (key: string) => key.replace(/[^A-Za-z0-9:_.\-]/g, '_').slice(0, 80);
const timers = new Map<string, ReturnType<typeof setTimeout>>();
/** Lo que se está guardando: leerlo del servidor mientras tanto devolvería la versión anterior. */
const pending = new Map<string, unknown>();

export function saveRemoteSetting(rawKey: string, values: unknown, onError?: () => void) {
  const key = safeKey(rawKey);
  clearTimeout(timers.get(key));
  pending.set(key, values);
  timers.set(key, setTimeout(() => {
    timers.delete(key);
    void api.put(`/dinico-form-settings/${encodeURIComponent(key)}`, { values })
      .catch(() => onError?.())
      .finally(() => { if (pending.get(key) === values) pending.delete(key); });
  }, 600));
}

/** Como `loadRemoteSetting`, pero deja saber que la consulta falló (lanza) en vez de decir que no hay ajustes. */
export async function fetchRemoteSetting<T = Record<string, unknown>>(rawKey: string): Promise<T | null> {
  const key = safeKey(rawKey);
  if (pending.has(key)) return pending.get(key) as T;
  const result = await api.get<{ found: boolean; values: T | null }>(`/dinico-form-settings/${encodeURIComponent(key)}`);
  return result?.found ? result.values : null;
}

export async function loadRemoteSetting<T = Record<string, unknown>>(rawKey: string): Promise<T | null> {
  try { return await fetchRemoteSetting<T>(rawKey); } catch { return null; }
}
