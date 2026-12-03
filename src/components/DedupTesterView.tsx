import { useState, type FormEvent } from 'react';
import {
  PIPELINE_STATUS_LABELS,
  SEGMENT_LABELS,
  WEBSITE_STATUS_LABELS,
  classifyWebsiteUrl,
  normalizeDomain,
  normalizeName,
  normalizePhone,
  normalizeSocialHandle,
} from '../lib/leadLogic';
import type {
  CacheCheckResponse,
  LeadGenConfig,
  LeadRecord,
} from '../types/leadgen';

interface DedupTesterViewProps {
  config: LeadGenConfig | null;
  onLeadMutated: () => Promise<void>;
}

interface SubmitOutcome {
  action: 'INSERTED' | 'CACHED';
  matchedKey?: string;
  lead?: LeadRecord;
  hitEntityStatus?: string;
  hitExpiresAt?: string;
}

function getTodayIsoOffset(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 86400_000);
  return d.toISOString().slice(0, 10);
}

export function DedupTesterView({ config, onLeadMutated }: DedupTesterViewProps) {
  const [name, setName] = useState('');
  const [city, setCity] = useState(config?.pilot.city ?? 'Екатеринбург');
  const [niche, setNiche] = useState(config?.pilot.niche ?? 'Кухни на заказ');
  const [source, setSource] = useState('twogis');
  const [phone, setPhone] = useState('');
  const [website, setWebsite] = useState('');
  const [telegram, setTelegram] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [vkUrl, setVkUrl] = useState('');
  const [rating, setRating] = useState('4.7');
  const [reviewsCount, setReviewsCount] = useState('18');
  const [firstReviewDate, setFirstReviewDate] = useState(getTodayIsoOffset(180));
  const [lastReviewDate, setLastReviewDate] = useState(getTodayIsoOffset(12));

  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [checkingCache, setCheckingCache] = useState(false);
  const [cachePreview, setCachePreview] = useState<CacheCheckResponse | null>(null);
  const [outcome, setOutcome] = useState<SubmitOutcome | null>(null);

  const previewPhone = normalizePhone(phone);
  const previewName = normalizeName(name);
  const previewDomain = normalizeDomain(website);
  const previewSocial = normalizeSocialHandle({
    telegram,
    whatsapp,
    vk_url: vkUrl,
    website_raw: website,
  });
  const previewClass = config
    ? classifyWebsiteUrl(website, config)
    : { websiteStatus: 'UNKNOWN' as const, signal: null };

  const allCities = config ? Object.values(config.cities).flat() : ['Екатеринбург'];
  const allNiches = config ? Object.values(config.niches).flat() : ['Кухни на заказ'];

  async function handleDryCheckCache() {
    setValidationError(null);
    setCheckingCache(true);
    try {
      const resp = await fetch('/api/leads/check-cache', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source,
          name,
          phone,
          website,
          telegram,
          whatsapp,
          vk_url: vkUrl,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setValidationError(data.error || 'Не удалось проверить кэш');
        return;
      }
      setCachePreview(data);
    } catch {
      setValidationError('Сетевая ошибка при проверке кэша');
    } finally {
      setCheckingCache(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setValidationError(null);
    setOutcome(null);

    if (!name.trim()) {
      setValidationError('Укажите название компании — пустое значение не допускается.');
      return;
    }
    if (!city.trim() || !niche.trim()) {
      setValidationError('Укажите город и нишу.');
      return;
    }

    setSubmitting(true);
    try {
      const resp = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source,
          name: name.trim(),
          city: city.trim(),
          niche: niche.trim(),
          phone: phone.trim() || undefined,
          website: website.trim() || undefined,
          telegram: telegram.trim() || undefined,
          whatsapp: whatsapp.trim() || undefined,
          vk_url: vkUrl.trim() || undefined,
          rating: rating.trim() ? Number(rating) : null,
          reviews_count: reviewsCount.trim() ? Number(reviewsCount) : 0,
          first_review_date: firstReviewDate || undefined,
          last_review_date: lastReviewDate || undefined,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setValidationError(data.error || 'Ошибка сохранения компании');
        return;
      }

      if (data.action === 'CACHED') {
        setOutcome({
          action: 'CACHED',
          matchedKey: data.matched_key,
          hitEntityStatus: data.hit?.entity_status,
          hitExpiresAt: data.hit?.expires_at,
        });
      } else {
        setOutcome({
          action: 'INSERTED',
          lead: data.lead,
        });
        await onLeadMutated();
      }
    } catch {
      setValidationError('Не удалось отправить запрос на сервер');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <form
        onSubmit={handleSubmit}
        noValidate
        className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Проверка кэша и ручной ввод карточки
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Запись проходит нормализацию, проверку 60/90-дневного кэша и ранний SQL-префильтр без сетевых запросов.
          </p>
        </div>

        {validationError && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800"
          >
            {validationError}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label htmlFor="lead-name" className="block text-xs font-medium text-slate-700 mb-1.5">
              Название компании *
            </label>
            <input
              id="lead-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Например, Студия кухонь Ладога"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="lead-city" className="block text-xs font-medium text-slate-700 mb-1.5">
              Город *
            </label>
            <select
              id="lead-city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {allCities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="lead-niche" className="block text-xs font-medium text-slate-700 mb-1.5">
              Ниша *
            </label>
            <select
              id="lead-niche"
              value={niche}
              onChange={(e) => setNiche(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {allNiches.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="lead-phone" className="block text-xs font-medium text-slate-700 mb-1.5">
              Телефон
            </label>
            <input
              id="lead-phone"
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="8 (343) 201-44-11"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="lead-source" className="block text-xs font-medium text-slate-700 mb-1.5">
              Источник
            </label>
            <select
              id="lead-source"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="twogis">2ГИС (twogis)</option>
              <option value="ymaps">Яндекс Карты (ymaps)</option>
              <option value="vk">VK API (vk)</option>
              <option value="osm_overture">OSM / Overture</option>
              <option value="manual">Ручной ввод</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="lead-website" className="block text-xs font-medium text-slate-700 mb-1.5">
              Сайт или ссылка из карточки
            </label>
            <input
              id="lead-website"
              type="text"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="https://taplink.cc/... или http://studio.tilda.ws"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="lead-telegram" className="block text-xs font-medium text-slate-700 mb-1.5">
              Telegram
            </label>
            <input
              id="lead-telegram"
              type="text"
              value={telegram}
              onChange={(e) => setTelegram(e.target.value)}
              placeholder="@studio_ekb"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="lead-whatsapp" className="block text-xs font-medium text-slate-700 mb-1.5">
              WhatsApp / VK
            </label>
            <input
              id="lead-whatsapp"
              type="text"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              placeholder="+79120001122"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="lead-rating" className="block text-xs font-medium text-slate-700 mb-1.5">
              Рейтинг (0–5)
            </label>
            <input
              id="lead-rating"
              type="number"
              step="0.1"
              min="0"
              max="5"
              value={rating}
              onChange={(e) => setRating(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="lead-reviews" className="block text-xs font-medium text-slate-700 mb-1.5">
              Количество отзывов
            </label>
            <input
              id="lead-reviews"
              type="number"
              min="0"
              value={reviewsCount}
              onChange={(e) => setReviewsCount(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="lead-first-rev" className="block text-xs font-medium text-slate-700 mb-1.5">
              Дата первого отзыва
            </label>
            <input
              id="lead-first-rev"
              type="date"
              value={firstReviewDate}
              onChange={(e) => setFirstReviewDate(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="lead-last-rev" className="block text-xs font-medium text-slate-700 mb-1.5">
              Дата последнего отзыва
            </label>
            <input
              id="lead-last-rev"
              type="date"
              value={lastReviewDate}
              onChange={(e) => setLastReviewDate(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="pt-2 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            {submitting ? 'Сохранение...' : 'Проверить и добавить в SQLite'}
          </button>
          <button
            type="button"
            onClick={handleDryCheckCache}
            disabled={checkingCache}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            {checkingCache ? 'Проверка...' : 'Только проверить кэш'}
          </button>
          <button
            type="button"
            onClick={() => {
              setName('ООО Урал-Мастер дубль');
              setPhone('+7-343-201-44-11');
              setWebsite('https://vk.com/ural_master_kitchens');
              setTelegram('@ural_master_ekb');
              setVkUrl('');
              setOutcome(null);
              setCachePreview(null);
              setValidationError(null);
            }}
            className="text-xs text-slate-500 hover:text-slate-900 underline underline-offset-2"
          >
            Подставить дубль из пилота
          </button>
        </div>
      </form>

      <div className="xl:col-span-5 space-y-5">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Предпросмотр нормализации</h3>
          <dl className="space-y-2.5 text-xs">
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Норм. название (антисеть)</dt>
              <dd className="font-mono text-slate-900 text-right">{previewName || '—'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Норм. телефон</dt>
              <dd className="font-mono tabular-nums text-slate-900">{previewPhone || '—'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Извлечённый домен</dt>
              <dd className="font-mono text-slate-900">{previewDomain || '—'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Ключ соцсети</dt>
              <dd className="font-mono text-slate-900">{previewSocial || '—'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Первичная классификация</dt>
              <dd className="font-medium text-slate-900 text-right">
                {WEBSITE_STATUS_LABELS[previewClass.websiteStatus]}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Сигнал Этапа 1</dt>
              <dd className="font-mono text-slate-600 text-right">{previewClass.signal || 'empty_url'}</dd>
            </div>
          </dl>
        </div>

        {cachePreview && (
          <div
            role="status"
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-2"
          >
            <div className="text-sm font-bold text-slate-900">
              {cachePreview.cached
                ? 'Найден свежий кэш-хит (< 60/90 дн.)'
                : 'Запись отсутствует в активном кэше'}
            </div>
            {cachePreview.cached && cachePreview.hit ? (
              <p className="text-xs text-slate-600 font-mono">
                Ключ: {cachePreview.hit.cache_key} · Статус: {cachePreview.hit.entity_status} · Истекает:{' '}
                {cachePreview.hit.expires_at.slice(0, 10)}
              </p>
            ) : (
              <p className="text-xs text-slate-500">
                Сущность можно добавить в SQLite и пропустить через воронку.
              </p>
            )}
          </div>
        )}

        {outcome && (
          <div
            role="status"
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-3"
          >
            <div className="text-sm font-bold text-slate-900">
              {outcome.action === 'CACHED'
                ? 'Пропущено мгновенно: найдено в кэше SQLite'
                : 'Запись добавлена в SQLite и оценена префильтром'}
            </div>
            {outcome.action === 'CACHED' ? (
              <div className="text-xs text-slate-600 space-y-1">
                <div>
                  Совпавший ключ: <span className="font-mono text-slate-900">{outcome.matchedKey}</span>
                </div>
                <div>
                  Текущий статус: <span className="font-mono text-slate-900">{outcome.hitEntityStatus}</span> ·
                  Актуален до <span className="font-mono">{outcome.hitExpiresAt?.slice(0, 10)}</span>
                </div>
              </div>
            ) : (
              outcome.lead && (
                <div className="text-xs text-slate-600 space-y-1.5">
                  <div>
                    Компания: <span className="font-medium text-slate-900">{outcome.lead.name}</span>
                  </div>
                  <div>
                    Решение:{' '}
                    <span className="font-medium text-slate-900">
                      {PIPELINE_STATUS_LABELS[outcome.lead.pipeline_status]}
                    </span>{' '}
                    ({outcome.lead.pipeline_status})
                  </div>
                  <div>
                    Сегмент:{' '}
                    <span className="text-slate-900">
                      {outcome.lead.segment ? SEGMENT_LABELS[outcome.lead.segment] : 'Отсеян'}
                    </span>
                  </div>
                  <div>
                    Триггер: <span className="text-slate-800">{outcome.lead.trigger_summary || '—'}</span>
                  </div>
                </div>
              )
            )}
          </div>
        )}
      </div>
    </div>
  );
}
