// El backend y la base de datos rellenan con este par antiguo a las empresas que
// nunca eligieron colores. No es una elección del usuario: aplicarlo pintaba la
// app de otro verde hasta que se recuperaba la identidad NovaHub.
const LEGACY_PRIMARY = '#10b981';
const LEGACY_ACCENTS = ['#064e3b', '#0f172a'];

export function isLegacyDefaultPalette(primary?: string | null, accent?: string | null): boolean {
  return String(primary || '').toLowerCase() === LEGACY_PRIMARY
    && LEGACY_ACCENTS.includes(String(accent || '').toLowerCase());
}

/** Quita el par antiguo (y sus derivados) para que apliquen los colores NovaHub. */
export function withoutLegacyDefaults<T extends { primary?: string; accent?: string }>(colors: T): Partial<T> {
  if (!isLegacyDefaultPalette(colors.primary, colors.accent)) return colors;
  const rest: Record<string, unknown> = { ...colors };
  for (const key of ['primary', 'primaryForeground', 'accent', 'accentForeground', 'sidebarPrimary', 'sidebarAccent']) {
    delete rest[key];
  }
  return rest as Partial<T>;
}
