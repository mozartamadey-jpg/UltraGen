import { useCallback, useEffect, useState } from 'react';
import { Globe, Play, RefreshCw, Search, ShieldAlert } from 'lucide-react';
import { PIPELINE_STATUS_LABELS, WEBSITE_STATUS_LABELS } from '../lib/leadLogic';
import type {
  AuditAnalyzeResult,
  AuditBatchSummary,
  AuditQueueItem,
  AuditSummaryCounts,
  LeadGenConfig,
  SiteAuditRecord,
} from '../types/leadgen';

interface AuditViewProps {
  config: LeadGenConfig | null;
  onAuditCompleted: () => Promise<void>;
}

interface SimulatorPreset {
  id: string;
  label: string;
  url: string;
  httpStatus: number;
  hasHttps: boolean;
  sslValid: boolean;
  ttfbMs: number;
  hasHorizontalScroll: boolean;
  html: string;
}

const SIMULATOR_PRESETS: SimulatorPreset[] = [
  {
    id: 'outdated_tilda',
    label: 'Tilda + HTTP + 2021',
    url: 'http://kuhni-ural-studio.tilda.ws',
    httpStatus: 200,
    hasHttps: false,
    sslValid: false,
    ttfbMs: 2850,
    hasHorizontalScroll: true,
    html: '<html><head><title>Кухни на заказ Екатеринбург</title></head><body><h1>Каталог кухонь</h1><footer>© 2018-2021 Кухни Урала</footer></body></html>',
  },
  {
    id: 'tech_403',
    label: 'HTTP 403 защита',
    url: 'https://kuhni-zashchita-ekb.ru',
    httpStatus: 403,
    hasHttps: true,
    sslValid: true,
    ttfbMs: 240,
    hasHorizontalScroll: false,
    html: '<html><body><h1>403 Forbidden</h1><p>Access denied by WAF</p></body></html>',
  },
  {
    id: 'tech_captcha',
    label: 'Яндекс Капча',
    url: 'https://mebel-ekb-shop.ru',
    httpStatus: 200,
    hasHttps: true,
    sslValid: true,
    ttfbMs: 390,
    hasHorizontalScroll: false,
    html: '<html><body><div class="smartcaptcha">Подтвердите, что вы не робот</div></body></html>',
  },
  {
    id: 'good_site',
    label: 'Хороший сайт (90д)',
    url: 'https://modern-kitchen-ekb.ru',
    httpStatus: 200,
    hasHttps: true,
    sslValid: true,
    ttfbMs: 310,
    hasHorizontalScroll: false,
    html: '<html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><main>Каталог и расчёт заявки</main><footer>© 2026 Modern Kitchen</footer></body></html>',
  },
];

function parseAuditReasons(detailsJson: string | null, techError: string | null): string {
  if (detailsJson) {
    try {
      const parsed = JSON.parse(detailsJson) as { reasons?: string[] };
      if (Array.isArray(parsed.reasons) && parsed.reasons.length > 0) {
        return parsed.reasons.join('; ');
      }
    } catch {
      // ignore malformed JSON
    }
  }
  return techError || '—';
}

function getStatusTextClass(status: string): string {
  if (status === 'OUTDATED_WEBSITE' || status === 'BROKEN_WEBSITE') return 'text-amber-700 font-medium';
  if (status === 'GOOD_WEBSITE') return 'text-emerald-700 font-medium';
  if (status.startsWith('TECH_')) return 'text-rose-700 font-medium';
  return 'text-slate-700';
}

