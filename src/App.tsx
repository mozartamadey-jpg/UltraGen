import { useCallback, useEffect, useState } from 'react';
import { Menu, Play } from 'lucide-react';
import { ArchitectureView } from './components/ArchitectureView';
import { AuditView } from './components/AuditView';
import { CollectorsView } from './components/CollectorsView';
import { ConfigEditorView } from './components/ConfigEditorView';
import { DedupTesterView } from './components/DedupTesterView';
import { LeadDetailDrawer } from './components/LeadDetailDrawer';
import { LeadsTableView } from './components/LeadsTableView';
import { ScoringExportView } from './components/ScoringExportView';
import { Sidebar, type NavSection } from './components/Sidebar';
import type {
  CacheEntry,
  CompactStats,
  LeadGenConfig,
  LeadRecord,
  OutreachLogRecord,
  PipelineStatus,
  PrefilterSummary,
  SiteAuditRecord,
} from './types/leadgen';

const SECTION_TITLES: Record<NavSection, string> = {
  leads: 'База и кэш',
  collectors: 'Коллекторы',
  audits: 'Аудит сайтов',
  export: 'Скоринг и экспорт',
  tester: 'Проверка и ввод',
  config: 'Конфигурация',
  architecture: 'Каркас и CLI',
};

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('leads');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [leads, setLeads] = useState<LeadRecord[]>([]);
  const [stats, setStats] = useState<CompactStats | null>(null);
  const [pilot, setPilot] = useState<{ city: string; niche: string } | null>(null);
  const [migrations, setMigrations] = useState<
    Array<{ version: number; name: string; applied_at: string }>
  >([]);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedLead, setSelectedLead] = useState<LeadRecord | null>(null);
  const [selectedCacheKeys, setSelectedCacheKeys] = useState<CacheEntry[]>([]);
  const [selectedAudits, setSelectedAudits] = useState<SiteAuditRecord[]>([]);
  const [selectedOutreach, setSelectedOutreach] = useState<OutreachLogRecord[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [runningPrefilter, setRunningPrefilter] = useState(false);
  const [prefilterBanner, setPrefilterBanner] = useState<PrefilterSummary | null>(null);

  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const [config, setConfig] = useState<LeadGenConfig | null>(null);
  const [rawYaml, setRawYaml] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    setApiError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      const resp = await fetch(`/api/overview?${params.toString()}`);
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Не удалось загрузить данные из SQLite');
      }
      setLeads(data.leads ?? []);
      setStats(data.stats ?? null);
      setPilot(data.pilot ?? null);
      setMigrations(data.migrations ?? []);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Ошибка соединения с сервером');
    } finally {
      setLoadingOverview(false);
    }
  }, [statusFilter, searchQuery]);

  const loadConfig = useCallback(async () => {
    try {
      const resp = await fetch('/api/config');
      const data = await resp.json();
      if (resp.ok) {
        setConfig(data.config);
        setRawYaml(data.rawYaml || '');
      }
    } catch {
      // Handled gracefully if config temporarily unavailable
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  async function handleSelectLead(lead: LeadRecord) {
    setSelectedLead(lead);
    setSelectedCacheKeys([]);
    setSelectedAudits([]);
    setSelectedOutreach([]);
    setLoadingDetail(true);
    try {
      const resp = await fetch(`/api/leads/${lead.id}`);
      const data = await resp.json();
      if (resp.ok) {
        setSelectedLead(data.lead);
        setSelectedCacheKeys(data.cacheKeys ?? []);
        setSelectedAudits(data.audits ?? []);
        setSelectedOutreach(data.outreach ?? []);
      }
    } finally {
      setLoadingDetail(false);
    }
  }

  async function handleUpdateLeadStatus(leadId: number, nextStatus: PipelineStatus) {
    setUpdatingStatus(true);
    try {
      const resp = await fetch(`/api/leads/${leadId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pipeline_status: nextStatus }),
      });
      const data = await resp.json();
      if (resp.ok) {
        setSelectedLead(data.lead);
        setStats(data.stats);
        await loadOverview();
        const detailResp = await fetch(`/api/leads/${leadId}`);
        if (detailResp.ok) {
          const detailData = await detailResp.json();
          setSelectedCacheKeys(detailData.cacheKeys ?? []);
          setSelectedAudits(detailData.audits ?? []);
          setSelectedOutreach(detailData.outreach ?? []);
        }
      }
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function handleRunPrefilter() {
    setRunningPrefilter(true);
    setApiError(null);
    try {
      const resp = await fetch('/api/prefilter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Ошибка запуска префильтра');
      }
      setPrefilterBanner(data.summary);
      setStats(data.stats);
      await loadOverview();
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Ошибка запуска префильтра');
    } finally {
      setRunningPrefilter(false);
    }
  }

  async function handleExportJson() {
    setExporting(true);
    setExportMessage(null);
    try {
      const resp = await fetch('/api/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limit: config?.thresholds.export_default_limit ?? 20 }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Ошибка экспорта');
      }
      setExportMessage(
        `Выгружено ${data.exported} лидов в ${data.out_path} (Тир A: ${data.tiers?.A ?? 0}, B: ${data.tiers?.B ?? 0})`
      );
      const blob = new Blob([JSON.stringify(data.document ?? data.items, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'batch_ready.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportMessage(err instanceof Error ? err.message : 'Ошибка экспорта');
    } finally {
      setExporting(false);
    }
  }

  async function handleSaveConfig(next: LeadGenConfig) {
    setSavingConfig(true);
    try {
      const resp = await fetch('/api/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: next }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Ошибка сохранения конфигурации');
      }
      setConfig(data.config);
      setRawYaml(data.rawYaml || '');
      await loadOverview();
    } finally {
      setSavingConfig(false);
    }
  }

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        pilot={pilot}
        stats={stats}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Открыть навигацию"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-400 whitespace-nowrap">Этапы 1–4</span>
              <span className="text-slate-300" aria-hidden="true">
                /
              </span>
              <h1 className="font-semibold text-slate-900 truncate">
                {SECTION_TITLES[activeSection]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleRunPrefilter}
              disabled={runningPrefilter}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{runningPrefilter ? 'Выполнение...' : 'Запустить префильтр'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1320px] w-full mx-auto space-y-5">
          {apiError && (
            <div
              role="alert"
              className="px-4 py-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800"
            >
              {apiError}
            </div>
          )}

          {prefilterBanner && (
            <div
              role="status"
              className="px-4 py-3 rounded-lg bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div className="font-mono tabular-nums text-slate-800">
                Префильтр выполнен: total={prefilterBanner.total} · passed={prefilterBanner.passed} ·{' '}
                skipped=
                {Object.entries(prefilterBanner.skipped_by_reason)
                  .map(([k, v]) => `${k}:${v}`)
                  .join(', ') || '0'}
              </div>
              <button
                type="button"
                onClick={() => setPrefilterBanner(null)}
                className="text-slate-500 hover:text-slate-900 underline underline-offset-2"
              >
                Скрыть
              </button>
            </div>
          )}

          {activeSection === 'leads' && (
            <LeadsTableView
              leads={leads}
              stats={stats}
              loading={loadingOverview}
              statusFilter={statusFilter}
              onStatusFilterChange={setStatusFilter}
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              onSelectLead={handleSelectLead}
              onExportJson={handleExportJson}
              exporting={exporting}
              exportMessage={exportMessage}
              onNavigateAddLead={() => setActiveSection('tester')}
            />
          )}

          {activeSection === 'collectors' && (
            <CollectorsView config={config} onDataCollected={loadOverview} />
          )}

          {activeSection === 'audits' && (
            <AuditView config={config} onAuditCompleted={loadOverview} />
          )}

          {activeSection === 'export' && (
            <ScoringExportView config={config} onDataMutated={loadOverview} />
          )}

          {activeSection === 'tester' && (
            <DedupTesterView config={config} onLeadMutated={loadOverview} />
          )}

          {activeSection === 'config' && (
            <ConfigEditorView
              config={config}
              rawYaml={rawYaml}
              onSaveConfig={handleSaveConfig}
              saving={savingConfig}
            />
          )}

          {activeSection === 'architecture' && (
            <ArchitectureView migrations={migrations} />
          )}
        </main>
      </div>

      <LeadDetailDrawer
        lead={selectedLead}
        cacheKeys={selectedCacheKeys}
        audits={selectedAudits}
        outreach={selectedOutreach}
        loading={loadingDetail}
        onClose={() => setSelectedLead(null)}
        onUpdateStatus={handleUpdateLeadStatus}
        updatingStatus={updatingStatus}
      />
    </div>
  );
}
