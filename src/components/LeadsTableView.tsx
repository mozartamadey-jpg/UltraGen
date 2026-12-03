import { Download, Search } from 'lucide-react';
import {
  PIPELINE_STATUS_LABELS,
  SEGMENT_LABELS,
  WEBSITE_STATUS_LABELS,
} from '../lib/leadLogic';
import type { CompactStats, LeadRecord, PipelineStatus } from '../types/leadgen';

interface LeadsTableViewProps {
  leads: LeadRecord[];
  stats: CompactStats | null;
  loading: boolean;
  statusFilter: string;
  onStatusFilterChange: (next: string) => void;
  searchQuery: string;
  onSearchQueryChange: (next: string) => void;
  onSelectLead: (lead: LeadRecord) => void;
  onExportJson: () => Promise<void>;
  exporting: boolean;
  exportMessage: string | null;
  onNavigateAddLead: () => void;
}

const STATUS_TABS = [
  { id: 'ALL', label: 'Все' },
  { id: 'PASSED', label: 'Прошли отбор' },
  { id: 'SKIPPED', label: 'Отсеяно' },
  { id: 'NEW', label: 'Новые' },
  { id: 'SENT', label: 'Отправлены' },
];

function getStatusTextColor(status: PipelineStatus): string {
  if (status === 'PASSED') return 'text-emerald-700 font-medium';
  if (status === 'SENT') return 'text-blue-700 font-medium';
  if (status === 'NEW') return 'text-slate-700 font-medium';
  return 'text-rose-700';
}

function getWebsiteTextColor(ws: string): string {
  if (ws === 'OUTDATED_WEBSITE' || ws === 'BROKEN_WEBSITE') return 'text-amber-700';
  if (ws === 'GOOD_WEBSITE') return 'text-slate-500';
  if (ws.startsWith('TECH_')) return 'text-rose-700';
  return 'text-slate-700';
}

