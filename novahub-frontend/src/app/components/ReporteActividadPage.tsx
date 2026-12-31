import { useMemo, useState } from 'react';
import { Activity, ClipboardList, FilePlus2, FileSpreadsheet, FileText, Pencil, RefreshCw, Trash2, X } from 'lucide-react';
import { Table } from '@/app/components/ui/table';
import { toast } from '@/app/services/toast';
import { useAuth } from '../contexts/AuthContext';
import { useTenantQuery } from '../hooks/useTenantQuery';
import { useStoredPageSize } from '../hooks/useStoredPageSize';
import { PageSizeSelect } from './ui/PageSizeSelect';
import { auditService, type AuditLog, type AuditLogQuery } from '../services/audit.service';
import { auditActorName, auditChanges, auditOutcome, auditWhat } from '../utils/auditHumanize';
import { formatQuantityNumber } from '../utils/currency';
import { addCivilDays, formatInstant, todayIso } from '../utils/dateFormat';
import { generateFastGlobalReportPDF, getPdfDesignSettings } from '../utils/pdfGenerator';
import { previewPdfFile } from '../utils/filePreview';
import { createReportWorkbook } from '../utils/reportWorkbook';
import { auditModuleLabel } from './AuditoriaPage';
import { SalesKpiCard } from './ventas/SalesKpiCard';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Combobox } from './ui/Combobox';
import { Input } from './ui/input';
import { cn } from './ui/utils';

type Period = 'today' | 'yesterday' | 'week' | 'range';
type Kind = 'create' | 'update' | 'delete' | 'load' | 'session';
const PERIODS: Array<[Period, string]> = [['today', 'Hoy'], ['yesterday', 'Ayer'], ['week', 'Últimos 7 días'], ['range', 'Elegir fechas']];
const KIND_LABELS: Record<Kind, string> = { create: 'Creó', update: 'Editó', delete: 'Eliminó o anuló', load: 'Cargó datos', session: 'Entró o salió' };
const SESSION_ACTIONS = new Set(['LOGIN', 'LOGOUT', 'LOGIN_FAILED', 'SESSION_TAKEOVER']);
const MAX_PAGES = 50;
const PDF_NAME = 'Reporte actividades usuario.pdf';
const TIME_ZONE = 'America/Managua';
const FIELD = 'flex min-w-0 flex-col gap-1.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground';
const CONTROL = 'h-10 w-full font-normal normal-case';
const HEAD = 'bg-muted/30 text-left text-[11px] font-bold uppercase tracking-wide text-muted-foreground';
const LEAD_FIELDS: Record<string, string> = {
  company: 'Empresa', contactName: 'Contacto', contactRole: 'Cargo', phone: 'Teléfono', email: 'Correo', country: 'País', businessLine: 'Línea de negocio',
  industry: 'Giro', website: 'Sitio o red social', source: 'Origen', stage: 'Etapa', estimatedValue: 'Valor estimado', currency: 'Moneda',
  probability: 'Probabilidad', nextAction: 'Siguiente paso', nextActionAt: 'Fecha del siguiente paso', expectedCloseDate: 'Cierre estimado',
  strategy: 'Estrategia', comments: 'Comentarios', ownerUserId: 'Responsable',
};

type Rec = Record<string, unknown>;
const asRec = (value: unknown): Rec => (value && typeof value === 'object' && !Array.isArray(value) ? value as Rec : {});
const when = (log: AuditLog) => formatInstant(log.createdAt, log.timeZone || TIME_ZONE);
const userKey = (log: AuditLog) => log.userId || log.actorEmail || log.actorName || '';

/** Peticiones que la aplicación hace sola (marcar entrada, cerrar sesión, avisos): no son trabajo de la persona. */
function isAutomatic(log: AuditLog) {
  const metadata = asRec(log.metadata);
  if (!metadata.fallback) return false;
  return /performance\/attendance\/auto-entry|\/auth\/|\/notifications|presence|heartbeat/i.test(String(metadata.path || log.description || ''));
}

