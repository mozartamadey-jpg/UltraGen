interface ArchitectureViewProps {
  migrations: Array<{ version: number; name: string; applied_at: string }>;
}

const STAGES = [
  {
    step: '01. Каркас, SQLite-кэш и конфиг',
    state: 'Выполнено и протестировано на Екатеринбург × Кухни на заказ',
    detail:
      'Созданы leadgen/config.yaml, миграции SQLite (leads, site_audits, cache, outreach_log), нормализация, 60/90-дневный кэш, дедупликация, отсев сетей >2 филиалов и единый CLI.',
  },
  {
    step: '02. Коллекторы открытых источников',
    state: 'Выполнено · OSM, 2ГИС, Яндекс Карты, VK API, SearXNG',
    detail:
      'Реализованы живой OsmOverpassCollector (maps.mail.ru + Overpass), TwoGisCollector (CLI parser-2gis + CSV/JSON), YandexMapsCollector (Playwright XHR/JSON), VkGroupsCollector (VK API) и SearchDorksCollector (SearXNG).',
  },
  {
    step: '03. Асинхронный аудит сайтов и свежести',
    state: 'Выполнено · outdated_score, анти-SSRF, 90д кэш и Playwright 390×844',
    detail:
      'Реализованы pipeline/site_auditor.py и pipeline/freshness.py: асинхронный HTTP-аудит (httpx/stdlib), разделение TECH_HTTP_403 / TECH_CAPTCHA / TECH_TIMEOUT от NO_WEBSITE_CONFIRMED и BROKEN_WEBSITE, кэш 90 дн. для GOOD_WEBSITE и выборочная мобильная проверка 390×844.',
  },
  {
    step: '04. Скоринг 0–20 и экспорт батча',
    state: 'Выполнено · скоринг 0–20, тиры A/B/C, batch_ready.json и outreach_log',
    detail:
      'Детерминированная оценка 0–20 (триггер сайта, прямой канал, отзывы/свежесть, ниша/город, масштаб), генерация фактического повода касания, компактная выгрузка batch_ready.json и фиксация отправок SENT в outreach_log.',
  },
];

const CLI_COMMANDS = [
  {
    cmd: 'python3 -m leadgen.cli init',
    desc: 'Создаёт leadgen/leads.db и применяет идемпотентные миграции',
  },
  {
    cmd: 'python3 -m leadgen.cli seed-pilot',
    desc: 'Прогоняет Этап 1 на пилоте Екатеринбург × Кухни на заказ с компактным отчётом',
  },
  {
    cmd: 'python3 -m leadgen.cli collect --source osm --city Екатеринбург --niche "Кухни на заказ" --limit 25',
    desc: 'Живой сбор организаций из OpenStreetMap Overpass API в SQLite с дедупом и префильтром',
  },
  {
    cmd: 'python3 -m leadgen.cli collect --source twogis --input-file dump.csv --city Екатеринбург',
    desc: 'Импорт выгрузки 2ГИС (или прямой запуск parser-2gis CLI) с отсевом франшиз',
  },
  {
    cmd: 'python3 -m leadgen.cli collectors-status',
    desc: 'Показывает готовность всех 5 коллекторов Этапа 2 без лишних логов',
  },
  {
    cmd: 'python3 -m leadgen.cli prefilter --city Екатеринбург',
    desc: 'Запускает быстрый SQL-префильтр (0 сетевых запросов)',
  },
  {
    cmd: 'python3 -m leadgen.cli check-cache --phone "8 (343) 201-44-11"',
    desc: 'Проверяет сущность в 60/90-дневном кэше по нормализованным ключам',
  },
  {
    cmd: 'python3 -m leadgen.cli audit --city Екатеринбург --niche "Кухни на заказ" --limit 25',
    desc: 'Асинхронный аудит сайтов Этапа 3 (outdated_score, разделение TECH_*, запись в site_audits)',
  },
  {
    cmd: 'python3 -m leadgen.cli score --city Екатеринбург --niche "Кухни на заказ"',
    desc: 'Пересчитывает финальный скоринг 0–20 и тиры A/B/C в SQLite',
  },
  {
    cmd: 'python3 -m leadgen.cli export --min-score 14 --limit 20 --out leadgen/batch_ready.json',
    desc: 'Выгружает компактный ранжированный JSON-батч с поводами касания и контактами',
  },
  {
    cmd: 'python3 -m leadgen.cli mark-sent --lead-id 3 --channel telegram',
    desc: 'Фиксирует отправку в outreach_log, переводит лид в SENT и продлевает кэш на 60 дн.',
  },
  {
    cmd: 'python3 -m unittest discover -s leadgen/tests -v',
    desc: 'Запускает автотесты Этапов 1–4 (кэш, коллекторы, аудит сайтов, скоринг 0–20 и экспорт)',
  },
];

