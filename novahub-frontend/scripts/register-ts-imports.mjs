// Las fuentes importan módulos TypeScript sin extensión (lo resuelve Vite); Node necesita esta ayuda.
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if (error?.code !== 'ERR_MODULE_NOT_FOUND' || !specifier.startsWith('.')) throw error;
      return nextResolve(`${specifier}.ts`, context);
    }
  },
  // Fuera de Vite no existe `import.meta.env`.
  load(url, context, nextLoad) {
    const loaded = nextLoad(url, context);
    if (!url.includes('/src/') || !url.endsWith('.ts')) return loaded;
    return { ...loaded, source: `import.meta.env ??= {};\n${loaded.source}` };
  },
});
