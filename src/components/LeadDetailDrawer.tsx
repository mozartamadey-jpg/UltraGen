import { ExternalLink, X } from 'lucide-react';
import {
  PIPELINE_STATUS_LABELS,
  SEGMENT_LABELS,
  WEBSITE_STATUS_LABELS,
  isSafeExternalUrl,
} from '../lib/leadLogic';
import type {
  CacheEntry,
  LeadRecord,
  OutreachLogRecord,
  PipelineStatus,
  SiteAuditRecord,
} from '../types/leadgen';

interface LeadDetailDrawerProps {
  lead: LeadRecord | null;
  cacheKeys: CacheEntry[];
  audits: SiteAuditRecord[];
  outreach: OutreachLogRecord[];
  loading: boolean;
  onClose: () => void;
  onUpdateStatus: (leadId: number, status: PipelineStatus) => Promise<void>;
  updatingStatus: boolean;
}

const QUICK_STATUS_OPTIONS: PipelineStatus[] = [
  'PASSED',
  'SENT',
  'SKIP_GOOD_SITE',
  'SKIP_DEAD',
  'SKIP_CHAIN',
  'SKIP_NO_CONTACT',
];

function formatIsoShort(iso: string | null): string {
  if (!iso) return '—';
  return iso.slice(0, 10);
}

