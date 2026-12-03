import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Download, RefreshCw, Send } from 'lucide-react';
import { SEGMENT_LABELS, WEBSITE_STATUS_LABELS } from '../lib/leadLogic';
import { CHANNEL_LABELS } from '../lib/leadScorer';
import type {
  BatchExportDocument,
  LeadGenConfig,
  LeadTier,
  ScoredBatchItem,
} from '../types/leadgen';

interface ScoringExportViewProps {
  config: LeadGenConfig | null;
  onDataMutated: () => Promise<void>;
}

function getTierTextClass(tier: LeadTier): string {
  if (tier === 'A') return 'text-emerald-700 font-semibold';
  if (tier === 'B') return 'text-blue-700 font-semibold';
  return 'text-slate-600 font-medium';
}

export function ScoringExportView({ config, onDataMutated }: ScoringExportViewProps) {
  const [items, setItems] = useState<ScoredBatchItem[]>([]);
  const [batchDoc, setBatchDoc] = useState<BatchExportDocument | null>(null);
  const [passedCount, setPassedCount] = useState(0);
  const [avgScore, setAvgScore] = useState(0);
  const [tiers, setTiers] = useState<Record<LeadTier, number>>({ A: 0, B: 0, C: 0 });
  const [sentTotal, setSentTotal] = useState(0);

  const [segmentFilter, setSegmentFilter] = useState('ALL');
  const [minScore, setMinScore] = useState(0);
  const [limit, setLimit] = useState(config?.thresholds.export_default_limit ?? 20);
  const [excludeTech, setExcludeTech] = useState(false);

  const [loading, setLoading] = useState(true);
  const [rescoring, setRescoring] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [markingId, setMarkingId] = useState<number | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);

  const loadScoreSummary = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      params.set('min_score', String(minScore));
      params.set('limit', String(limit));
      if (segmentFilter !== 'ALL') params.set('segment', segmentFilter);
      if (excludeTech) params.set('exclude_tech', 'true');

      const resp = await fetch(`/api/score/summary?${params.toString()}`);
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Не удалось загрузить скоринг');
      }
      setItems(data.items ?? []);
      setBatchDoc(data.document ?? null);
      setPassedCount(Number(data.passed_scored ?? 0));
      setAvgScore(Number(data.avg_passed_score ?? 0));
      setTiers(data.tiers ?? { A: 0, B: 0, C: 0 });
      setSentTotal(Number(data.sent_total ?? 0));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка загрузки скоринга');
    } finally {
      setLoading(false);
    }
  }, [minScore, limit, segmentFilter, excludeTech]);

  useEffect(() => {
    void loadScoreSummary();
  }, [loadScoreSummary]);

  async function handleRecalculateScores() {
    setRescoring(true);
    setErrorMsg(null);
    setStatusBanner(null);
    try {
      const resp = await fetch('/api/score/run', { method: 'POST' });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Ошибка пересчёта');
      const s = data.summary;
      setStatusBanner(
        `Скоринг 0–20 обновлён: оценено ${s.scored_total} записей · PASSED ${s.passed_scored} · средний балл ${s.avg_passed_score}/20 (A:${s.tiers.A} B:${s.tiers.B} C:${s.tiers.C})`
      );
      await loadScoreSummary();
      await onDataMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка пересчёта скоринга');
    } finally {
      setRescoring(false);
    }
  }

  async function handleExportBatch() {
    setExporting(true);
    setErrorMsg(null);
    setStatusBanner(null);
    try {
      const resp = await fetch('/api/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          limit,
          min_score: minScore,
          segment: segmentFilter,
          exclude_tech: excludeTech,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Ошибка экспорта батча');

      const doc = data.document as BatchExportDocument;
      setBatchDoc(doc);
      setStatusBanner(
        `Сохранено ${data.exported} лидов в ${data.out_path} (Тир A: ${data.tiers?.A ?? 0}, B: ${data.tiers?.B ?? 0}, C: ${data.tiers?.C ?? 0})`
      );

      const blob = new Blob([JSON.stringify(doc, null, 2)], {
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
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка экспорта batch_ready.json');
    } finally {
      setExporting(false);
    }
  }

  async function handleMarkSent(item: ScoredBatchItem) {
    setMarkingId(item.id);
    setErrorMsg(null);
    setStatusBanner(null);
    try {
      const channel = item.recommended_channel !== 'none' ? item.recommended_channel : 'phone';
      const resp = await fetch('/api/outreach/mark-sent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lead_id: item.id,
          channel,
          message_text: item.outreach_hook,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Не удалось отметить отправку');
      setStatusBanner(
        `«${item.name}» отмечен как SENT (${CHANNEL_LABELS[channel] || channel}), записан в outreach_log и кэш на 60 дн.`
      );
      await loadScoreSummary();
      await onDataMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка записи в outreach_log');
    } finally {
      setMarkingId(null);
    }
  }

  async function handleCopyJson() {
    if (!batchDoc) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(batchDoc, null, 2));
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      setErrorMsg('Не удалось скопировать JSON в буфер обмена.');
    }
  }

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

      {statusBanner && (
        <div
          role="status"
          className="px-4 py-3 rounded-lg bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <span className="font-mono tabular-nums text-slate-800">{statusBanner}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-slate-500 hover:text-slate-900 underline underline-offset-2"
          >
            Скрыть
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">В батче / всего PASSED</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {items.length} <span className="text-sm font-normal text-slate-400">/ {passedCount}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">Ранжированы по шкале 0–20</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Тир A · горячие (15–20 б.)</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {tiers.A}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Тир B: {tiers.B} · Тир C: {tiers.C}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Средний балл PASSED</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-blue-700">
            {avgScore.toFixed(1)}
            <span className="text-sm font-normal text-slate-400"> / 20</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">Сайт · Канал · Отзывы · Ниша · Масштаб</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Отправлено (SENT)</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {sentTotal}
          </div>
          <div className="mt-1 text-xs text-slate-500">Исключены из повторного батча</div>
        </div>
      </div>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="inline-flex items-center gap-1.5 text-slate-600">
              <span>Сегмент:</span>
              <select
                aria-label="Фильтр сегмента батча"
                value={segmentFilter}
                onChange={(e) => setSegmentFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="ALL">Все сегменты</option>
                <option value="OUTDATED_SITE">Устаревший сайт</option>
                <option value="NO_SITE_SOCIALS">Без сайта (соцсети)</option>
                <option value="NEW_BUSINESS">Новый бизнес</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 text-slate-600">
              <span>Мин. балл:</span>
              <select
                aria-label="Минимальный балл скоринга"
                value={minScore}
                onChange={(e) => setMinScore(Number(e.target.value))}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value={0}>0+</option>
                <option value={11}>11+ (Тир B и выше)</option>
                <option value={15}>15+ (только Тир A)</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 text-slate-600">
              <span>Лимит:</span>
              <select
                aria-label="Лимит записей в батче"
                value={limit}
                onChange={(e) => setLimit(Number(e.target.value))}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={excludeTech}
                onChange={(e) => setExcludeTech(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Без TECH_*</span>
            </label>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleRecalculateScores()}
              disabled={rescoring}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${rescoring ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{rescoring ? 'Расчёт...' : 'Пересчитать 0–20'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleExportBatch()}
              disabled={exporting || items.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{exporting ? 'Экспорт...' : 'Экспорт batch_ready.json'}</span>
            </button>
          </div>
        </div>

        {loading && items.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">Загрузка ранжированного списка...</div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Нет лидов со статусом PASSED под выбранные фильтры.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                  <th className="py-2.5 px-4">Компания / сегмент</th>
                  <th className="py-2.5 px-3 text-right">Балл</th>
                  <th className="py-2.5 px-3">Раскладка (6·5·4·3·2)</th>
                  <th className="py-2.5 px-3">Канал и повод касания</th>
                  <th className="py-2.5 px-4 text-right">Статус</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {items.map((item) => {
                  const bd = item.score_breakdown;
                  const busy = markingId === item.id;
                  const contactValue =
                    item.contacts.telegram ||
                    item.contacts.whatsapp ||
                    item.contacts.vk ||
                    item.contacts.phone ||
                    '—';
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 align-top">
                        <div className="font-medium text-slate-900">{item.name}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {item.segment ? SEGMENT_LABELS[item.segment] : '—'} ·{' '}
                          {WEBSITE_STATUS_LABELS[item.website_status]}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                          {contactValue} · {item.metrics.rating?.toFixed(1) ?? '—'}★ ({item.metrics.reviews} отз.)
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top text-right whitespace-nowrap">
                        <div className="font-mono tabular-nums text-sm font-bold text-slate-900">
                          {item.score}
                          <span className="text-[11px] font-normal text-slate-400">/20</span>
                        </div>
                        <div className={`text-[11px] mt-0.5 ${getTierTextClass(item.tier)}`}>
                          Тир {item.tier}
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top font-mono tabular-nums text-[11px] text-slate-600 whitespace-nowrap">
                        <div>
                          Сайт {bd.website_trigger}/6 · Канал {bd.direct_channel}/5
                        </div>
                        <div className="mt-0.5">
                          Отз {bd.reviews_freshness}/4 · Ниша {bd.niche_city_priority}/3 · Масш {bd.local_scale}/2
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top max-w-[340px]">
                        <div className="font-medium text-slate-800">
                          {CHANNEL_LABELS[item.recommended_channel] || item.recommended_channel}
                        </div>
                        <div className="text-slate-600 mt-0.5 leading-relaxed">
                          {item.outreach_hook}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top text-right">
                        <button
                          type="button"
                          onClick={() => void handleMarkSent(item)}
                          disabled={busy}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          <Send className="w-3 h-3" aria-hidden="true" />
                          <span>{busy ? 'Запись...' : 'Отметить SENT'}</span>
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

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Компактный JSON-батч (leadgen/batch_ready.json)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Готовый входной файл для персонализации откликов: только отобранные поля, скоринг 0–20 и повод касания.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyJson()}
            disabled={!batchDoc}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {copiedJson ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                <span>Скопировано</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Копировать JSON</span>
              </>
            )}
          </button>
        </div>

        <pre className="p-5 bg-slate-50/70 text-[11px] font-mono text-slate-800 overflow-x-auto max-h-80 leading-relaxed">
          {batchDoc ? JSON.stringify(batchDoc, null, 2) : 'Нет данных для предпросмотра.'}
        </pre>
      </section>
    </div>
  );
}