/** Los leads no tienen evento propio en la bitácora: se reconocen por la ruta de la petición. */
function leadEntry(log: AuditLog) {
  const metadata = asRec(log.metadata);
  const path = String(metadata.path || log.endpoint || log.description || '');
  if (!/sales\/leads/i.test(path)) return null;
  const method = String(metadata.method || '').toUpperCase();
  const company = String(asRec(log.afterData).company || asRec(metadata.submittedData).company || log.entityLabel || '').trim() || '—';
  if (/bulk/i.test(path)) {
    const result = asRec(log.afterData);
    const totals = [result.created && `${result.created} nuevos`, result.updated && `${result.updated} actualizados`].filter(Boolean).join(', ');
    return { company, kind: 'load' as const, what: `cargó leads desde Excel${totals ? ` (${totals})` : ''}` };
  }
  if (method === 'DELETE') return { company, kind: 'delete' as const, what: `eliminó el lead ${company}` };
  if (/activit/i.test(path)) return { company, kind: 'update' as const, what: `agregó un seguimiento a ${company}` };
  if (/stage/i.test(path)) return { company, kind: 'update' as const, what: `cambió la etapa de ${company}` };
  if (method === 'POST' && /sales\/leads\/?$/i.test(path)) return { company, kind: 'create' as const, what: `registró el lead ${company}` };
  return { company, kind: 'update' as const, what: `editó el lead ${company}` };
}

function kindOf(log: AuditLog, what: string): Kind {
  const action = String(log.action).toUpperCase();
  if (SESSION_ACTIONS.has(action)) return 'session';
  const lead = leadEntry(log);
  if (lead) return lead.kind;
  if (action.startsWith('IMPORT')) return 'load';
  if (/DELETE|ARCHIVE|CANCEL|VOID|DEACTIVAT/.test(action)) return 'delete';
  return what.startsWith('creó') ? 'create' : 'update';
}

/** Cada dato que se guardó, cambió o cargó en la acción. */
function dataOf(log: AuditLog): string[] {
  if (SESSION_ACTIONS.has(String(log.action).toUpperCase())) return [];
  const loaded = asRec(asRec(log.metadata).submittedData).leads;
  if (Array.isArray(loaded)) {
    return loaded.map((item) => {
      const lead = asRec(item);
      return [lead.company, lead.contactName, lead.phone].filter(Boolean).join(' · ') || 'Lead sin nombre';
    });
  }
  const changes = auditChanges(log);
  if (!changes.rows.length) return changes.note ? [changes.note] : [];
  return changes.rows.map((row) => {
    const label = leadEntry(log) ? LEAD_FIELDS[row.key] || row.label : row.label;
    return changes.mode === 'compare' ? `${label}: ${row.before} → ${row.after}` : `${label}: ${row.after}`;
  });
}

async function loadLogs(query: AuditLogQuery, signal?: AbortSignal) {
  const first = await auditService.list({ ...query, page: 1, pageSize: 100 }, signal);
  const items = [...first.items];
  for (let page = 2; page <= Math.min(first.totalPages, MAX_PAGES); page += 1) {
    items.push(...(await auditService.list({ ...query, page, pageSize: 100 }, signal)).items);
  }
  return { items, total: first.total };
}

function toEntry(log: AuditLog) {
  const lead = leadEntry(log);
  const what = lead ? lead.what : auditWhat(log, auditModuleLabel(log.module));
  const data = dataOf(log);
  const moduleName = lead ? 'Leads y red' : auditModuleLabel(log.module);
  const name = auditActorName(log);
  return {
    log, what, data, moduleName, name, key: userKey(log), kind: kindOf(log, what), ok: auditOutcome(log.result) === 'success',
  };
}
type Entry = ReturnType<typeof toEntry>;

/** Una fila por usuario, a partir de entradas ordenadas de la más reciente a la más antigua. */
function summarize(entries: Entry[]) {
  const users = new Map<string, { key: string; name: string; first: AuditLog; last: AuditLog; actions: number; modules: Map<string, number> }>();
  for (const entry of entries) {
    const user = users.get(entry.key) ?? { key: entry.key, name: entry.name, first: entry.log, last: entry.log, actions: 0, modules: new Map<string, number>() };
    user.first = entry.log;
    if (entry.kind !== 'session' && entry.ok) {
      user.actions += 1;
      user.modules.set(entry.moduleName, (user.modules.get(entry.moduleName) || 0) + 1);
    }
    users.set(entry.key, user);
  }
  return [...users.values()]
    .sort((left, right) => right.actions - left.actions || left.name.localeCompare(right.name, 'es'))
    .map((user) => ({ ...user, worked: [...user.modules.entries()].sort((left, right) => right[1] - left[1]).map(([label, total]) => `${label} (${total})`).join(', ') }));
}

function DataList({ items }: { items: string[] }) {
  const [open, setOpen] = useState(false);
  if (!items.length) return <span className="text-muted-foreground">—</span>;
  return (
    <div className="min-w-0 space-y-0.5">
      {(open ? items : items.slice(0, 4)).map((item, index) => <p key={index} className="whitespace-pre-line break-words">{item}</p>)}
      {items.length > 4 && <button type="button" onClick={() => setOpen((value) => !value)} className="text-xs font-bold text-primary underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring">{open ? 'Ver menos' : `Ver ${items.length - 4} más`}</button>}
    </div>
  );
}