export function LeadDetailDrawer({
  lead,
  cacheKeys,
  audits,
  outreach,
  loading,
  onClose,
  onUpdateStatus,
  updatingStatus,
}: LeadDetailDrawerProps) {
  if (!lead) return null;

  const safeWebsite = isSafeExternalUrl(lead.website_raw);
  const safeVk = isSafeExternalUrl(lead.vk_url);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Карточка компании ${lead.name}`}
      className="fixed inset-0 z-40 flex justify-end"
    >
      <div className="fixed inset-0 bg-slate-900/25" onClick={onClose} aria-hidden="true" />
      <div className="relative z-50 w-full max-w-lg bg-white h-full border-l border-slate-200 flex flex-col overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-200">
          <div className="min-w-0">
            <p className="text-xs text-slate-500">
              {lead.city} · {lead.niche} · {lead.source}
            </p>
            <h2 className="mt-1 text-lg font-bold text-slate-900 truncate">{lead.name}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть карточку компании"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-md focus-visible:outline-2 focus-visible:outline-blue-600 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Решение воронки и сегмент</h3>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Статус воронки</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {PIPELINE_STATUS_LABELS[lead.pipeline_status]}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Статус сайта</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {WEBSITE_STATUS_LABELS[lead.website_status]}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Сегмент</dt>
                <dd className="mt-0.5 text-slate-800">
                  {lead.segment ? SEGMENT_LABELS[lead.segment] : 'Не сегментирован'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Скоринг (Этап 4)</dt>
                <dd className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900">
                  {lead.score}/20 · {lead.score >= 15 ? 'Тир A' : lead.score >= 11 ? 'Тир B' : 'Тир C'}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-slate-500">Триггер / причина отсева</dt>
                <dd className="mt-0.5 text-slate-700">
                  {lead.skip_reason ? `${lead.skip_reason}` : lead.trigger_summary || '—'}
                </dd>
              </div>
            </dl>

            <div className="pt-2">
              <label htmlFor="drawer-status-select" className="block text-xs text-slate-500 mb-1.5">
                Изменить статус вручную (обновит TTL в кэше)
              </label>
              <select
                id="drawer-status-select"
                value={lead.pipeline_status}
                disabled={updatingStatus}
                onChange={(e) => onUpdateStatus(lead.id, e.target.value as PipelineStatus)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {QUICK_STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {PIPELINE_STATUS_LABELS[st]} ({st})
                  </option>
                ))}
              </select>
            </div>
          </section>

          <section className="border-t border-slate-200 pt-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Нормализованные ключи и контакты</h3>
            <dl className="grid grid-cols-1 gap-2.5 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Норм. название</dt>
                <dd className="font-mono text-xs text-slate-900 text-right">{lead.normalized_name}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Филиалов в городе</dt>
                <dd className="font-mono tabular-nums text-slate-900">{lead.branch_count}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Телефон</dt>
                <dd className="font-mono tabular-nums text-slate-900">
                  {lead.normalized_phone || lead.raw_phone || '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Ключ соцсети</dt>
                <dd className="font-mono text-xs text-slate-900">{lead.social_handle || '—'}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Telegram / WhatsApp</dt>
                <dd className="font-mono text-xs text-slate-900 text-right">
                  {[lead.telegram, lead.whatsapp].filter(Boolean).join(' · ') || '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-4 items-center">
                <dt className="text-slate-500">Сайт / ссылка</dt>
                <dd className="text-right truncate max-w-[260px]">
                  {safeWebsite ? (
                    <a
                      href={safeWebsite}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-xs text-blue-700 hover:underline"
                    >
                      <span className="truncate">{lead.domain || safeWebsite}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="text-slate-400">Не указан</span>
                  )}
                </dd>
              </div>
              {safeVk && (
                <div className="flex justify-between gap-4 items-center">
                  <dt className="text-slate-500">ВКонтакте</dt>
                  <dd className="text-right truncate max-w-[260px]">
                    <a
                      href={safeVk}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-xs text-blue-700 hover:underline"
                    >
                      <span className="truncate">{safeVk}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                    </a>
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Рейтинг и отзывы</dt>
                <dd className="font-mono tabular-nums text-slate-900">
                  {lead.rating !== null ? lead.rating.toFixed(1) : '—'} · {lead.reviews_count} отз.
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Первый / последний отзыв</dt>
                <dd className="font-mono tabular-nums text-xs text-slate-700">
                  {formatIsoShort(lead.first_review_date)} / {formatIsoShort(lead.last_review_date)}
                </dd>
              </div>
            </dl>
          </section>

          <section className="border-t border-slate-200 pt-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              История аудита сайта ({audits.length})
            </h3>
            {loading ? (
              <p className="text-xs text-slate-500">Загрузка проверок сайта...</p>
            ) : audits.length === 0 ? (
              <p className="text-xs text-slate-500">
                Аудит сайта ещё не выполнялся (или компания использует только соцсети).
              </p>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {audits.map((audit) => {
                  let reasonText = audit.tech_error || '';
                  if (audit.details_json) {
                    try {
                      const parsed = JSON.parse(audit.details_json) as { reasons?: string[] };
                      if (parsed.reasons?.length) reasonText = parsed.reasons.join('; ');
                    } catch {
                      // ignore malformed JSON
                    }
                  }
                  return (
                    <div key={audit.id} className="px-3.5 py-2.5 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-900">
                          {WEBSITE_STATUS_LABELS[audit.website_status]}
                        </span>
                        <span className="font-mono tabular-nums text-slate-600">
                          балл {audit.outdated_score} · {formatIsoShort(audit.audited_at)}
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        HTTP {audit.http_status ?? '—'} · {audit.has_https ? 'HTTPS' : 'HTTP'}
                        {audit.ttfb_ms !== null ? ` · ${audit.ttfb_ms} мс` : ''}
                        {audit.cms_or_builder ? ` · ${audit.cms_or_builder}` : ''}
                      </div>
                      {reasonText && <div className="text-slate-600">{reasonText}</div>}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="border-t border-slate-200 pt-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Журнал касаний · outreach_log ({outreach.length})
            </h3>
            {loading ? (
              <p className="text-xs text-slate-500">Загрузка журнала...</p>
            ) : outreach.length === 0 ? (
              <p className="text-xs text-slate-500">Касания по этой компании ещё не фиксировались.</p>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {outreach.map((item) => (
                  <div key={item.id} className="px-3.5 py-2.5 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-blue-700">
                        {item.channel} · {item.status}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {formatIsoShort(item.sent_at)}
                      </span>
                    </div>
                    {item.message_text && <div className="text-slate-600">{item.message_text}</div>}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="border-t border-slate-200 pt-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Активные ключи в SQLite-кэше ({cacheKeys.length})
            </h3>
            {loading ? (
              <p className="text-xs text-slate-500">Загрузка ключей кэша...</p>
            ) : cacheKeys.length === 0 ? (
              <p className="text-xs text-slate-500">Ключи кэша для этой записи не найдены.</p>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {cacheKeys.map((entry) => (
                  <div key={entry.id} className="px-3.5 py-2.5 text-xs flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-mono text-slate-900 truncate">{entry.cache_key}</div>
                      <div className="text-slate-500 mt-0.5">
                        {entry.key_type} · статус {entry.entity_status}
                      </div>
                    </div>
                    <div className="font-mono tabular-nums text-slate-600 shrink-0 text-right">
                      до {formatIsoShort(entry.expires_at)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
