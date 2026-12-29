/**
 * De dónde sale la calibración de un formulario. Un fallo al consultar el servidor no es lo mismo que
 * «la empresa no tiene ajustes»: confundirlos hacía imprimir con las posiciones de fábrica.
 */
export type ConfigSource = 'server' | 'local';

export async function resolveFormConfig<T>(
  fetchRemote: () => Promise<T | null>,
  readLocal: () => T | null,
): Promise<{ values: T | null; source: ConfigSource }> {
  try {
    const remote = await fetchRemote();
    // Con el servidor contestando, `null` solo significa que ni él ni este equipo tienen ajustes: valen los de fábrica.
    return { values: remote ?? readLocal(), source: 'server' };
  } catch (error) {
    const local = readLocal();
    if (local) return { values: local, source: 'local' };
    throw error;
  }
}