export function AuditView({ config, onAuditCompleted }: AuditViewProps) {
  const [audits, setAudits] = useState<SiteAuditRecord[]>([]);
  const [queue, setQueue] = useState<AuditQueueItem[]>([]);
  const [summary, setSummary] = useState<AuditSummaryCounts | null>(null);
  const [loading, setLoading] = useState(true);
  const [runningBatch, setRunningBatch] = useState(false);
  const [runningDiscover, setRunningDiscover] = useState(false);
  const [runningLeadId, setRunningLeadId] = useState<number | null>(null);
  const [batchMessage, setBatchMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [simUrl, setSimUrl] = useState(SIMULATOR_PRESETS[0].url);
  const [simHttpStatus, setSimHttpStatus] = useState(String(SIMULATOR_PRESETS[0].httpStatus));
  const [simHasHttps, setSimHasHttps] = useState(SIMULATOR_PRESETS[0].hasHttps);
  const [simTtfb, setSimTtfb] = useState(String(SIMULATOR_PRESETS[0].ttfbMs));
  const [simOverflow, setSimOverflow] = useState(SIMULATOR_PRESETS[0].hasHorizontalScroll);
  const [simHtml, setSimHtml] = useState(SIMULATOR_PRESETS[0].html);
  const [simActivePreset, setSimActivePreset] = useState(SIMULATOR_PRESETS[0].id);
  const [simResult, setSimResult] = useState<AuditAnalyzeResult | null>(null);
  const [simLoading, setSimLoading] = useState(false);

  const loadAudits = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const resp = await fetch('/api/audits');
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Не удалось загрузить данные аудита');
      }
      setAudits(data.audits ?? []);
      setQueue(data.queue ?? []);
      setSummary(data.summary ?? null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка загрузки аудитов');
    } finally {
      setLoading(false);
    }
  }, []);

  const runSimulation = useCallback(
    async (payload: {
      url: string;
      httpStatus: number;
      hasHttps: boolean;
      sslValid: boolean;
      ttfbMs: number;
      hasHorizontalScroll: boolean;
      html: string;
    }) => {
      setSimLoading(true);
      try {
        const resp = await fetch('/api/audit/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: payload.url,
            http_status: payload.httpStatus,
            has_https: payload.hasHttps,
            ssl_valid: payload.sslValid,
            ttfb_ms: payload.ttfbMs,
            has_horizontal_scroll: payload.hasHorizontalScroll,
            html: payload.html,
            is_active_business: true,
          }),
        });
        const data = await resp.json();
        if (resp.ok) {
          setSimResult(data.result ?? null);
        }
      } finally {
        setSimLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadAudits();
    const first = SIMULATOR_PRESETS[0];
    void runSimulation({
      url: first.url,
      httpStatus: first.httpStatus,
      hasHttps: first.hasHttps,
      sslValid: first.sslValid,
      ttfbMs: first.ttfbMs,
      hasHorizontalScroll: first.hasHorizontalScroll,
      html: first.html,
    });
  }, [loadAudits, runSimulation]);

  async function handleRunBatch(leadId?: number) {
    setErrorMsg(null);
    setBatchMessage(null);
    if (leadId !== undefined) {
      setRunningLeadId(leadId);
    } else {
      setRunningBatch(true);
    }
    try {
      const resp = await fetch('/api/audit/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(leadId !== undefined ? { lead_id: leadId } : { limit: 10 }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Ошибка запуска аудита');
      }
      const s = data.summary as AuditBatchSummary;
      setBatchMessage(
        `Аудит завершён: проверено ${s.audited} · устаревших ${s.outdated} · битых ${s.broken} · хороших (кэш 90д) ${s.good_site_cached_90d} · тех. ошибок ${s.tech_errors}`
      );
      await loadAudits();
      await onAuditCompleted();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка выполнения аудита');
    } finally {
      setRunningBatch(false);
      setRunningLeadId(null);
    }
  }

  async function handleRunDiscover() {
    setErrorMsg(null);
    setBatchMessage(null);
    setRunningDiscover(true);
    try {
      const resp = await fetch('/api/audit/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limit: 15 }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Ошибка поиска других сайтов');
      }
      const s = data.summary as {
        checked: number;
        found_other_site: number;
        skipped_good_site: number;
        updated_outdated_site: number;
        confirmed_no_website: number;
      };
      setBatchMessage(
        `Поиск сайтов: проверено ${s.checked} · найдено других сайтов ${s.found_other_site} · отсеяно хороших ${s.skipped_good_site} · подтверждено без сайта ${s.confirmed_no_website}`
      );
      await loadAudits();
      await onAuditCompleted();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка поиска других сайтов');
    } finally {
      setRunningDiscover(false);
    }
  }

  function applyPreset(preset: SimulatorPreset) {
    setSimActivePreset(preset.id);
    setSimUrl(preset.url);
    setSimHttpStatus(String(preset.httpStatus));
    setSimHasHttps(preset.hasHttps);
    setSimTtfb(String(preset.ttfbMs));
    setSimOverflow(preset.hasHorizontalScroll);
    setSimHtml(preset.html);
    void runSimulation({
      url: preset.url,
      httpStatus: preset.httpStatus,
      hasHttps: preset.hasHttps,
      sslValid: preset.sslValid,
      ttfbMs: preset.ttfbMs,
      hasHorizontalScroll: preset.hasHorizontalScroll,
      html: preset.html,
    });
  }

  const threshold = config?.thresholds.outdated_score_threshold ?? 5;
  const goodTtl = config?.thresholds.good_site_cache_ttl_days ?? 90;

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div
          role="alert"
          className="px-4 py-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800"
        >
          {errorMsg}
        </div>
      )}

      {batchMessage && (
        <div
          role="status"
          className="px-4 py-3 rounded-lg bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <span className="font-mono tabular-nums text-slate-800">{batchMessage}</span>
          <button
            type="button"
            onClick={() => setBatchMessage(null)}
            className="text-slate-500 hover:text-slate-900 underline underline-offset-2"
          >
            Скрыть
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Проверено сайтов</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {summary ? summary.audited : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            В очереди: {summary ? summary.pending : '—'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Устаревшие / битые</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-amber-700">
            {summary ? summary.outdated + summary.broken : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Порог outdated_score ≥ {threshold}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Хорошие · кэш {goodTtl}д</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {summary ? summary.good_site : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500">Отсекаются как SKIP_GOOD_SITE</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Тех. ошибки / капча</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-rose-700">
            {summary ? summary.tech_errors : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500">Отдельно от NO_WEBSITE_CONFIRMED</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-bold text-slate-900">
                Очередь доменов на асинхронный HTTP-аудит ({queue.length})
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Проверяет HTTPS/SSL, конструкторы, viewport, копирайт и TTFB с анти-SSRF защитой.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => void handleRunDiscover()}
                disabled={runningDiscover || runningBatch}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Search className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{runningDiscover ? 'Поиск сайтов...' : 'Найти другие сайты'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleRunBatch()}
                disabled={runningBatch || runningDiscover || queue.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{runningBatch ? 'Аудит...' : 'Запустить аудит очереди'}</span>
              </button>
            </div>
          </div>

          {loading && !summary ? (
            <div className="p-6 text-xs text-slate-500">Загрузка очереди доменов...</div>
          ) : queue.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Нет доменов в очереди на аудит — все сайты уже оценены или отнесены к соцсетям.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                    <th className="py-2.5 px-4">Компания / домен</th>
                    <th className="py-2.5 px-3">Текущий статус</th>
                    <th className="py-2.5 px-4 text-right">Действие</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {queue.slice(0, 12).map((item) => {
                    const busy = runningLeadId === item.id;
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{item.name}</div>
                          <div className="font-mono text-[11px] text-slate-500 mt-0.5 truncate max-w-[260px]">
                            {item.domain || item.website_raw}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className={getStatusTextClass(item.website_status)}>
                            {WEBSITE_STATUS_LABELS[item.website_status]}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {PIPELINE_STATUS_LABELS[item.pipeline_status]}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => void handleRunBatch(item.id)}
                            disabled={runningBatch || busy}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${busy ? 'animate-spin' : ''}`}
                              aria-hidden="true"
                            />
                            <span>{busy ? 'Проверка...' : 'Проверить'}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Симулятор скоринга outdated_score
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Проверка многофакторных правил (+4 конструктор, +3 HTTP/SSL, +3 мобилка, +2 копирайт, +2 TTFB).
              </p>
            </div>
            <ShieldAlert className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
          </div>

          <div className="grid grid-cols-2 gap-2">
            {SIMULATOR_PRESETS.map((preset) => {
              const active = simActivePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className={`px-2.5 py-2 text-xs font-medium rounded-lg border text-left transition-colors whitespace-nowrap truncate ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void runSimulation({
                url: simUrl,
                httpStatus: Number(simHttpStatus) || 200,
                hasHttps: simHasHttps,
                sslValid: simHasHttps,
                ttfbMs: Number(simTtfb) || 0,
                hasHorizontalScroll: simOverflow,
                html: simHtml,
              });
            }}
          >
            <div>
              <label htmlFor="sim-url" className="block text-xs text-slate-600 mb-1">
                URL сайта
              </label>
              <input
                id="sim-url"
                type="text"
                value={simUrl}
                onChange={(e) => setSimUrl(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="sim-http" className="block text-xs text-slate-600 mb-1">
                  HTTP код
                </label>
                <input
                  id="sim-http"
                  type="number"
                  value={simHttpStatus}
                  onChange={(e) => setSimHttpStatus(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="sim-ttfb" className="block text-xs text-slate-600 mb-1">
                  TTFB (мс)
                </label>
                <input
                  id="sim-ttfb"
                  type="number"
                  value={simTtfb}
                  onChange={(e) => setSimTtfb(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={simHasHttps}
                  onChange={(e) => setSimHasHttps(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>HTTPS / валидный SSL</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={simOverflow}
                  onChange={(e) => setSimOverflow(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Скролл на 390×844</span>
              </label>
            </div>

            <div>
              <label htmlFor="sim-html" className="block text-xs text-slate-600 mb-1">
                Фрагмент HTML (head / footer)
              </label>
              <textarea
                id="sim-html"
                rows={3}
                value={simHtml}
                onChange={(e) => setSimHtml(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={simLoading}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-50"
            >
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{simLoading ? 'Расчёт...' : 'Рассчитать outdated_score'}</span>
            </button>
          </form>

          {simResult && (
            <div className="border-t border-slate-200 pt-4 space-y-2 text-xs">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-slate-500">Вердикт сайта</span>
                <span className={getStatusTextClass(simResult.website_status)}>
                  {WEBSITE_STATUS_LABELS[simResult.website_status]} ({simResult.website_status})
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-slate-500">Балл / кэш TTL</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {simResult.outdated_score} / порог {threshold} · TTL {simResult.cache_ttl_days} дн.
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-slate-500">Статус воронки</span>
                <span className="font-mono text-slate-800">{simResult.pipeline_status}</span>
              </div>
              <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-2.5 text-slate-700 leading-relaxed">
                {simResult.reasons.length > 0
                  ? simResult.reasons.join(' · ')
                  : 'Критических сигналов устарелости не обнаружено.'}
              </div>
            </div>
          )}
        </section>
      </div>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Журнал проверок сайтов · SQLite site_audits ({audits.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Все результаты CLI (python3 -m leadgen.cli audit) и веб-консоли сохраняются в единую таблицу.
            </p>
          </div>
        </div>

        {audits.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Проверок пока нет — запустите аудит очереди или CLI-команду audit.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                  <th className="py-2.5 px-4">Домен / компания</th>
                  <th className="py-2.5 px-3">Статус сайта</th>
                  <th className="py-2.5 px-3">HTTP / HTTPS</th>
                  <th className="py-2.5 px-3">Viewport</th>
                  <th className="py-2.5 px-3 text-right">TTFB</th>
                  <th className="py-2.5 px-3 text-right">Балл</th>
                  <th className="py-2.5 px-4">Причины / CMS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {audits.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-mono text-slate-900">{row.domain || '—'}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {row.lead_name || `Лид #${row.lead_id}`}
                        {row.lead_city ? ` · ${row.lead_city}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className={getStatusTextClass(row.website_status)}>
                        {WEBSITE_STATUS_LABELS[row.website_status]}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400 mt-0.5">
                        {row.audited_at.slice(0, 16).replace('T', ' ')}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-700">
                      {row.http_status ?? '—'} · {row.has_https ? 'HTTPS' : 'HTTP'}
                    </td>
                    <td className="py-3 px-3 text-slate-700">
                      {row.has_viewport === null ? '—' : row.has_viewport ? 'Да' : 'Нет (+3)'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {row.ttfb_ms !== null ? `${row.ttfb_ms} мс` : '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {row.outdated_score}
                    </td>
                    <td className="py-3 px-4 text-slate-600 max-w-[300px]">
                      <div className="truncate" title={parseAuditReasons(row.details_json, row.tech_error)}>
                        {row.cms_or_builder ? `[${row.cms_or_builder}] ` : ''}
                        {parseAuditReasons(row.details_json, row.tech_error)}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
