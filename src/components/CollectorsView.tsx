import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { DownloadCloud, Upload } from 'lucide-react';
import type {
  CollectActionResponse,
  CollectionRun,
  CollectorStatusItem,
  LeadGenConfig,
} from '../types/leadgen';

interface CollectorsViewProps {
  config: LeadGenConfig | null;
  onDataCollected: () => Promise<void>;
}

const SAMPLE_TWOGIS_CSV = `Наименование;Адрес;Телефон;Веб-сайт;Telegram;Рейтинг;Количество отзывов;last_review_date
Студия Кухни Урал-Лофт;ул. Ленина, 40;8 (343) 209-11-22;https://taplink.cc/ural_loft;@ural_loft_ekb;4,8;24;2026-11-25
ООО Кухни Урал-Лофт;ул. Ленина, 40;+7-343-209-11-22;https://taplink.cc/ural_loft;@ural_loft_ekb;4.8;24;2026-11-25
Салон Кухни Идеал;ул. Восточная, 15;8 (343) 210-33-44;http://ideal-ekb.tilda.ws;@ideal_ekb;4.6;19;2026-11-20`;

const SAMPLE_YMAPS_JSON = JSON.stringify(
  {
    data: {
      items: [
        {
          id: '1098765',
          title: 'Кухни Модерн ЕКБ',
          address: 'ул. Хохрякова, 72',
          phones: [{ formatted: '+7 (922) 333-44-55' }],
          urls: ['https://t.me/modern_kuhni_ekb', 'https://vk.com/modern_kuhni'],
          ratingData: { ratingValue: 4.9, reviewCount: 6 },
          badges: ['Новое место'],
          reviews: [
            { updatedTime: '2026-11-28T10:00:00Z' },
            { updatedTime: '2026-10-20T09:15:00Z' },
          ],
        },
      ],
    },
  },
  null,
  2
);

function formatRanAt(iso: string): string {
  if (!iso) return '—';
  return iso.slice(0, 16).replace('T', ' ');
}