export function ReporteActividadPage() {
  const { user } = useAuth();
  const today = todayIso(TIME_ZONE);
  const yesterday = addCivilDays(today, -1);
  const [period, setPeriod] = useState<Period>('today');
  const [range, setRange] = useState({ from: today, to: today });
  const [selected, setSelected] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [kindFilter, setKindFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useStoredPageSize('audit.activity-report');
  const canExport = Boolean(user?.isPlatformAdmin || user?.isTenantAdmin || user?.managerMode || user?.permissions?.some((permission) => permission.module.toUpperCase() === 'AUDIT_LOGS' && permission.canExport));

  const dates = period === 'today' ? { dateFrom: today, dateTo: today }
    : period === 'yesterday' ? { dateFrom: yesterday, dateTo: yesterday }
      : period === 'week' ? { dateFrom: addCivilDays(today, -6), dateTo: today }
        : { dateFrom: range.from, dateTo: range.to };

  const logsQuery = useTenantQuery(['activity-report', dates], (signal) => loadLogs(dates, signal), { enabled: Boolean(user), staleTime: 30_000 });
  const entries = useMemo(() => (logsQuery.data?.items || [])
    .filter((log) => userKey(log) && !isAutomatic(log))
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .map(toEntry), [logsQuery.data]);
  const userOptions = useMemo(() => [...new Map(entries.map((entry) => [entry.key, entry.name])).entries()].map(([value, label]) => ({ value, label })).sort((left, right) => left.label.localeCompare(right.label, 'es')), [entries]);
  const moduleOptions = useMemo(() => [...new Set(entries.map((entry) => entry.moduleName))].sort((left, right) => left.localeCompare(right, 'es')).map((name) => ({ value: name, label: name })), [entries]);

  const visible = entries.filter((entry) => (!selected || entry.key === selected) && (!moduleFilter || entry.moduleName === moduleFilter) && (!kindFilter || entry.kind === kindFilter));
  const users = summarize(visible);
  const truncated = Boolean(logsQuery.data && logsQuery.data.total > logsQuery.data.items.length);
  const count = (...kinds: Kind[]) => formatQuantityNumber(visible.filter((entry) => entry.ok && kinds.includes(entry.kind)).length);
  const pages = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(page, pages);
  const rows = visible.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const periodLabel = dates.dateFrom === dates.dateTo ? dates.dateFrom : `${dates.dateFrom} a ${dates.dateTo}`;
  const userName = userOptions.find((option) => option.value === selected)?.label;
  const hasFilters = Boolean(selected || moduleFilter || kindFilter || period !== 'today');
  const filterBy = (apply: () => void) => { apply(); setPage(1); };
  const clearFilters = () => filterBy(() => { setSelected(''); setModuleFilter(''); setKindFilter(''); setPeriod('today'); setRange({ from: today, to: today }); });

  const exportReport = async (format: 'pdf' | 'xlsx') => {
    if (!canExport || !visible.length) return;
    const detailRows = visible.map((entry) => ({
      'Fecha y hora': when(entry.log),
      Usuario: entry.name,
      Módulo: entry.moduleName,
      'Qué hizo': entry.what,
      Datos: entry.data.join('\n') || '—',
      Resultado: entry.ok ? 'Correcto' : 'No completado',
    }));
    try {
      const fileName = `novahub-reporte-actividad-${periodLabel.replace(/ /g, '-')}`;
      if (format === 'xlsx') {
        const summaryRows = users.map((item) => ({ Usuario: item.name, 'Primera actividad': when(item.first), 'Última actividad': when(item.last), Acciones: item.actions, 'En qué trabajó': item.worked || '—' }));
        createReportWorkbook({
          fileName: `${fileName}.xlsx`,
          sheets: [{ name: 'Resumen', rows: summaryRows }, { name: 'Detalle', rows: detailRows }],
          filters: { periodo: periodLabel, usuario: userName || 'Todos', modulo: moduleFilter || 'Todos' },
        });
      } else {
        const { blob } = await generateFastGlobalReportPDF({
          targetKey: 'auditoria.logs',
          title: `Actividad de ${userName || 'todo el equipo'} · ${periodLabel}`,
          format: 'letter',
          tenantName: user?.tenantName || 'Mi Empresa',
          settings: await getPdfDesignSettings('auditoria.logs'),
          rows: detailRows,
          // «Datos» lleva el texto largo: se le da casi la mitad de la hoja y los elementos van seguidos.
          columns: ([['Fecha y hora', 14], ['Usuario', 12], ['Módulo', 11], ['Qué hizo', 18], ['Datos', 45]] as const).map(([header, width]) => ({ header, width, value: (row: (typeof detailRows)[number]) => (header === 'Datos' ? row.Datos.replace(/\n/g, '; ') : row[header]) })),
          fileName: PDF_NAME,
          save: false,
        });
        previewPdfFile(blob, PDF_NAME);
      }
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'No se pudo exportar el reporte.');
    }
  };

  return (
    <div className="min-w-0 max-w-full overflow-x-hidden p-4 sm:p-6 md:p-10">
      <div className="mx-auto min-w-0 max-w-[1700px] space-y-6">
        <header className="min-w-0">
          <div className="flex min-w-0 items-start gap-3">
            <div className="mt-1 flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary"><ClipboardList className="size-6" /></div>
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">Seguimiento del equipo</p>
              <h1 className="nh-module-title break-words text-foreground">Reporte de actividad</h1>
              <p className="mt-1 max-w-3xl text-sm text-muted-foreground">Qué creó, cambió, cargó o eliminó cada usuario, y a qué hora.</p>
            </div>
          </div>
        </header>

        <Card>
          <CardContent className="space-y-4 p-4">
            <div className="flex min-w-0 flex-wrap items-end gap-2">
              {PERIODS.map(([value, label]) => <Button key={value} variant={period === value ? 'default' : 'outline'} aria-pressed={period === value} onClick={() => filterBy(() => setPeriod(value))}>{label}</Button>)}
              {hasFilters && period !== 'range' && <Button variant="ghost" onClick={clearFilters}><X className="size-4" />Limpiar</Button>}
            </div>
            {period === 'range' && <div className="flex min-w-0 flex-wrap items-end gap-3">
              <div className={cn(FIELD, 'w-56')}>Desde<Input type="date" value={range.from} max={range.to} onChange={(event) => filterBy(() => setRange((value) => ({ ...value, from: event.target.value || today })))} /></div>
              <div className={cn(FIELD, 'w-56')}>Hasta<Input type="date" value={range.to} min={range.from} onChange={(event) => filterBy(() => setRange((value) => ({ ...value, to: event.target.value || today })))} /></div>
              <Button variant="outline" onClick={clearFilters}><X className="size-4" />Limpiar</Button>
            </div>}
            <div className="flex min-w-0 flex-col gap-3 xl:flex-row xl:items-end">
              <div className="grid min-w-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
                <div className={FIELD}>Usuario
                  <Combobox ariaLabel="Usuario" className={CONTROL} value={selected} onChange={(value) => filterBy(() => setSelected(value))} options={[{ value: '', label: 'Todos los usuarios' }, ...userOptions]} placeholder="Todos los usuarios" searchPlaceholder="Escribe un nombre..." emptyMessage="No hay usuarios con ese nombre." />
                </div>
                <div className={FIELD}>Módulo
                  <Combobox ariaLabel="Módulo" className={CONTROL} value={moduleFilter} onChange={(value) => filterBy(() => setModuleFilter(value))} options={[{ value: '', label: 'Todos los módulos' }, ...moduleOptions]} placeholder="Todos los módulos" searchPlaceholder="Escribe un módulo..." emptyMessage="No hay módulos con ese nombre." />
                </div>
                <div className={FIELD}>Qué hizo
                  <Combobox ariaLabel="Qué hizo" className={CONTROL} value={kindFilter} onChange={(value) => filterBy(() => setKindFilter(value))} options={[{ value: '', label: 'Todo' }, ...Object.entries(KIND_LABELS).map(([value, label]) => ({ value, label }))]} placeholder="Todo" searchPlaceholder="Escribe una acción..." emptyMessage="No hay acciones con ese nombre." />
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <Button variant="outline" className="h-10" onClick={() => void logsQuery.refetch()} disabled={logsQuery.isFetching}>
                  <RefreshCw className={cn('size-4', logsQuery.isFetching && 'animate-spin')} />Actualizar
                </Button>
                {canExport && <>
                  <Button variant="outline" className="h-10" onClick={() => void exportReport('xlsx')} disabled={!visible.length}><FileSpreadsheet className="size-4 text-primary" />Excel</Button>
                  <Button variant="outline" className="h-10" onClick={() => void exportReport('pdf')} disabled={!visible.length}><FileText className="size-4 text-primary" />PDF</Button>
                </>}
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SalesKpiCard title="Acciones" value={count('create', 'update', 'delete', 'load')} icon={Activity} sub="Sin contar inicios de sesión" />
          <SalesKpiCard title="Creó o cargó" value={count('create', 'load')} icon={FilePlus2} />
          <SalesKpiCard title="Editó" value={count('update')} icon={Pencil} />
          <SalesKpiCard title="Eliminó o anuló" value={count('delete')} icon={Trash2} />
        </div>

        {truncated && <p className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-3 text-sm text-foreground">Hay demasiados registros para este periodo: se muestran los {formatQuantityNumber(logsQuery.data!.items.length)} más recientes. Elige menos días.</p>}
        {logsQuery.error && <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">No se pudo cargar el reporte: {logsQuery.error.message}</p>}

        <Card className="min-w-0 overflow-hidden">
          <CardHeader>
            <CardTitle className="text-lg font-black">Resumen del equipo</CardTitle>
            <CardDescription>{logsQuery.isLoading ? 'Cargando actividad...' : `${formatQuantityNumber(users.length)} usuario(s) con actividad · ${periodLabel}`}</CardDescription>
          </CardHeader>
          <CardContent className="min-w-0 p-0">
            <div className="max-h-[320px] overflow-auto border-t border-border/60">
              <Table bare responsiveCards={false} copyableCells={false} className="w-full min-w-[720px] text-sm">
                <thead className={HEAD}><tr><th className="p-3">Usuario</th><th className="p-3">Primera actividad</th><th className="p-3">Última actividad</th><th className="p-3">Acciones</th><th className="p-3">En qué trabajó</th></tr></thead>
                <tbody>
                  {users.map((item) => (
                    <tr key={item.key} className={cn('border-t border-border/50 align-top', item.key === selected && 'bg-primary/10')}>
                      <td className="p-3"><button type="button" onClick={() => filterBy(() => setSelected(item.key))} className="text-left font-semibold text-primary underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring">{item.name}</button></td>
                      <td className="p-3">{when(item.first)}</td>
                      <td className="p-3">{when(item.last)}</td>
                      <td className="p-3 font-bold tabular-nums">{formatQuantityNumber(item.actions)}</td>
                      <td className="p-3 text-muted-foreground">{item.worked || 'Solo entró o salió'}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0 overflow-hidden">
          <CardHeader>
            <CardTitle className="text-lg font-black">Detalle de actividad</CardTitle>
            <CardDescription>{formatQuantityNumber(visible.length)} registro(s){userName ? ` de ${userName}` : ''}{moduleFilter ? ` en ${moduleFilter}` : ''}</CardDescription>
          </CardHeader>
          <CardContent className="min-w-0 p-0">
            <div className="overflow-x-auto border-t border-border/60">
              <Table bare responsiveCards={false} copyableCells={false} className="w-full min-w-[900px] text-sm">
                <thead className={HEAD}><tr><th className="p-3">Fecha y hora</th><th className="p-3">Usuario</th><th className="p-3">Módulo</th><th className="p-3">Qué hizo</th><th className="p-3">Datos</th></tr></thead>
                <tbody>
                  {rows.map((entry) => (
                    <tr key={entry.log.id} className="border-t border-border/50 align-top">
                      <td className="w-40 p-3">{when(entry.log)}</td>
                      <td className="w-36 p-3 font-semibold">{entry.name}</td>
                      <td className="w-32 p-3">{entry.moduleName}</td>
                      <td className="max-w-[280px] break-words p-3">{entry.what}{!entry.ok && <span className="text-destructive"> (no completado)</span>}</td>
                      <td className="max-w-[420px] p-3"><DataList items={entry.data} /></td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
            {!logsQuery.isLoading && !logsQuery.error && !visible.length && <p className="p-10 text-center text-sm text-muted-foreground">No hay actividad para los filtros elegidos.</p>}
            <div className="flex items-center justify-end gap-2 border-t border-border/60 p-3">
              <PageSizeSelect value={pageSize} onChange={(size) => { setPageSize(size); setPage(1); }} />
              <Button variant="outline" size="sm" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Anterior</Button>
              <span className="min-w-[80px] text-center text-xs font-semibold">{currentPage} / {pages}</span>
              <Button variant="outline" size="sm" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}>Siguiente</Button>
            </div>
          </CardContent>
        </Card>

        <p className="text-xs text-muted-foreground">El reporte muestra lo que cada persona creó, editó o eliminó y sus inicios de sesión. No incluye lo que solo consultó.</p>
      </div>
    </div>
  );
}
