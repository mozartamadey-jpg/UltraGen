import { useEffect, useState, type FormEvent } from 'react';
import { Save } from 'lucide-react';
import type { LeadGenConfig } from '../types/leadgen';

interface ConfigEditorViewProps {
  config: LeadGenConfig | null;
  rawYaml: string;
  onSaveConfig: (next: LeadGenConfig) => Promise<void>;
  saving: boolean;
}

const WAVE_LABELS: Record<string, string> = {
  wave_1: 'Волна 1 (старт)',
  wave_2: 'Волна 2',
  wave_3: 'Волна 3',
  wave_4: 'Волна 4 (миллионники)',
};

const PRIORITY_LABELS: Record<string, string> = {
  priority_1: '1-я очередь · Товарные каталоги',
  priority_2: '2-я очередь · Строительство и техника',
  priority_3: '3-я очередь · Услуги и локальный бизнес',
};

function parseCsvLines(text: string): string[] {
  return text
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function ConfigEditorView({
  config,
  rawYaml,
  onSaveConfig,
  saving,
}: ConfigEditorViewProps) {
  const [draft, setDraft] = useState<LeadGenConfig | null>(config);
  const [viewMode, setViewMode] = useState<'form' | 'yaml'>('form');
  const [socialText, setSocialText] = useState('');
  const [aggregatorText, setAggregatorText] = useState('');
  const [marketplaceText, setMarketplaceText] = useState('');
  const [buildersText, setBuildersText] = useState('');
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (config) {
      setDraft(structuredClone(config));
      setSocialText(config.pseudo_sites.social.join(', '));
      setAggregatorText(config.pseudo_sites.link_aggregator.join(', '));
      setMarketplaceText(config.pseudo_sites.marketplace_or_booking.join(', '));
      setBuildersText(config.outdated_builders.domains.join(', '));
    }
  }, [config]);

  if (!draft) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-500">
        Загрузка leadgen/config.yaml...
      </div>
    );
  }

  function updateThreshold<K extends keyof LeadGenConfig['thresholds']>(
    key: K,
    value: string
  ) {
    if (!draft) return;
    const num = Number(value);
    setDraft({
      ...draft,
      thresholds: {
        ...draft.thresholds,
        [key]: Number.isFinite(num) ? num : 0,
      },
    });
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setSaveMessage(null);
    setErrorMessage(null);
    try {
      const updated: LeadGenConfig = {
        ...draft,
        pseudo_sites: {
          social: parseCsvLines(socialText),
          link_aggregator: parseCsvLines(aggregatorText),
          marketplace_or_booking: parseCsvLines(marketplaceText),
        },
        outdated_builders: {
          ...draft.outdated_builders,
          domains: parseCsvLines(buildersText),
        },
      };
      await onSaveConfig(updated);
      setSaveMessage('Сохранено в leadgen/config.yaml');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка сохранения конфигурации');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Конфигурация leadgen/config.yaml
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Изменения записываются напрямую на диск и используются как Python CLI, так и веб-консолью.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setViewMode('form')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              viewMode === 'form'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Параметры
          </button>
          <button
            type="button"
            onClick={() => setViewMode('yaml')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              viewMode === 'yaml'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            YAML-файл
          </button>
        </div>
      </div>

      {viewMode === 'yaml' ? (
        <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
          <pre className="font-mono text-xs leading-6 text-slate-800 whitespace-pre">
            {rawYaml}
          </pre>
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-6">
          {saveMessage && (
            <div
              role="status"
              className="px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800"
            >
              {saveMessage}
            </div>
          )}
          {errorMessage && (
            <div
              role="alert"
              className="px-4 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800"
            >
              {errorMessage}
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <h3 className="text-sm font-bold text-slate-900">
              Пороги воронки и TTL кэширования
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label htmlFor="cfg-min-rating" className="block text-xs text-slate-600 mb-1.5">
                  Мин. рейтинг
                </label>
                <input
                  id="cfg-min-rating"
                  type="number"
                  step="0.1"
                  min="0"
                  max="5"
                  value={draft.thresholds.min_rating}
                  onChange={(e) => updateThreshold('min_rating', e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="cfg-min-reviews" className="block text-xs text-slate-600 mb-1.5">
                  Отзывов (от)
                </label>
                <input
                  id="cfg-min-reviews"
                  type="number"
                  min="0"
                  value={draft.thresholds.min_reviews}
                  onChange={(e) => updateThreshold('min_reviews', e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="cfg-max-reviews" className="block text-xs text-slate-600 mb-1.5">
                  Отзывов (до)
                </label>
                <input
                  id="cfg-max-reviews"
                  type="number"
                  min="1"
                  value={draft.thresholds.max_reviews}
                  onChange={(e) => updateThreshold('max_reviews', e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="cfg-max-branches" className="block text-xs text-slate-600 mb-1.5">
                  Макс. филиалов (не сеть)
                </label>
                <input
                  id="cfg-max-branches"
                  type="number"
                  min="1"
                  max="50"
                  value={draft.thresholds.max_chain_branches}
                  onChange={(e) => updateThreshold('max_chain_branches', e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="cfg-cache-ttl" className="block text-xs text-slate-600 mb-1.5">
                  TTL кэша (дней)
                </label>
                <input
                  id="cfg-cache-ttl"
                  type="number"
                  min="1"
                  max="365"
                  value={draft.thresholds.cache_ttl_days}
                  onChange={(e) => updateThreshold('cache_ttl_days', e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="cfg-good-ttl" className="block text-xs text-slate-600 mb-1.5">
                  TTL GOOD_SITE (дней)
                </label>
                <input
                  id="cfg-good-ttl"
                  type="number"
                  min="1"
                  max="365"
                  value={draft.thresholds.good_site_cache_ttl_days}
                  onChange={(e) => updateThreshold('good_site_cache_ttl_days', e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="cfg-active-days" className="block text-xs text-slate-600 mb-1.5">
                  Свежесть отзывов (дн.)
                </label>
                <input
                  id="cfg-active-days"
                  type="number"
                  min="1"
                  value={draft.thresholds.active_last_review_max_days}
                  onChange={(e) => updateThreshold('active_last_review_max_days', e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="cfg-outdated-score" className="block text-xs text-slate-600 mb-1.5">
                  Порог outdated_score
                </label>
                <input
                  id="cfg-outdated-score"
                  type="number"
                  min="1"
                  value={draft.thresholds.outdated_score_threshold}
                  onChange={(e) => updateThreshold('outdated_score_threshold', e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">
              Домены псевдосайтов и старых конструкторов
            </h3>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div>
                <label htmlFor="cfg-social-domains" className="block text-xs text-slate-600 mb-1.5">
                  Соцсети и мессенджеры (SOCIAL_ONLY)
                </label>
                <textarea
                  id="cfg-social-domains"
                  rows={2}
                  value={socialText}
                  onChange={(e) => setSocialText(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="cfg-agg-domains" className="block text-xs text-slate-600 mb-1.5">
                  Мультиссылки (LINK_AGGREGATOR_ONLY)
                </label>
                <textarea
                  id="cfg-agg-domains"
                  rows={2}
                  value={aggregatorText}
                  onChange={(e) => setAggregatorText(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="cfg-mkt-domains" className="block text-xs text-slate-600 mb-1.5">
                  Маркетплейсы и запись (MARKETPLACE_ONLY)
                </label>
                <textarea
                  id="cfg-mkt-domains"
                  rows={2}
                  value={marketplaceText}
                  onChange={(e) => setMarketplaceText(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="cfg-builder-domains" className="block text-xs text-slate-600 mb-1.5">
                  Сигнатуры старых конструкторов (+4 балла)
                </label>
                <textarea
                  id="cfg-builder-domains"
                  rows={2}
                  value={buildersText}
                  onChange={(e) => setBuildersText(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                <Save className="w-4 h-4" aria-hidden="true" />
                <span>{saving ? 'Сохранение...' : 'Сохранить конфиг'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h3 className="text-sm font-bold text-slate-900">География запуска по волнам</h3>
              <dl className="divide-y divide-slate-200 text-sm">
                {Object.entries(draft.cities).map(([waveKey, list]) => (
                  <div key={waveKey} className="py-3 first:pt-0 last:pb-0">
                    <dt className="text-xs font-medium text-slate-500">
                      {WAVE_LABELS[waveKey] ?? waveKey}
                    </dt>
                    <dd className="mt-1 text-slate-900">{list.join(' · ')}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h3 className="text-sm font-bold text-slate-900">Приоритет ниш для сайтов-каталогов</h3>
              <dl className="divide-y divide-slate-200 text-sm">
                {Object.entries(draft.niches).map(([prioKey, list]) => (
                  <div key={prioKey} className="py-3 first:pt-0 last:pb-0">
                    <dt className="text-xs font-medium text-slate-500">
                      {PRIORITY_LABELS[prioKey] ?? prioKey}
                    </dt>
                    <dd className="mt-1 text-slate-900 leading-relaxed">{list.join(' · ')}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