export function CollectorsView({ config, onDataCollected }: CollectorsViewProps) {
  const [collectors, setCollectors] = useState<CollectorStatusItem[]>([]);
  const [runs, setRuns] = useState<CollectionRun[]>([]);
  const [loadingStatus, setLoadingStatus] = useState(true);

  const [osmCity, setOsmCity] = useState(config?.pilot.city ?? 'Екатеринбург');
  const [osmNiche, setOsmNiche] = useState(config?.pilot.niche ?? 'Кухни на заказ');
  const [osmLimit, setOsmLimit] = useState('25');
  const [runningOsm, setRunningOsm] = useState(false);

  const [importSource, setImportSource] = useState<'twogis' | 'ymaps'>('twogis');
  const [importPayload, setImportPayload] = useState('');
  const [runningImport, setRunningImport] = useState(false);

  const [actionResult, setActionResult] = useState<CollectActionResponse | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const allCities = config ? Object.values(config.cities).flat() : ['Екатеринбург'];
  const allNiches = config ? Object.values(config.niches).flat() : ['Кухни на заказ'];

  const loadCollectorStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const resp = await fetch('/api/collectors/status');
      const data = await resp.json();
      if (resp.ok) {
        setCollectors(data.collectors ?? []);
        setRuns(data.runs ?? []);
      }
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    void loadCollectorStatus();
  }, [loadCollectorStatus]);

  async function handleRunOsm(e: FormEvent) {
    e.preventDefault();
    setActionError(null);
    setActionResult(null);
    setRunningOsm(true);
    try {
      const resp = await fetch('/api/collect/osm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          city: osmCity,
          niche: osmNiche,
          limit: Number(osmLimit) || 25,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setActionError(data.error || 'Не удалось собрать данные из OpenStreetMap');
        await loadCollectorStatus();
        return;
      }
      setActionResult(data);
      await Promise.all([loadCollectorStatus(), onDataCollected()]);
    } catch {
      setActionError('Сетевая ошибка при запросе к Overpass API');
    } finally {
      setRunningOsm(false);
    }
  }

  async function handleRunImport(e: FormEvent) {
    e.preventDefault();
    setActionError(null);
    setActionResult(null);
    if (!importPayload.trim()) {
      setActionError('Вставьте CSV/JSON выгрузку 2ГИС или XHR JSON Яндекс Карт перед импортом.');
      return;
    }
    setRunningImport(true);
    try {
      const resp = await fetch('/api/collect/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: importSource,
          city: osmCity,
          niche: osmNiche,
          payload: importPayload,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setActionError(data.error || 'Ошибка импорта выгрузки');
        return;
      }
      setActionResult(data);
      await Promise.all([loadCollectorStatus(), onDataCollected()]);
    } catch {
      setActionError('Сетевая ошибка при импорте выгрузки');
    } finally {
      setRunningImport(false);
    }
  }

  return (
    <div className="space-y-6">
      {actionError && (
        <div
          role="alert"
          className="px-4 py-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800"
        >
          {actionError}
        </div>
      )}

      {actionResult && (
        <div
          role="status"
          className="px-4 py-3 rounded-lg bg-white border border-slate-200 text-xs space-y-1"
        >
          <div className="font-semibold text-slate-900">{actionResult.note}</div>
          <div className="font-mono tabular-nums text-slate-600">
            source={actionResult.source} · collected={actionResult.collected} · inserted=
            {actionResult.inserted} · cached={actionResult.cached} · passed={actionResult.passed}
          </div>
        </div>
      )}

      <form
        onSubmit={handleRunOsm}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
      >
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Живой сбор из OpenStreetMap (Overpass API)
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Запрос реальных организаций по координатам города и OSM-тегам ниши без API-ключей. Дубли автоматически отсекаются через 60-дневный кэш SQLite.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
          <div className="sm:col-span-4">
            <label htmlFor="osm-city" className="block text-xs font-medium text-slate-700 mb-1.5">
              Город
            </label>
            <select
              id="osm-city"
              value={osmCity}
              onChange={(e) => setOsmCity(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {allCities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-4">
            <label htmlFor="osm-niche" className="block text-xs font-medium text-slate-700 mb-1.5">
              Ниша
            </label>
            <select
              id="osm-niche"
              value={osmNiche}
              onChange={(e) => setOsmNiche(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {allNiches.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="osm-limit" className="block text-xs font-medium text-slate-700 mb-1.5">
              Лимит
            </label>
            <input
              id="osm-limit"
              type="number"
              min="5"
              max="100"
              value={osmLimit}
              onChange={(e) => setOsmLimit(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={runningOsm}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              <DownloadCloud className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{runningOsm ? 'Сбор...' : 'Собрать'}</span>
            </button>
          </div>
        </div>
      </form>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleRunImport}
          noValidate
          className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Импорт выгрузки 2ГИС / Яндекс Карт
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Загружает CSV/JSON из parser-2gis-new или перехваченный XHR JSON Яндекс Карт с дедупом франшиз.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start shrink-0">
              <button
                type="button"
                onClick={() => setImportSource('twogis')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  importSource === 'twogis'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                2ГИС CSV/JSON
              </button>
              <button
                type="button"
                onClick={() => setImportSource('ymaps')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  importSource === 'ymaps'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Яндекс Карты XHR
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="import-payload" className="sr-only">
              Содержимое выгрузки 2ГИС или Яндекс Карт
            </label>
            <textarea
              id="import-payload"
              rows={7}
              value={importPayload}
              onChange={(e) => setImportPayload(e.target.value)}
              placeholder={
                importSource === 'twogis'
                  ? 'Наименование;Адрес;Телефон;Веб-сайт;Telegram;Рейтинг;Количество отзывов...'
                  : '{"data": {"items": [{"id": "...", "title": "...", "ratingData": {...}}]}}'
              }
              className="w-full px-3 py-2.5 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={runningImport}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{runningImport ? 'Импорт...' : 'Импортировать в SQLite'}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setImportPayload(importSource === 'twogis' ? SAMPLE_TWOGIS_CSV : SAMPLE_YMAPS_JSON)
              }
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              Подставить пример {importSource === 'twogis' ? '2ГИС' : 'Яндекс Карт'}
            </button>
          </div>
        </form>

        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Готовность 5 коллекторов Этапа 2</h3>
          {loadingStatus ? (
            <p className="text-xs text-slate-500">Проверка модулей...</p>
          ) : (
            <dl className="divide-y divide-slate-200 text-xs">
              {collectors.map((item) => (
                <div key={item.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="font-semibold text-slate-900">{item.title}</dt>
                    <dd
                      className={`font-medium whitespace-nowrap ${
                        item.ready ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {item.ready ? 'Готов' : 'Нужна настройка .env'}
                    </dd>
                  </div>
                  <div className="text-slate-600">{item.mode}</div>
                  <div className="font-mono text-[11px] text-slate-400">{item.detail}</div>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">
            Журнал запусков коллекторов (collection_runs)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 pl-6 pr-3">Время (UTC)</th>
                <th className="py-2.5 px-3">Источник</th>
                <th className="py-2.5 px-3">Город · Ниша</th>
                <th className="py-2.5 px-3">Статус</th>
                <th className="py-2.5 px-3 text-right">Собрано</th>
                <th className="py-2.5 px-3 text-right">Новых</th>
                <th className="py-2.5 px-3 text-right">Кэш</th>
                <th className="py-2.5 pl-3 pr-6 text-right">Прошли</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {runs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-8 text-center text-slate-500">
                    Запусков коллекторов пока нет. Запустите сбор из OpenStreetMap или импорт 2ГИС/Яндекс Карт.
                  </td>
                </tr>
              ) : (
                runs.map((run) => (
                  <tr key={run.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pl-6 pr-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {formatRanAt(run.ran_at)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-900 whitespace-nowrap">
                      {run.source}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">
                      {run.city} · {run.niche}
                    </td>
                    <td
                      className={`py-2.5 px-3 font-mono whitespace-nowrap ${
                        run.status === 'OK' ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {run.status}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                      {run.collected}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                      {run.inserted}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                      {run.cached}
                    </td>
                    <td className="py-2.5 pl-3 pr-6 text-right font-mono tabular-nums font-medium text-emerald-700">
                      {run.passed}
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
