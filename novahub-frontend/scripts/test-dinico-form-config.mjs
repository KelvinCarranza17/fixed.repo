// La calibración no se confunde con los valores de fábrica cuando el servidor no contesta.
import assert from 'node:assert/strict';
import { resolveFormConfig } from '../src/app/components/ventas/dinico/formConfig.ts';

const saved = { receiptAdjust: { date: { x: -13.5, y: 13.7 } } };
const local = { offsetYMm: -2.5 };
const down = async () => { throw new Error('sin conexión'); };

assert.deepEqual(await resolveFormConfig(async () => saved, () => local), { values: saved, source: 'server' });
assert.deepEqual(await resolveFormConfig(async () => null, () => local), { values: local, source: 'server' });
assert.deepEqual(await resolveFormConfig(async () => null, () => null), { values: null, source: 'server' });
assert.deepEqual(await resolveFormConfig(down, () => saved), { values: saved, source: 'local' });
// Sin servidor y sin copia en el equipo no hay con qué imprimir.
await assert.rejects(resolveFormConfig(down, () => null), /sin conexión/);

console.log('Calibración de formularios: OK');
