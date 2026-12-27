import { useState, useEffect } from 'react';
import { useTenantQuery } from '../../hooks/useTenantQuery';
import {
  LifeBuoy, Plus, Search, X, Send, Clock, CheckCircle2,
  Loader2, MessageSquareText, ImagePlus, Eye,
  ChevronRight, Bug, HelpCircle, Settings, Zap
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Card, CardContent } from '../ui/card';
import { Badge } from '../ui/badge';
import { toast } from '@/app/services/toast';
import {
  MAX_EVIDENCE_FILES,
  soporteTecnicoService,
  validateEvidenceFile,
} from '../../services/soporte-tecnico.service';
import { cn } from '../ui/utils';
import { useAuth } from '../../contexts/AuthContext';
import { useNotificationDomainRefresh } from '../../hooks/useNotificationDomainRefresh';
import { KpiSummaryNotice } from '../ui/KpiSummaryNotice';
import { ModuleSubnavigation } from '../ui/ModuleSubnavigation';
import { SalesKpiCard } from '../ventas/SalesKpiCard';

const CATEGORIES = [
  { id: 'ALL', label: 'Todos', icon: LifeBuoy },
  { id: 'BUG', label: 'Error / Bug', icon: Bug },
  { id: 'HELP', label: 'Ayuda General', icon: HelpCircle },
  { id: 'CONFIG', label: 'Configuración', icon: Settings },
  { id: 'FEATURE', label: 'Solicitud', icon: Zap },
  { id: 'GENERAL', label: 'General', icon: MessageSquareText },
];

const PRIORITY_OPTIONS = [
  { id: 'LOW', label: 'Baja', color: 'bg-blue-500/10 text-blue-500 border-blue-500/20' },
  { id: 'MEDIUM', label: 'Media', color: 'bg-amber-500/10 text-amber-500 border-amber-500/20' },
  { id: 'HIGH', label: 'Alta', color: 'bg-orange-500/10 text-orange-500 border-orange-500/20' },
  { id: 'URGENT', label: 'Urgente', color: 'bg-rose-500/10 text-rose-500 border-rose-500/20' },
];