export function ArchitectureView({ migrations }: ArchitectureViewProps) {
  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            План поэтапной сборки модульного пайплайна
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Воронка от дешёвого к дорогому: SQL-дедуп и префильтр → async httpx → выборочный Playwright и веб-перепроверка.
          </p>
        </div>

        <ol className="divide-y divide-slate-200">
          {STAGES.map((item) => (
            <li key={item.step} className="py-4 first:pt-0 last:pb-0">
              <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
                <h3 className="text-sm font-semibold text-slate-900">{item.step}</h3>
                <span className="text-xs text-slate-500">{item.state}</span>
              </div>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{item.detail}</p>
            </li>
          ))}
        </ol>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Команды CLI (leadgen/cli.py)</h3>
          <div className="divide-y divide-slate-200">
            {CLI_COMMANDS.map((row) => (
              <div key={row.cmd} className="py-3 first:pt-0 last:pb-0">
                <code className="block font-mono text-xs text-slate-900 bg-slate-50 px-2.5 py-1.5 rounded border border-slate-200/80 overflow-x-auto">
                  {row.cmd}
                </code>
                <p className="mt-1.5 text-xs text-slate-500">{row.desc}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Схема SQLite (leadgen/leads.db)</h3>
          <dl className="divide-y divide-slate-200 text-xs">
            <div className="py-3 first:pt-0">
              <dt className="font-mono font-medium text-slate-900">leads</dt>
              <dd className="mt-1 text-slate-600">
                Основные карточки: source_id, normalized_name, normalized_phone, domain, website_status, social_handle, branch_count, pipeline_status, segment, checked_at.
              </dd>
            </div>
            <div className="py-3">
              <dt className="font-mono font-medium text-slate-900">cache</dt>
              <dd className="mt-1 text-slate-600">
                Индексированный антидубль по ключам source_id, phone, domain, social_handle с expires_at (60 дн. стандарт, 90 дн. для SKIP_GOOD_SITE).
              </dd>
            </div>
            <div className="py-3">
              <dt className="font-mono font-medium text-slate-900">site_audits</dt>
              <dd className="mt-1 text-slate-600">
                История проверок сайтов Этапа 3: HTTP-статус, HTTPS/SSL, viewport, горизонтальный скролл 390×844, TTFB, outdated_score, технические ошибки.
              </dd>
            </div>
            <div className="py-3 last:pb-0">
              <dt className="font-mono font-medium text-slate-900">outreach_log</dt>
              <dd className="mt-1 text-slate-600">
                Журнал отправленных откликов по каналам (Telegram, WhatsApp, VK) для исключения повторных касаний.
              </dd>
            </div>
          </dl>

          <div className="border-t border-slate-200 pt-4">
            <div className="text-xs font-medium text-slate-700 mb-2">
              Применённые миграции ({migrations.length})
            </div>
            {migrations.length === 0 ? (
              <p className="text-xs text-slate-500">Нет записей о миграциях.</p>
            ) : (
              <ul className="space-y-1 text-xs font-mono text-slate-600">
                {migrations.map((m) => (
                  <li key={m.version}>
                    v{m.version} · {m.name} · {m.applied_at.slice(0, 10)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