export function LeadsTableView({
  leads,
  stats,
  loading,
  statusFilter,
  onStatusFilterChange,
  searchQuery,
  onSearchQueryChange,
  onSelectLead,
  onExportJson,
  exporting,
  exportMessage,
  onNavigateAddLead,
}: LeadsTableViewProps) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 bg-white rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs text-slate-500">Всего в SQLite</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {stats ? stats.total : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500">Уникальных карточек</div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Прошли префильтр</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {stats ? stats.passed : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            A: {stats?.by_segment.NO_SITE_SOCIALS ?? 0} · B: {stats?.by_segment.OUTDATED_SITE ?? 0} · C:{' '}
            {stats?.by_segment.NEW_BUSINESS ?? 0}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Отсеяно на Этапе 1</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-rose-700">
            {stats ? stats.skipped_total : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500 truncate">
            Сети: {stats?.skipped_by_reason.SKIP_CHAIN ?? 0} · Хороший сайт:{' '}
            {stats?.skipped_by_reason.SKIP_GOOD_SITE ?? 0}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Активных ключей кэша</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {stats ? stats.cached_keys : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500">TTL 60 дн. · Good site 90 дн.</div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div
            role="tablist"
            aria-label="Фильтр по статусу воронки"
            className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto"
          >
            {STATUS_TABS.map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onStatusFilterChange(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2.5">
            <div className="relative flex-1 md:w-64">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <label htmlFor="leads-search-input" className="sr-only">
                Поиск по названию, домену или телефону
              </label>
              <input
                id="leads-search-input"
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                placeholder="Название, домен, телефон..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={onExportJson}
              disabled={exporting}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{exporting ? 'Экспорт...' : 'Экспорт JSON'}</span>
            </button>
          </div>
        </div>

        {exportMessage && (
          <div
            role="status"
            className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs text-slate-700 font-mono"
          >
            {exportMessage}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-3 pl-4 pr-3">Компания</th>
                <th className="py-3 px-3">Статус воронки</th>
                <th className="py-3 px-3">Сайт / классификация</th>
                <th className="py-3 px-3">Контакты</th>
                <th className="py-3 px-3 text-right">Рейтинг / отз.</th>
                <th className="py-3 px-3 text-right">Балл</th>
                <th className="py-3 pl-3 pr-4">Сегмент и триггер</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {loading && !stats ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx} className="h-12">
                    <td colSpan={7} className="px-4 py-3">
                      <div className="h-4 bg-slate-100 rounded animate-pulse w-full" />
                    </td>
                  </tr>
                ))
              ) : leads.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center">
                    <p className="text-sm font-medium text-slate-900">Записей по текущему фильтру нет</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Сбросьте параметры поиска или добавьте новую компанию для проверки кэша и дедупликации.
                    </p>
                    <div className="mt-4 flex items-center justify-center gap-3">
                      {(statusFilter !== 'ALL' || searchQuery) && (
                        <button
                          type="button"
                          onClick={() => {
                            onStatusFilterChange('ALL');
                            onSearchQueryChange('');
                          }}
                          className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                        >
                          Сбросить фильтры
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onNavigateAddLead}
                        className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
                      >
                        Добавить компанию
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                leads.map((lead) => (
                  <tr
                    key={lead.id}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3 pl-4 pr-3 align-top">
                      <button
                        type="button"
                        onClick={() => onSelectLead(lead)}
                        className="text-left group focus-visible:outline-2 focus-visible:outline-blue-600 rounded"
                      >
                        <div className="font-medium text-slate-900 group-hover:text-blue-700 transition-colors">
                          {lead.name}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {lead.city} · {lead.source}
                          {lead.branch_count > 1 ? ` · ${lead.branch_count} фил.` : ''}
                        </div>
                      </button>
                    </td>
                    <td className="py-3 px-3 align-top whitespace-nowrap">
                      <div className={`text-xs ${getStatusTextColor(lead.pipeline_status)}`}>
                        {PIPELINE_STATUS_LABELS[lead.pipeline_status]}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400 mt-0.5">
                        {lead.pipeline_status}
                      </div>
                    </td>
                    <td className="py-3 px-3 align-top">
                      <div className={`text-xs font-medium ${getWebsiteTextColor(lead.website_status)}`}>
                        {WEBSITE_STATUS_LABELS[lead.website_status]}
                      </div>
                      <div className="font-mono text-xs text-slate-500 mt-0.5 truncate max-w-[180px]">
                        {lead.domain || '—'}
                      </div>
                    </td>
                    <td className="py-3 px-3 align-top">
                      <div className="font-mono tabular-nums text-xs text-slate-800 whitespace-nowrap">
                        {lead.normalized_phone || '—'}
                      </div>
                      <div className="font-mono text-xs text-slate-500 mt-0.5 truncate max-w-[160px]">
                        {lead.social_handle || 'Нет мессенджера'}
                      </div>
                    </td>
                    <td className="py-3 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="text-xs font-medium text-slate-900">
                        {lead.rating !== null ? lead.rating.toFixed(1) : '—'}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">{lead.reviews_count} отз.</div>
                    </td>
                    <td className="py-3 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                      <div
                        className={`text-xs font-semibold ${
                          lead.score >= 15
                            ? 'text-emerald-700'
                            : lead.score >= 11
                            ? 'text-blue-700'
                            : 'text-slate-600'
                        }`}
                      >
                        {lead.score}/20
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {lead.score >= 15 ? 'Тир A' : lead.score >= 11 ? 'Тир B' : 'Тир C'}
                      </div>
                    </td>
                    <td className="py-3 pl-3 pr-4 align-top max-w-[260px]">
                      <div className="text-xs font-medium text-slate-800">
                        {lead.segment ? SEGMENT_LABELS[lead.segment] : 'Отсеян'}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 line-clamp-2">
                        {lead.skip_reason || lead.trigger_summary || '—'}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