const STATUS_MAP: Record<string, { label: string; color: string; icon: any }> = {
  OPEN: { label: 'Abierto', color: 'bg-blue-500/10 text-blue-500 border-blue-500/20', icon: Clock },
  IN_PROGRESS: { label: 'En Progreso', color: 'bg-amber-500/10 text-amber-500 border-amber-500/20', icon: Loader2 },
  RESOLVED: { label: 'Resuelto', color: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20', icon: CheckCircle2 },
  CLOSED: { label: 'Cerrado', color: 'bg-muted/50 text-muted-foreground border-border/50', icon: X },
};

interface SoporteTecnicoViewProps {
  activeSubModule?: string;
  isSidebarCollapsed?: boolean;
  onSubModuleChange?: (module: string) => void;
}

export function SoporteTecnicoView({ activeSubModule, onSubModuleChange, isSidebarCollapsed}: SoporteTecnicoViewProps) {
  const { canPerform } = useAuth();
  const canViewSupport = canPerform('SUPPORT_TECH', 'view');
  const canCreateSupport = canPerform('SUPPORT_TECH', 'create');
  const ticketsQuery = useTenantQuery<any[]>(['technical-support', 'my-tickets'], signal => soporteTecnicoService.getMyTickets(signal), { enabled: canViewSupport });
  const tickets = Array.isArray(ticketsQuery.data) ? ticketsQuery.data : [];
  const loading = ticketsQuery.isLoading || ticketsQuery.isFetching;
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState(activeSubModule || 'ALL');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    subject: '', description: '', category: 'BUG', priority: 'MEDIUM',
    evidenceFiles: [] as File[],
  });

  useNotificationDomainRefresh({
    module: 'soporte-tecnico',
    subModules: ['tickets'],
    onRefresh: () => { void ticketsQuery.refetch(); },
  });

  useEffect(() => {
    if (!activeSubModule) return;
    if (!CATEGORIES.some((category) => category.id === activeSubModule)) {
      setActiveCategory('ALL');
      onSubModuleChange?.('ALL');
      return;
    }
    if (activeSubModule !== activeCategory) {
      setActiveCategory(activeSubModule);
    }
  }, [activeSubModule, activeCategory, onSubModuleChange]);

  const handleCategoryChange = (id: string) => {
    setActiveCategory(id);
    if (onSubModuleChange) {
      onSubModuleChange(id);
    }
  };

  const handleCreate = async () => {
    if (!canCreateSupport) return;
    if (!form.subject.trim() || !form.description.trim()) { toast.error('Completa asunto y descripción'); return; }
    try {
      setSaving(true);
      toast.loading('Enviando ticket...', { id: 'create-ticket' });
      const createdTicket = await soporteTecnicoService.create(form);
      await ticketsQuery.refetch();
      toast.success(
        createdTicket.number ? `Ticket ${createdTicket.number} enviado correctamente` : 'Ticket enviado correctamente',
        { id: 'create-ticket' },
      );
      setShowCreateModal(false);
      setForm({ subject: '', description: '', category: 'BUG', priority: 'MEDIUM', evidenceFiles: [] });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Error al enviar el ticket';
      toast.error(message, { id: 'create-ticket' });
    }
    finally { setSaving(false); }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (form.evidenceFiles.length + files.length > MAX_EVIDENCE_FILES) {
      toast.error(`Máximo ${MAX_EVIDENCE_FILES} imágenes por ticket`);
      return;
    }
    try {
      files.forEach(validateEvidenceFile);
      setForm(current => ({ ...current, evidenceFiles: [...current.evidenceFiles, ...files] }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'El archivo seleccionado no es válido');
    }
  };

  const removeFile = (idx: number) => {
    setForm({ ...form, evidenceFiles: form.evidenceFiles.filter((_, i) => i !== idx) });
  };

  const filtered = tickets.filter(t => {
    const matchSearch = t.subject?.toLowerCase().includes(search.toLowerCase()) || t.number?.toLowerCase().includes(search.toLowerCase());
    const matchCategory = activeCategory === 'ALL' || t.category === activeCategory;
    return matchSearch && matchCategory;
  });
  const kpiRows = ticketsQuery.isLoading || ticketsQuery.isFetching || ticketsQuery.isError ? [] : filtered;

  const getPriorityBadge = (priority: string) => {
    const p = PRIORITY_OPTIONS.find(o => o.id === priority) || PRIORITY_OPTIONS[1];
    return <Badge variant="outline" className={cn("text-[9px] font-black uppercase tracking-widest", p.color)}>{p.label}</Badge>;
  };

  return (
    <div className="mx-auto w-full max-w-[1700px] space-y-6 p-4 animate-in fade-in duration-500 sm:p-6 md:px-10 md:pb-10 md:pt-4">
      <div className="flex justify-end">
        {canCreateSupport && <Button data-testid="support-tech-new-ticket" onClick={() => setShowCreateModal(true)} className="h-10 shrink-0 gap-2 rounded-xl border border-primary/20 bg-primary px-4 text-[10px] font-black uppercase tracking-widest !text-primary-foreground shadow-lg shadow-primary/20 hover:bg-primary/90">
          <Plus className="size-4" /> Nuevo Ticket
        </Button>}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Total', value: kpiRows.length, icon: LifeBuoy },
          { label: 'Abiertos', value: kpiRows.filter(t => t.status === 'OPEN').length, icon: Clock },
          { label: 'En Progreso', value: kpiRows.filter(t => t.status === 'IN_PROGRESS').length, icon: Loader2 },
          { label: 'Resueltos', value: kpiRows.filter(t => t.status === 'RESOLVED').length, icon: CheckCircle2 },
        ].map(s => (
          <SalesKpiCard key={s.label} title={s.label} value={loading || ticketsQuery.isError ? '—' : s.value} icon={s.icon} />
        ))}
      </div>
      <KpiSummaryNotice loading={loading} error={ticketsQuery.isError} />

      {/* Search & Filters */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative w-full flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input placeholder="Buscar por asunto o número..." value={search} onChange={(e) => setSearch(e.target.value)} className="h-10 !pl-9 text-sm" />
        </div>
        <ModuleSubnavigation
          items={CATEGORIES.map((category) => ({ id: category.id, label: category.label, icon: <category.icon className="size-4" /> }))}
          value={activeCategory}
          onValueChange={handleCategoryChange}
          isSidebarCollapsed={isSidebarCollapsed}
          ariaLabel="Categorías de Soporte Técnico"
          className="mb-0 md:w-auto md:max-w-[65%]"
        />
      </div>

      {/* Tickets List */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4">{[1,2,3].map(i => <div key={i} className="h-16 rounded-lg bg-muted animate-pulse border border-border/40" />)}</div>
      ) : filtered.length > 0 ? (
        <div className="space-y-3">
          {filtered.map((ticket, idx) => {
            const statusInfo = STATUS_MAP[ticket.status] || STATUS_MAP.OPEN;
            const StatusIcon = statusInfo.icon;
            const catInfo = CATEGORIES.find(c => c.id === ticket.category);
            const CatIcon = catInfo?.icon || LifeBuoy;
            return (
              <motion.div key={ticket.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: idx * 0.03 }}>
                <Card className="group overflow-hidden rounded-lg border-border/60 hover:border-primary/40 transition-colors cursor-pointer" onClick={() => setSelectedTicket(ticket)}>
                  <CardContent className="!p-3 flex flex-col lg:flex-row lg:items-center gap-3">
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <div className="p-2 rounded-lg bg-primary/10 shrink-0"><CatIcon className="size-4 text-primary" /></div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground/50">{ticket.number}</span>
                          <Badge variant="outline" className={cn("text-[9px] font-black uppercase tracking-widest", statusInfo.color)}><StatusIcon className="size-3 mr-1" />{statusInfo.label}</Badge>
                          {getPriorityBadge(ticket.priority)}
                        </div>
                        <p className="mt-0.5 break-words text-sm font-semibold group-hover:text-primary transition-colors">{ticket.subject}</p>
                        <p className="text-xs text-muted-foreground truncate">{ticket.description}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      {(ticket.evidenceUrl1 || ticket.evidenceUrl2) && <Badge variant="outline" className="text-[9px] font-bold gap-1"><ImagePlus className="size-3" />{[ticket.evidenceUrl1, ticket.evidenceUrl2].filter(Boolean).length} img</Badge>}
                      {ticket.adminResponse && <Badge className="bg-emerald-500/10 text-emerald-500 border-emerald-500/20 text-[9px] font-bold gap-1"><CheckCircle2 className="size-3" />Respondido</Badge>}
                      <span className="text-[10px] text-muted-foreground">{new Date(ticket.createdAt).toLocaleDateString()}</span>
                      <ChevronRight className="size-4 text-muted-foreground/40 group-hover:text-primary" />
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center rounded-lg border px-4 py-10 text-center">
          <LifeBuoy className="size-10 mb-3 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">No hay tickets</p>
          {canCreateSupport && <Button variant="outline" onClick={() => setShowCreateModal(true)} className="mt-4 h-9 rounded-lg text-[10px] font-black uppercase tracking-widest"><Plus className="size-4 mr-2" /> Crear Ticket</Button>}
        </div>
      )}

      {/* Detail Modal */}
      <AnimatePresence>
        {selectedTicket && (
          <div className="nh-modal-root fixed inset-0 z-[100] flex items-center justify-center p-4 overflow-y-auto">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSelectedTicket(null)} className="nh-modal-backdrop absolute inset-0 bg-black/60 backdrop-blur-sm" />
            <motion.div role="dialog" aria-modal="true" aria-labelledby="support-ticket-detail-title" initial={{ opacity: 0, scale: 0.95, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: 20 }} className="nh-modal-surface relative my-4 max-h-[calc(100dvh-2rem)] w-full min-w-0 max-w-2xl overflow-y-auto rounded-[32px] border border-border/40 bg-background p-4 shadow-2xl sm:my-8 sm:max-h-[90vh] sm:p-8">
              <div className="nh-modal-header mb-6 flex min-w-0 items-start justify-between gap-3 border-b border-border/50 pb-4">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="p-3 bg-primary/10 rounded-2xl"><Eye className="size-6 text-primary" /></div>
                  <div className="min-w-0">
                    <h2 id="support-ticket-detail-title" className="break-words text-xl font-black tracking-tighter uppercase italic leading-none sm:text-2xl">{selectedTicket.number}</h2>
                    <p className="text-xs text-muted-foreground font-bold uppercase tracking-widest mt-1">Detalle del Ticket</p>
                  </div>
                </div>
                <button type="button" onClick={() => setSelectedTicket(null)} className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground" aria-label="Cerrar detalle del ticket" title="Cerrar"><X className="size-6" /></button>
              </div>
              <div className="space-y-4">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant="outline" className={cn("font-black uppercase text-[10px]", STATUS_MAP[selectedTicket.status]?.color)}>{STATUS_MAP[selectedTicket.status]?.label}</Badge>
                  {getPriorityBadge(selectedTicket.priority)}
                  <Badge variant="outline" className="text-[10px] font-bold">{selectedTicket.category}</Badge>
                </div>
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-1">Asunto</p>
                  <p className="font-bold text-lg">{selectedTicket.subject}</p>
                </div>
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-1">Descripción</p>
                  <p className="text-sm text-muted-foreground whitespace-pre-wrap bg-muted/20 p-4 rounded-2xl border border-border/30">{selectedTicket.description}</p>
                </div>
                {(selectedTicket.evidenceUrl1 || selectedTicket.evidenceUrl2) && (
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">Evidencia</p>
                    <div className="flex flex-wrap gap-3">
                      {[selectedTicket.evidenceUrl1, selectedTicket.evidenceUrl2].filter(Boolean).map((url: string, i: number) => (
                        <a key={i} href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt={`Evidencia ${i+1}`} className="h-32 rounded-xl border border-border/50 object-cover hover:scale-105 transition-transform shadow-sm" /></a>
                      ))}
                    </div>
                  </div>
                )}
                {selectedTicket.adminResponse && (
                  <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-2xl p-5">
                    <p className="text-[10px] font-black uppercase tracking-widest text-emerald-600 mb-2 flex items-center gap-2"><CheckCircle2 className="size-4" /> Respuesta de Nova</p>
                    <p className="text-sm whitespace-pre-wrap">{selectedTicket.adminResponse}</p>
                    {selectedTicket.respondedBy && <p className="text-[10px] text-muted-foreground mt-3">Respondido por {selectedTicket.respondedBy} • {selectedTicket.respondedAt ? new Date(selectedTicket.respondedAt).toLocaleString() : ''}</p>}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-muted-foreground pt-4 border-t border-border/30">
                  <span>Creado: {new Date(selectedTicket.createdAt).toLocaleString()}</span>
                  <span>Por: {selectedTicket.createdByName}</span>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Create Modal */}
      <AnimatePresence>
        {showCreateModal && (
          <div className="nh-modal-root fixed inset-0 z-[100] flex items-center justify-center p-4 overflow-y-auto">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setShowCreateModal(false)} className="nh-modal-backdrop absolute inset-0 bg-black/60 backdrop-blur-sm" />
            <motion.div role="dialog" aria-modal="true" aria-labelledby="support-ticket-create-title" initial={{ opacity: 0, scale: 0.95, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: 20 }} className="nh-modal-surface relative w-full max-w-lg bg-background rounded-[32px] overflow-hidden shadow-2xl border border-border/40 p-8 my-8">
              <div className="nh-modal-header flex items-center justify-between mb-8 border-b border-border/50 pb-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 bg-primary/10 rounded-2xl"><Send className="size-6 text-primary" /></div>
                  <div>
                    <h2 id="support-ticket-create-title" className="text-2xl font-black tracking-tighter uppercase italic leading-none">Nuevo Ticket</h2>
                    <p className="text-xs text-muted-foreground font-bold uppercase tracking-widest mt-1">Soporte Técnico Nova</p>
                  </div>
                </div>
                <button type="button" onClick={() => setShowCreateModal(false)} className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground" aria-label="Cerrar nuevo ticket" title="Cerrar"><X className="size-6" /></button>
              </div>
              <div className="space-y-5">
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground ml-1">Asunto</label>
                  <Input data-testid="support-tech-subject" placeholder="Ej: Error al generar factura PDF" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className="h-12 rounded-2xl font-bold bg-muted/30 border-transparent focus:bg-background shadow-none" />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground ml-1">Descripción</label>
                  <textarea data-testid="support-tech-description" placeholder="Describe el problema con detalle..." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full min-h-[120px] p-4 rounded-2xl font-bold bg-muted/30 border-transparent focus:bg-background resize-none text-sm outline-none" />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground ml-1">Categoría</label>
                  <div className="flex flex-wrap gap-2">
                    {CATEGORIES.filter(c => c.id !== 'ALL').map(cat => (
                      <button key={cat.id} onClick={() => setForm({ ...form, category: cat.id })} className={cn("h-8 px-3 rounded-lg text-[10px] font-black uppercase tracking-wide transition-all border flex items-center gap-1.5 justify-center whitespace-nowrap", form.category === cat.id ? "bg-primary text-primary-foreground border-primary shadow-lg shadow-primary/20" : "bg-muted/30 text-muted-foreground border-transparent hover:bg-muted/50")}><cat.icon className="size-3.5" />{cat.label}</button>
                    ))}
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground ml-1">Prioridad</label>
                  <div className="grid grid-cols-4 gap-2">
                    {PRIORITY_OPTIONS.map(p => (
                      <button key={p.id} onClick={() => setForm({ ...form, priority: p.id })} className={cn("h-8 px-2 rounded-lg text-[10px] font-black uppercase tracking-wide transition-all border", form.priority === p.id ? "bg-primary text-primary-foreground border-primary shadow-lg shadow-primary/20" : "bg-muted/30 text-muted-foreground border-transparent hover:bg-muted/50")}>{p.label}</button>
                    ))}
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground ml-1">Evidencia (máx. 2 imágenes)</label>
                  <div className="flex gap-3">
                    {form.evidenceFiles.map((file, i) => (
                      <div key={i} className="relative group">
                        <img src={URL.createObjectURL(file)} alt={`Ev ${i+1}`} className="h-24 w-24 rounded-xl object-cover border border-border/50" />
                        <button onClick={() => removeFile(i)} className="absolute -top-2 -right-2 size-6 rounded-full bg-rose-700 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"><X className="size-3" /></button>
                      </div>
                    ))}
                    {form.evidenceFiles.length < 2 && (
                      <div className="relative group">
                        <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple onChange={handleFileChange} className="absolute inset-0 opacity-0 cursor-pointer z-10" />
                        <div className="h-24 w-24 border-2 border-dashed rounded-xl flex flex-col items-center justify-center border-border/60 group-hover:border-primary/40 group-hover:bg-primary/5">
                          <ImagePlus className="size-6 text-muted-foreground/40 group-hover:text-primary" />
                          <span className="text-[8px] font-bold text-muted-foreground mt-1">Agregar</span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                <div className="nh-modal-footer mt-4 flex justify-end border-t border-border/50 pt-4">
                <Button data-testid="support-tech-submit" onClick={handleCreate} disabled={saving || !form.subject.trim() || !form.description.trim()} className="h-10 w-full gap-2 rounded-xl bg-primary px-6 text-[10px] font-black uppercase tracking-widest text-primary-foreground hover:bg-primary/90 disabled:opacity-50 sm:w-auto">
                  {saving ? <Loader2 className="size-5 animate-spin" /> : <><Send className="size-4" />Enviar Ticket</>}
                </Button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
