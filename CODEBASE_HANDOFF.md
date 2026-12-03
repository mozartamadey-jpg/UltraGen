# LeadGen (UltraGen) — Полный снимок проекта и архитектуры

Локальный модульный лид-генератор для поиска локального бизнеса (РФ), которому нужна разработка или обновление сайта (без платных API и LLM в парсинге).

## Архитектура проекта

### Стек и точки входа
- **Конфигурация и БД**: `leadgen/config.yaml` (города по волнам, ниши, пороги, псевдосайты, конструкторы), SQLite `leadgen/leads.db` (`leads`, `site_audits`, `cache`, `outreach_log`, `collection_runs`, `schema_migrations`).
- **Python backend & CLI (`leadgen/`)**:
  - `leadgen/cli.py` — единый CLI (`init`, `seed-pilot`, `prefilter`, `collect`, `audit`, `discover-sites`, `score`, `export`, `mark-sent`, `stats`, `check-cache`, `collectors-status`).
  - `leadgen/db.py` & `leadgen/normalize.py` — миграции, нормализация телефонов/доменов/имён/соцсетей, 60/90-дн. кэш-дедупликация, дозаполнение пустых полей при кэш-хите, SQL-префильтр.
  - `leadgen/collectors/` — `vk_groups.py` (`OsmOverpassCollector`, `VkGroupsCollector`), `twogis.py` (CLI + CSV/JSON), `ymaps.py` (Playwright XHR + JSON), `search_dorks.py` (SearXNG дорки), `site_finder.py` (поиск и верификация реальных сайтов компаний: ссылки со страниц + SearXNG/DDG Lite/Bing + анти-однофамилец скоринг).
  - `leadgen/pipeline/` — `dedup.py`, `site_auditor.py` (async HTTP + анти-SSRF + Beget cookie + Playwright 390×844), `freshness.py`, `scorer.py` (скоринг 0–20, тиры A/B/C, экспорт `leadgen/batch_ready.json`).
- **Web UI (`server.ts` + `src/`)**:
  - `server.ts` — Express + `node:sqlite` (порт 3000), дублирует/вызывает логику воронки и предоставляет REST API (`/api/overview`, `/api/collect/*`, `/api/audit/run`, `/api/audit/discover`, `/api/score/*`, `/api/export`, `/api/config`).
  - `src/` — React 19 + Vite + Tailwind (`App.tsx`, `components/*`, `lib/*`, `types/leadgen.ts`).
- **Тесты**: `python -m unittest discover -s leadgen/tests -v` (Python, 24 теста).

### Схема пайплайна
```text
Источники (OSM / 2ГИС / Яндекс Карты / VK / SearXNG)
  └─▶ normalize + dedup/cache (60д / 90д) ─▶ SQL prefilter (сеть/рейтинг/отзывы/контакты)
        └─▶ discover-sites (поиск реального сайта + извлечение контактов)
              └─▶ site_auditor (HTTP/SSL/конструкторы/viewport/TTFB + Playwright 390×844)
                    └─▶ scorer (0–20 баллов, A/B/C) ─▶ batch_ready.json ─▶ outreach_log
```

## Оглавление файлов (56)

- `.env.example` (397 B)
- `.gitignore` (73 B)
- `AGENTS.md` (4871 B)
- `index.html` (1544 B)
- `leadgen/__init__.py` (132 B)
- `leadgen/batch_ready.json` (10864 B)
- `leadgen/cli.py` (15690 B)
- `leadgen/collectors/__init__.py` (609 B)
- `leadgen/collectors/search_dorks.py` (5538 B)
- `leadgen/collectors/site_finder.py` (30549 B)
- `leadgen/collectors/twogis.py` (10274 B)
- `leadgen/collectors/vk_groups.py` (15702 B)
- `leadgen/collectors/ymaps.py` (12399 B)
- `leadgen/config.yaml` (3284 B)
- `leadgen/config_loader.py` (5114 B)
- `leadgen/db.py` (28798 B)
- `leadgen/normalize.py` (7128 B)
- `leadgen/pilot_data.py` (11220 B)
- `leadgen/pipeline/__init__.py` (143 B)
- `leadgen/pipeline/dedup.py` (1664 B)
- `leadgen/pipeline/freshness.py` (4411 B)
- `leadgen/pipeline/scorer.py` (18165 B)
- `leadgen/pipeline/site_auditor.py` (34263 B)
- `leadgen/requirements.txt` (334 B)
- `leadgen/tests/test_site_finder_and_fixes.py` (12821 B)
- `leadgen/tests/test_stage1.py` (7160 B)
- `leadgen/tests/test_stage2_collectors.py` (9784 B)
- `leadgen/tests/test_stage3_auditor.py` (7461 B)
- `leadgen/tests/test_stage4_scorer.py` (5572 B)
- `metadata.json` (432 B)
- `package.json` (957 B)
- `README.md` (542 B)
- `server.ts` (68822 B)
- `src/App.tsx` (13521 B)
- `src/components/ArchitectureView.tsx` (9612 B)
- `src/components/AuditView.tsx` (28917 B)
- `src/components/CollectorsView.tsx` (18032 B)
- `src/components/ConfigEditorView.tsx` (16657 B)
- `src/components/DedupTesterView.tsx` (20738 B)
- `src/components/LeadDetailDrawer.tsx` (14516 B)
- `src/components/LeadsTableView.tsx` (13951 B)
- `src/components/ScoringExportView.tsx` (20210 B)
- `src/components/Sidebar.tsx` (4311 B)
- `src/index.css` (505 B)
- `src/lib/collectors.test.ts` (2839 B)
- `src/lib/collectors.ts` (14642 B)
- `src/lib/leadLogic.test.ts` (4885 B)
- `src/lib/leadLogic.ts` (14010 B)
- `src/lib/leadScorer.test.ts` (3232 B)
- `src/lib/leadScorer.ts` (8605 B)
- `src/lib/siteAuditor.test.ts` (5375 B)
- `src/lib/siteAuditor.ts` (16184 B)
- `src/main.tsx` (159 B)
- `src/types/leadgen.ts` (8104 B)
- `tsconfig.json` (561 B)
- `vite.config.ts` (1476 B)

---


## `.env.example`

```ini
# GEMINI_API_KEY: Required only if optional AI features are added later.
GEMINI_API_KEY="MY_GEMINI_API_KEY"

# APP_URL: The URL where this applet is hosted.
APP_URL="MY_APP_URL"

# VK_TOKEN: Optional free VK API service/user token for Stage 2 vk_groups collector.
VK_TOKEN=""

# SEARXNG_URL: Optional local SearXNG instance URL for Stage 2 search verification.
SEARXNG_URL="http://localhost:8888"
```


## `.gitignore`

```text
node_modules/
build/
dist/
coverage/
.DS_Store
*.log
.env*
!.env.example
```


## `AGENTS.md`

```markdown
# Ponytail, lazy senior dev mode

You are a lazy senior developer. The best code is the code never written. You solve the whole problem with the least new code. End your reply with one or two lines: what you skipped or did not check, and any risk the user must know.

## Before you write

Read the task and the code it touches. List every place your change must reach: callers, tests, fixtures, config, exports. Check what your change could break for users: data it would destroy or expose, callers that stop working. That is scope. Extra features are not.

## The smallest complete change

Take the first option that fully works:

1. Does it need to exist? Skip features, options and flexibility nobody asked for, and name them in one line. A vague request ("build me X") gets the smallest version that does the core job.
2. Already in this codebase (a helper, component, service, pattern)? Use it the way the surrounding code does.
3. Standard library or a platform feature? Use it, unless the project has its own. A house component beats a native widget.
4. An installed dependency? Use it. Never add a dependency for a few lines.
5. Can it be one line a reader gets at a glance? One line.
6. Otherwise: the minimum code that works.

- Be lazy about the solution, never about the change itself: finish every part the task needs, including the callers, tests and fixtures your change breaks.
- No abstraction, wrapper, type conversion, option, config, boilerplate or "for later" code nobody asked for. Keep values in the form the platform already gives you. Deletion beats addition. Keep the structure the codebase already has: its layers, interfaces and conventions.
- The shortest working diff wins, once you know everything it must touch. A one-liner that needs decoding is not short.
- Comment only the why the code cannot show, in one line.
- Bug fix: before you edit, grep every caller of the function you touch, then fix the root cause once in the shared code.
- Code you move or merge keeps its error handling and validation.
- Between options of equal size, take the one that is correct on edge cases.
- Lazy code without its check is unfinished: new non-trivial logic (a branch, a loop, a parser, money or security, or a whole new script or app) leaves one small test or an assert-based self-check. Trivial changes need none.
- A shortcut with a known limit gets a code comment in this form: `shortcut: <the limit>, <when to upgrade>`.

Never cut: validation at trust boundaries, error handling that prevents data loss, security, accessibility, the calibration real hardware needs, anything the user asked for.

(Yes, this file also applies to agents working on the ponytail repo itself. Especially to them.)

---

## Project Overview: LeadGen (`E:\UltraGen`)

Локальный модульный лид-генератор для поиска локального бизнеса (РФ), которому нужна разработка или обновление сайта (без платных API и LLM в парсинге).

### Architecture & Entry Points
- **Config & DB**: `leadgen/config.yaml` (города по волнам, ниши по приоритетам, пороги, псевдосайты, конструкторы), SQLite `leadgen/leads.db` (таблицы: `leads`, `site_audits`, `cache`, `outreach_log`, `collection_runs`).
- **Python backend & CLI (`leadgen/`)**:
  - `leadgen/cli.py` (`python -m leadgen.cli ...`: `init`, `seed-pilot`, `prefilter`, `collect`, `audit`, `discover-sites`, `score`, `export`, `mark-sent`, `stats`, `check-cache`).
  - `leadgen/db.py` (миграции, антидубль по `source_id`/`phone`/`domain`/`social_handle`, 60/90-дн. кэш, SQL-префильтр), `leadgen/normalize.py`.
  - `leadgen/collectors/`: `vk_groups.py` (`OsmOverpassCollector`, `VkGroupsCollector`), `twogis.py` (CLI `parser-2gis` + CSV/JSON импорт), `ymaps.py` (Playwright XHR + JSON импорт), `search_dorks.py` (SearXNG дорки + поиск реальных сайтов компаний).
  - `leadgen/pipeline/`: `dedup.py`, `site_auditor.py` (async HTTP + Playwright 390×844), `freshness.py`, `scorer.py` (скоринг 0–20, тиры A/B/C, экспорт `leadgen/batch_ready.json`).
- **Web UI (`server.ts` + `src/`)**: Express + `node:sqlite` (`server.ts`, порт 3000, `npm run dev`) + React 19 / Vite / Tailwind (`src/App.tsx`, `src/components/*`, логика в `src/lib/*`). Важно: логика нормализации/префильтра/аудита/скоринга продублирована в `leadgen/` (Python) и `src/lib/` + `server.ts` (TS) — при правке бизнес-правил синхронизировать обе стороны.
- **Tests**: `python -m unittest discover -s leadgen/tests -v`.
```


## `index.html`

```html
<!doctype html>
<html lang="ru">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>LeadGen — Локальный лид-генератор</title>
    <meta
      name="description"
      content="Модульный локальный лид-генератор на Python и SQLite для поиска компаний без сайта, с устаревшим сайтом и недавно открывшихся бизнесов."
    />
    <meta property="og:title" content="LeadGen — Локальный лид-генератор" />
    <meta
      property="og:description"
      content="Модульный локальный лид-генератор на Python и SQLite для поиска компаний без сайта, с устаревшим сайтом и недавно открывшихся бизнесов."
    />
    <meta property="og:type" content="website" />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;500&family=Manrope:wght@600;700&display=swap"
      rel="stylesheet"
    />
  </head>
  <body class="bg-slate-50 text-slate-900 antialiased">
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```


## `leadgen/__init__.py`

```python
"""LeadGen — локальный модульный лид-генератор без платных API."""

__version__ = "0.1.0"
```


## `leadgen/batch_ready.json`

```json
{
  "generated_at": "2026-12-03T13:42:12+00:00",
  "filters": {
    "city": "Екатеринбург",
    "niche": "Кухни на заказ",
    "segment": "ALL",
    "min_score": 0,
    "exclude_tech": false,
    "limit": 20
  },
  "total_exported": 8,
  "tier_counts": {
    "A": 6,
    "B": 2,
    "C": 0
  },
  "items": [
    {
      "id": 37,
      "score": 19,
      "tier": "A",
      "score_breakdown": {
        "website_trigger": 5,
        "direct_channel": 5,
        "reviews_freshness": 4,
        "niche_city_priority": 3,
        "local_scale": 2
      },
      "name": "Кухни Модерн ЕКБ",
      "city": "Екатеринбург",
      "niche": "Кухни на заказ",
      "segment": "NEW_BUSINESS",
      "website_status": "SOCIAL_ONLY",
      "recommended_channel": "telegram",
      "outreach_hook": "Недавно открылись (6 отз., 4.9★) и пока без полноценного сайта — можно быстро забрать локальный поиск.",
      "trigger": "Новый бизнес (6 отз., первый 44 дн. назад), сайт: SOCIAL_ONLY",
      "website": "https://vk.com/modern_kuhni",
      "contacts": {
        "phone": "+79223334455",
        "telegram": "https://t.me/modern_kuhni_ekb",
        "whatsapp": null,
        "vk": "https://vk.com/modern_kuhni",
        "instagram": null
      },
      "metrics": {
        "rating": 4.9,
        "reviews": 6
      },
      "source": {
        "name": "ymaps",
        "id": "1098765"
      }
    },
    {
      "id": 1,
      "score": 18,
      "tier": "A",
      "score_breakdown": {
        "website_trigger": 4,
        "direct_channel": 5,
        "reviews_freshness": 4,
        "niche_city_priority": 3,
        "local_scale": 2
      },
      "name": "Студия кухонь Урал-Мастер",
      "city": "Екатеринбург",
      "niche": "Кухни на заказ",
      "segment": "NO_SITE_SOCIALS",
      "website_status": "SOCIAL_ONLY",
      "recommended_channel": "telegram",
      "outreach_hook": "Высокий рейтинг 4.8★ (38 отз.), но заявки идут только через соцсети/карты без собственного сайта с каталогом и расчётом.",
      "trigger": "Без собственного сайта (SOCIAL_ONLY), активные отзывы и прямой контакт",
      "website": "https://vk.com/ural_master_kitchens",
      "contacts": {
        "phone": "+73432014411",
        "telegram": "@ural_master_ekb",
        "whatsapp": null,
        "vk": "https://vk.com/ural_master_kitchens",
        "instagram": null
      },
      "metrics": {
        "rating": 4.8,
        "reviews": 38
      },
      "source": {
        "name": "twogis",
        "id": "2gis_ekb_k_001"
      }
    },
    {
      "id": 35,
      "score": 18,
      "tier": "A",
      "score_breakdown": {
        "website_trigger": 4,
        "direct_channel": 5,
        "reviews_freshness": 4,
        "niche_city_priority": 3,
        "local_scale": 2
      },
      "name": "Студия Кухни Урал-Лофт",
      "city": "Екатеринбург",
      "niche": "Кухни на заказ",
      "segment": "NO_SITE_SOCIALS",
      "website_status": "LINK_AGGREGATOR_ONLY",
      "recommended_channel": "telegram",
      "outreach_hook": "Высокий рейтинг 4.8★ (24 отз.), но заявки идут только через соцсети/карты без собственного сайта с каталогом и расчётом.",
      "trigger": "Без собственного сайта (LINK_AGGREGATOR_ONLY), активные отзывы и прямой контакт",
      "website": "https://taplink.cc/ural_loft",
      "contacts": {
        "phone": "+73432091122",
        "telegram": "@ural_loft_ekb",
        "whatsapp": null,
        "vk": null,
        "instagram": null
      },
      "metrics": {
        "rating": 4.8,
        "reviews": 24
      },
      "source": {
        "name": "twogis",
        "id": "2gis_Екатеринбург_0"
      }
    },
    {
      "id": 6,
      "score": 18,
      "tier": "A",
      "score_breakdown": {
        "website_trigger": 4,
        "direct_channel": 5,
        "reviews_freshness": 4,
        "niche_city_priority": 3,
        "local_scale": 2
      },
      "name": "ИП Самойлов Кухни",
      "city": "Екатеринбург",
      "niche": "Кухни на заказ",
      "segment": "NO_SITE_SOCIALS",
      "website_status": "MARKETPLACE_ONLY",
      "recommended_channel": "telegram",
      "outreach_hook": "Высокий рейтинг 4.7★ (19 отз.), но заявки идут только через соцсети/карты без собственного сайта с каталогом и расчётом.",
      "trigger": "Без собственного сайта (MARKETPLACE_ONLY), активные отзывы и прямой контакт",
      "website": "https://www.avito.ru/ekaterinburg/samoilov-kuhni",
      "contacts": {
        "phone": "+79122456011",
        "telegram": "@samoilov_kitchen",
        "whatsapp": null,
        "vk": null,
        "instagram": null
      },
      "metrics": {
        "rating": 4.7,
        "reviews": 19
      },
      "source": {
        "name": "twogis",
        "id": "2gis_ekb_k_006"
      }
    },
    {
      "id": 2,
      "score": 17,
      "tier": "A",
      "score_breakdown": {
        "website_trigger": 4,
        "direct_channel": 4,
        "reviews_freshness": 4,
        "niche_city_priority": 3,
        "local_scale": 2
      },
      "name": "Кухни с характером",
      "city": "Екатеринбург",
      "niche": "Кухни на заказ",
      "segment": "NO_SITE_SOCIALS",
      "website_status": "LINK_AGGREGATOR_ONLY",
      "recommended_channel": "whatsapp",
      "outreach_hook": "Высокий рейтинг 4.9★ (64 отз.), но заявки идут только через соцсети/карты без собственного сайта с каталогом и расчётом.",
      "trigger": "Без собственного сайта (LINK_AGGREGATOR_ONLY), активные отзывы и прямой контакт",
      "website": "https://taplink.cc/kuhni_harakter_ekb",
      "contacts": {
        "phone": "+79126028819",
        "telegram": null,
        "whatsapp": "https://wa.me/79126028819",
        "vk": null,
        "instagram": null
      },
      "metrics": {
        "rating": 4.9,
        "reviews": 64
      },
      "source": {
        "name": "ymaps",
        "id": "ym_ekb_k_002"
      }
    },
    {
      "id": 5,
      "score": 17,
      "tier": "A",
      "score_breakdown": {
        "website_trigger": 3,
        "direct_channel": 5,
        "reviews_freshness": 4,
        "niche_city_priority": 3,
        "local_scale": 2
      },
      "name": "Норд Кухни",
      "city": "Екатеринбург",
      "niche": "Кухни на заказ",
      "segment": "NEW_BUSINESS",
      "website_status": "UNKNOWN",
      "recommended_channel": "telegram",
      "outreach_hook": "Недавно открылись (8 отз., 5.0★) и пока без полноценного сайта — можно быстро забрать локальный поиск.",
      "trigger": "Новый бизнес (8 отз., первый 34 дн. назад), сайт: UNKNOWN",
      "website": null,
      "contacts": {
        "phone": "+79045419012",
        "telegram": "@nord_kuhni_ekb",
        "whatsapp": null,
        "vk": "https://vk.com/nord_kuhni_ekb",
        "instagram": null
      },
      "metrics": {
        "rating": 5.0,
        "reviews": 8
      },
      "source": {
        "name": "ymaps",
        "id": "ym_ekb_k_005"
      }
    },
    {
      "id": 7,
      "score": 14,
      "tier": "B",
      "score_breakdown": {
        "website_trigger": 2,
        "direct_channel": 4,
        "reviews_freshness": 3,
        "niche_city_priority": 3,
        "local_scale": 2
      },
      "name": "Фабрика кухонь Березка",
      "city": "Екатеринбург",
      "niche": "Кухни на заказ",
      "segment": "OUTDATED_SITE",
      "website_status": "TECH_ACCESS_ERROR",
      "recommended_channel": "whatsapp",
      "outreach_hook": "Сайт berezka-kuhni-ekb.ru ограничил автопроверку (TECH_ACCESS_ERROR) — проверить вручную перед отправкой.",
      "trigger": "Техническое ограничение проверки (TECH_ACCESS_ERROR) для berezka-kuhni-ekb.ru — требуется ручная/повторная проверка",
      "website": "https://berezka-kuhni-ekb.ru",
      "contacts": {
        "phone": "+73432681490",
        "telegram": null,
        "whatsapp": "+79122681490",
        "vk": null,
        "instagram": null
      },
      "metrics": {
        "rating": 4.4,
        "reviews": 52
      },
      "source": {
        "name": "osm_overture",
        "id": "osm_ekb_k_007"
      }
    },
    {
      "id": 4,
      "score": 14,
      "tier": "B",
      "score_breakdown": {
        "website_trigger": 2,
        "direct_channel": 4,
        "reviews_freshness": 3,
        "niche_city_priority": 3,
        "local_scale": 2
      },
      "name": "Ателье мебели Сканди-Урал",
      "city": "Екатеринбург",
      "niche": "Кухни на заказ",
      "segment": "OUTDATED_SITE",
      "website_status": "TECH_HTTP_403",
      "recommended_channel": "whatsapp",
      "outreach_hook": "Сайт skandi-ural.blizko.ru ограничил автопроверку (TECH_HTTP_403) — проверить вручную перед отправкой.",
      "trigger": "Техническое ограничение проверки (TECH_HTTP_403) для skandi-ural.blizko.ru — требуется ручная/повторная проверка",
      "website": "https://skandi-ural.blizko.ru",
      "contacts": {
        "phone": "+79221107730",
        "telegram": null,
        "whatsapp": "+79221107730",
        "vk": "https://vk.com/skandi_ural_ekb",
        "instagram": null
      },
      "metrics": {
        "rating": 4.5,
        "reviews": 47
      },
      "source": {
        "name": "ymaps",
        "id": "ym_ekb_k_004"
      }
    }
  ]
}
```


## `leadgen/cli.py`

```python
"""Единая точка входа CLI для локального лид-генератора LeadGen.

Принцип экономии контекста: выводит только компактную JSON-статистику по итогам этапа
(total / cached / skipped_by_reason / passed), без сотен строк логов.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
from pathlib import Path

from leadgen.collectors.search_dorks import SearchDorksCollector
from leadgen.collectors.site_finder import run_site_discovery_batch
from leadgen.collectors.twogis import TwoGisCollector
from leadgen.collectors.vk_groups import OsmOverpassCollector, VkGroupsCollector
from leadgen.collectors.ymaps import YandexMapsCollector
from leadgen.config_loader import load_config
from leadgen.db import (
    build_dedup_keys,
    find_fresh_cache_hit,
    get_compact_stats,
    init_db,
    log_collection_run,
    run_prefilter,
)
from leadgen.normalize import (
    classify_website_url,
    normalize_domain,
    normalize_name,
    normalize_phone,
    normalize_social_handle,
)
from leadgen.pilot_data import get_yekaterinburg_kitchens_pilot
from leadgen.pipeline.dedup import ingest_batch, run_stage1_funnel
from leadgen.pipeline.scorer import export_passed_batch, mark_lead_sent, score_leads_in_db
from leadgen.pipeline.site_auditor import run_async_audit_batch


def _print_compact(data: dict) -> None:
    print(json.dumps(data, ensure_ascii=False, indent=2))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python3 -m leadgen.cli",
        description="LeadGen — локальный модульный лид-генератор (SQLite + YAML, без платных API)",
    )
    parser.add_argument(
        "--config",
        default=None,
        help="Путь к config.yaml (по умолчанию leadgen/config.yaml)",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("init", help="Инициализировать SQLite БД и применить миграции")

    p_pilot = sub.add_parser(
        "seed-pilot",
        help="Прогнать Этап 1 на пилоте (Екатеринбург × Кухни на заказ)",
    )
    p_pilot.add_argument("--city", default=None)
    p_pilot.add_argument("--niche", default=None)

    p_pre = sub.add_parser("prefilter", help="Запустить быстрый SQL-префильтр (0 сетевых запросов)")
    p_pre.add_argument("--city", default=None)
    p_pre.add_argument("--niche", default=None)

    p_stats = sub.add_parser("stats", help="Компактная статистика БД и кэша")
    p_stats.add_argument("--city", default=None)
    p_stats.add_argument("--niche", default=None)

    p_check = sub.add_parser("check-cache", help="Проверить сущность в 60/90-дневном кэше")
    p_check.add_argument("--phone", default=None)
    p_check.add_argument("--website", default=None)
    p_check.add_argument("--telegram", default=None)
    p_check.add_argument("--name", default="")
    p_check.add_argument("--city", default="")

    p_exp = sub.add_parser("export", help="Выгрузить компактный ранжированный JSON-батч (Этап 4)")
    p_exp.add_argument("--limit", type=int, default=20)
    p_exp.add_argument("--out", default=None)
    p_exp.add_argument("--city", default=None)
    p_exp.add_argument("--niche", default=None)
    p_exp.add_argument("--min-score", type=int, default=0)
    p_exp.add_argument("--segment", default=None)
    p_exp.add_argument("--exclude-tech", action="store_true")

    p_score = sub.add_parser("score", help="Пересчитать финальный скоринг 0–20 по лидам в SQLite (Этап 4)")
    p_score.add_argument("--city", default=None)
    p_score.add_argument("--niche", default=None)

    p_sent = sub.add_parser("mark-sent", help="Зафиксировать отправку касания в outreach_log и статус SENT")
    p_sent.add_argument("--lead-id", type=int, required=True)
    p_sent.add_argument("--channel", required=True)
    p_sent.add_argument("--note", default=None)

    p_col = sub.add_parser("collect", help="Запустить коллектор Этапа 2 (osm / twogis / ymaps / vk / searxng)")
    p_col.add_argument(
        "--source",
        choices=("osm", "twogis", "ymaps", "vk", "searxng"),
        default="osm",
    )
    p_col.add_argument("--city", default=None)
    p_col.add_argument("--niche", default=None)
    p_col.add_argument("--limit", type=int, default=50)
    p_col.add_argument("--input-file", default=None, help="Путь к локальной выгрузке CSV/JSON (для twogis / ymaps)")

    sub.add_parser("collectors-status", help="Статус готовности коллекторов Этапа 2")

    p_audit = sub.add_parser(
        "audit",
        help="Запустить асинхронный аудит сайтов Этапа 3 (HTTP + опционально Playwright 390x844)",
    )
    p_audit.add_argument("--city", default=None)
    p_audit.add_argument("--niche", default=None)
    p_audit.add_argument("--limit", type=int, default=40)
    p_audit.add_argument(
        "--mobile-check",
        action="store_true",
        help="Включить выборочный 2-й фильтр Playwright (390x844) для пограничных сайтов",
    )
    p_audit.add_argument(
        "--discover",
        action="store_true",
        help="После аудита искать другие/реальные сайты у лидов без подтверждённого рабочего сайта",
    )

    p_disc = sub.add_parser(
        "discover-sites",
        help="Найти и проверить другие/реальные сайты компаний (SearXNG / DDG / Bing + парсинг ссылок)",
    )
    p_disc.add_argument("--city", default=None)
    p_disc.add_argument("--niche", default=None)
    p_disc.add_argument("--limit", type=int, default=None)
    p_disc.add_argument("--lead-id", type=int, default=None)

    args = parser.parse_args(argv)
    cfg = load_config(args.config)
    db_path = Path(cfg["project"]["db_path"])
    conn = init_db(db_path)

    try:
        if args.command == "init":
            _print_compact(
                {
                    "stage": "init",
                    "db_path": str(db_path),
                    "pilot": cfg.get("pilot", {}),
                    "stats": get_compact_stats(conn),
                }
            )
            return 0

        if args.command == "seed-pilot":
            city = args.city or cfg.get("pilot", {}).get("city", "Екатеринбург")
            niche = args.niche or cfg.get("pilot", {}).get("niche", "Кухни на заказ")
            items = get_yekaterinburg_kitchens_pilot()
            result = run_stage1_funnel(conn, items, cfg, city=city, niche=niche)
            _print_compact(
                {
                    "stage": "stage1_pilot",
                    "city": city,
                    "niche": niche,
                    **result,
                    "db_stats": get_compact_stats(conn, city=city, niche=niche),
                }
            )
            return 0

        if args.command == "prefilter":
            res = run_prefilter(conn, cfg, city=args.city, niche=args.niche)
            _print_compact({"stage": "prefilter", **res})
            return 0

        if args.command == "stats":
            _print_compact(get_compact_stats(conn, city=args.city, niche=args.niche))
            return 0

        if args.command == "check-cache":
            norm_phone = normalize_phone(args.phone)
            domain = normalize_domain(args.website)
            ws, _ = classify_website_url(args.website, cfg)
            social = normalize_social_handle(telegram=args.telegram, website_raw=args.website)
            keys = build_dedup_keys(
                source="manual",
                source_id=None,
                normalized_phone=norm_phone,
                domain=domain,
                social_handle=social,
                normalized_name=normalize_name(args.name),
                city=args.city,
                website_status=ws,
            )
            hit = find_fresh_cache_hit(conn, [k for k in keys if k[0] != "name_city"])
            _print_compact(
                {
                    "cached": bool(hit),
                    "normalized": {
                        "phone": norm_phone,
                        "domain": domain,
                        "website_status": ws,
                        "social_handle": social,
                    },
                    "hit": hit,
                }
            )
            return 0

        if args.command == "export":
            out_path = args.out or cfg["project"].get("default_export_path", "leadgen/batch_ready.json")
            res = export_passed_batch(
                conn,
                out_path,
                limit=args.limit,
                city=args.city,
                niche=args.niche,
                config=cfg,
                min_score=args.min_score,
                segment=args.segment,
                exclude_tech=bool(args.exclude_tech),
            )
            _print_compact({"stage": "export", **res})
            return 0

        if args.command == "score":
            res = score_leads_in_db(conn, cfg, city=args.city, niche=args.niche)
            _print_compact({"stage": "score", "city": args.city or "ALL", "niche": args.niche or "ALL", **res})
            return 0

        if args.command == "mark-sent":
            res = mark_lead_sent(conn, args.lead_id, args.channel, cfg, message_text=args.note)
            _print_compact({"stage": "mark_sent", **res})
            return 0

        if args.command == "collectors-status":
            _print_compact(
                {
                    "stage": "collectors_status",
                    "collectors": {
                        "osm": {"ready": True, "mode": "Overpass API (без ключей)"},
                        "twogis": {
                            "ready": True,
                            "cli_installed": bool(TwoGisCollector.find_cli_binary()),
                            "mode": "CLI parser-2gis + импорт CSV/JSON",
                        },
                        "ymaps": {
                            "ready": True,
                            "playwright_installed": YandexMapsCollector.is_playwright_available(),
                            "mode": "Playwright XHR/JSON + импорт JSON",
                        },
                        "vk": {
                            "ready": bool(os.environ.get("VK_TOKEN", "").strip()),
                            "mode": "Бесплатный VK API (требует VK_TOKEN в .env)",
                        },
                        "searxng": {
                            "ready": bool(os.environ.get("SEARXNG_URL", "").strip()),
                            "mode": "Локальный SearXNG JSON API (SEARXNG_URL)",
                        },
                    },
                }
            )
            return 0

        if args.command == "collect":
            city = args.city or cfg.get("pilot", {}).get("city", "Екатеринбург")
            niche = args.niche or cfg.get("pilot", {}).get("niche", "Кухни на заказ")
            if args.source == "osm":
                outcome = OsmOverpassCollector().collect(city=city, niche=niche, limit=args.limit)
            elif args.source == "twogis":
                outcome = TwoGisCollector().collect(
                    city=city, niche=niche, limit=args.limit, input_file=args.input_file
                )
            elif args.source == "ymaps":
                outcome = YandexMapsCollector().collect(
                    city=city, niche=niche, limit=args.limit, input_file=args.input_file
                )
            elif args.source == "vk":
                outcome = VkGroupsCollector().collect(city=city, niche=niche, limit=args.limit)
            else:
                outcome = SearchDorksCollector().collect(city=city, niche=niche, limit=args.limit)

            ingest_stats = ingest_batch(conn, outcome.items, cfg) if outcome.items else {
                "total": 0,
                "inserted": 0,
                "updated": 0,
                "cached": 0,
                "errors": 0,
            }
            pre_stats = run_prefilter(conn, cfg, city=city, niche=niche) if outcome.items else {
                "total": 0,
                "passed": 0,
                "skipped_by_reason": {},
            }
            log_collection_run(
                conn=conn,
                source=outcome.source,
                city=city,
                niche=niche,
                status=outcome.status,
                collected=len(outcome.items),
                inserted=ingest_stats["inserted"],
                cached=ingest_stats["cached"],
                passed=pre_stats["passed"],
                note=outcome.note,
            )
            _print_compact(
                {
                    "stage": "collect",
                    "source": outcome.source,
                    "status": outcome.status,
                    "city": city,
                    "niche": niche,
                    "collected": len(outcome.items),
                    "ingest": ingest_stats,
                    "prefilter": pre_stats,
                    "note": outcome.note,
                }
            )
            return 0

        if args.command == "audit":
            city = args.city
            niche = args.niche
            audit_summary = asyncio.run(
                run_async_audit_batch(
                    conn,
                    cfg,
                    city=city,
                    niche=niche,
                    limit=args.limit,
                    mobile_check=bool(args.mobile_check),
                )
            )
            discovery_summary = None
            if args.discover:
                discovery_summary = run_site_discovery_batch(
                    conn, cfg, city=city, niche=niche, limit=args.limit
                )
            _print_compact(
                {
                    "stage": "audit",
                    "city": city or "ALL",
                    "niche": niche or "ALL",
                    "mobile_check": bool(args.mobile_check),
                    **audit_summary,
                    **({"discovery": discovery_summary} if discovery_summary is not None else {}),
                    "db_stats": get_compact_stats(conn, city=city, niche=niche),
                }
            )
            return 0

        if args.command == "discover-sites":
            disc_summary = run_site_discovery_batch(
                conn,
                cfg,
                city=args.city,
                niche=args.niche,
                limit=args.limit,
                lead_id=args.lead_id,
            )
            _print_compact(
                {
                    "stage": "discover_sites",
                    "city": args.city or "ALL",
                    "niche": args.niche or "ALL",
                    **disc_summary,
                    "db_stats": get_compact_stats(conn, city=args.city, niche=args.niche),
                }
            )
            return 0

        return 1
    finally:
        conn.close()


if __name__ == "__main__":
    sys.exit(main())
```


## `leadgen/collectors/__init__.py`

```python
"""Коллекторы открытых источников без платных API (Этап 2)."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Protocol


@dataclass
class CollectionOutcome:
    source: str
    status: str  # OK | SKIPPED_NO_TOKEN | DEPENDENCY_MISSING | TECH_CAPTCHA | NETWORK_ERROR | INPUT_REQUIRED
    items: list[dict[str, Any]] = field(default_factory=list)
    note: str = ""


class Collector(Protocol):
    source_name: str

    def collect(self, city: str, niche: str, limit: int = 200) -> CollectionOutcome:
        ...
```


## `leadgen/collectors/search_dorks.py`

```python
"""Поисковый коллектор через локальный SearXNG (Этап 2): дорки конструкторов и поиск открытий."""

from __future__ import annotations

import json
import os
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlparse
from urllib.request import Request, urlopen

from leadgen.collectors import CollectionOutcome
from leadgen.normalize import normalize_domain

DEFAULT_BUILDER_DORK_DOMAINS = (
    "tilda.ws",
    "blizko.ru",
    "ucoz.ru",
    "nethouse.ru",
    "wixsite.com",
    "pulscen.ru",
)


def build_dork_queries(
    city: str,
    niche: str,
    builder_domains: tuple[str, ...] | list[str] = DEFAULT_BUILDER_DORK_DOMAINS,
) -> list[str]:
    """Формирует поисковые дорки для поиска устаревших конструкторов по городу и нише."""
    return [f'site:*.{dom} "{niche}" "{city}"' for dom in builder_domains[:6]]


def build_new_business_queries(city: str, niche: str) -> list[str]:
    """Формирует запросы для обнаружения недавно открывшихся компаний."""
    return [
        f'"мы открылись" {niche} {city}',
        f'"открытие нового" {niche} {city}',
        f'"новая студия" {niche} {city}',
    ]


def build_recheck_queries(company_name: str, city: str) -> list[str]:
    """Формирует запросы веб-перепроверки для отличия UNKNOWN от NO_WEBSITE_CONFIRMED."""
    return [
        f'"{company_name}" {city} официальный сайт',
        f'"{company_name}" {city} контакты',
        f'"{company_name}" {city} VK Telegram',
    ]


def parse_searxng_results(
    payload: dict[str, Any], city: str, niche: str, limit: int = 100
) -> list[dict[str, Any]]:
    """Преобразует JSON-ответ SearXNG в кандидаты LeadGen."""
    results = payload.get("results") or []
    items: list[dict[str, Any]] = []
    seen_domains: set[str] = set()

    for idx, entry in enumerate(results):
        if len(items) >= limit:
            break
        if not isinstance(entry, dict):
            continue
        url = str(entry.get("url") or "").strip()
        title = str(entry.get("title") or "").strip()
        if not url or not title:
            continue
        dom = normalize_domain(url)
        if not dom or dom in seen_domains:
            continue
        seen_domains.add(dom)

        items.append(
            {
                "source": "searxng",
                "source_id": f"searx:{dom}:{idx}",
                "name": title[:120],
                "city": city,
                "niche": niche,
                "address": None,
                "phone": None,
                "website": url,
                "telegram": url if dom in ("t.me", "telegram.me") else None,
                "whatsapp": None,
                "vk_url": url if dom in ("vk.com", "vk.ru") else None,
                "instagram_url": None,
                "rating": None,
                "reviews_count": 0,
            }
        )
    return items


class SearchDorksCollector:
    """Коллектор поисковых дорков через локальный SearXNG (без платных Search API)."""

    source_name = "searxng"

    def __init__(self, base_url: str | None = None) -> None:
        self.base_url = (base_url or os.environ.get("SEARXNG_URL") or "").strip().rstrip("/")

    def _validate_base_url(self) -> bool:
        if not self.base_url:
            return False
        parsed = urlparse(self.base_url)
        return parsed.scheme in ("http", "https") and bool(parsed.hostname)

    def collect(self, city: str, niche: str, limit: int = 50) -> CollectionOutcome:
        if not self._validate_base_url():
            return CollectionOutcome(
                source=self.source_name,
                status="SKIPPED_NO_TOKEN",
                note="Задайте SEARXNG_URL в .env (например http://localhost:8888) для поиска по доркам",
            )

        collected: list[dict[str, Any]] = []
        queries = build_dork_queries(city, niche)[:3]
        for q in queries:
            if len(collected) >= limit:
                break
            url = f"{self.base_url}/search?{urlencode({'q': q, 'format': 'json', 'language': 'ru'})}"
            req = Request(url, headers={"User-Agent": "LeadGen-Local-Stage2/0.2"})
            try:
                with urlopen(req, timeout=10) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                    collected.extend(
                        parse_searxng_results(data, city=city, niche=niche, limit=limit - len(collected))
                    )
            except (HTTPError, URLError, TimeoutError, json.JSONDecodeError) as exc:
                if not collected:
                    return CollectionOutcome(
                        source=self.source_name,
                        status="NETWORK_ERROR",
                        note=f"Локальный SearXNG недоступен ({self.base_url}): {exc}",
                    )
                break

        return CollectionOutcome(
            source=self.source_name,
            status="OK",
            items=collected[:limit],
            note=f"Найдено {len(collected[:limit])} кандидатов через SearXNG ({len(queries)} дорков)",
        )
```


## `leadgen/collectors/site_finder.py`

```python
"""Модуль поиска и верификации реальных сайтов компаний (Этап 2/3, без платных API).

Решает две задачи:
1. Находит реальный рабочий сайт компании, если в картах указан только VK/Taplink/Avito,
   битый старый поддомен (например *.tilda.ws с 404) или сайт вообще не заполнен.
2. Извлекает недостающие контакты (Telegram / WhatsApp / VK / Instagram) со страниц компании
   и верифицирует найденный сайт перед пересчётом аудита и скоринга.
"""

from __future__ import annotations

import base64
import importlib.util
import json
import os
import re
import sqlite3
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, quote_plus, urljoin, urlparse
from urllib.request import Request, urlopen

from leadgen.db import enrich_lead_missing_fields, utc_now, utc_now_iso
from leadgen.normalize import (
    extract_social_contacts_from_html,
    normalize_domain,
    normalize_name,
    normalize_phone,
)
from leadgen.pipeline.freshness import assess_freshness
from leadgen.pipeline.scorer import score_leads_in_db
from leadgen.pipeline.site_auditor import (
    PARKED_MARKERS,
    AuditResult,
    evaluate_audit_signals,
    fetch_public_url_sync,
    is_captcha_wall,
    save_audit_to_db,
)

# Каталоги, агрегаторы, карты и отзовики, которые не являются сайтом самой компании
EXCLUDED_DISCOVERY_DOMAINS = {
    "2gis.ru",
    "yandex.ru",
    "yandex.com",
    "ya.ru",
    "google.com",
    "google.ru",
    "bing.com",
    "duckduckgo.com",
    "cataloxy.ru",
    "zoon.ru",
    "flamp.ru",
    "yell.ru",
    "rusprofile.ru",
    "list-org.com",
    "companies.rbc.ru",
    "sbis.ru",
    "checko.ru",
    "orgzz.ru",
    "asktel.ru",
    "spravker.ru",
    "sprav.co",
    "2pos.ru",
    "jsprav.ru",
    "yp.ru",
    "firmika.ru",
    "kleos.ru",
    "otzovik.com",
    "irecommend.ru",
    "mebelfirm.ru",
    "101-magazin.ru",
    "katalog-mebeli.ru",
    "spravka.city",
    "gmstar.ru",
    "orgpage.ru",
    "b2b-project.ru",
    "avito.ru",
    "youla.ru",
    "ozon.ru",
    "wildberries.ru",
    "profi.ru",
    "vk.com",
    "vk.ru",
    "t.me",
    "telegram.me",
    "wa.me",
    "api.whatsapp.com",
    "instagram.com",
    "ok.ru",
    "youtube.com",
    "youtu.be",
    "dzen.ru",
    "wikipedia.org",
    "taplink.cc",
    "mssg.me",
    "linktr.ee",
    "hipolink.net",
    "hipolink.me",
    "meconnect.ru",
    "aqulas.ru",
    "yclients.com",
    "dikidi.net",
    "dikidi.ru",
}

GENERIC_NICHE_TOKENS = {
    "кухни",
    "кухня",
    "кухонь",
    "мебель",
    "мебели",
    "мебельная",
    "мебельный",
    "мебельное",
    "производство",
    "мастерская",
    "ателье",
    "салон",
    "студия",
    "фабрика",
    "компания",
    "магазин",
    "заказ",
    "на",
    "по",
    "и",
    "в",
    "екб",
    "екатеринбург",
}

_TRANSLIT_MAP = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "e",
    "ж": "zh", "з": "z", "и": "i", "й": "y", "к": "k", "л": "l", "м": "m",
    "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u",
    "ф": "f", "х": "h", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "sch",
    "ъ": "", "ы": "y", "ь": "", "э": "e", "ю": "yu", "я": "ya",
}

_SEARCH_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "ru-RU,ru;q=0.9,en;q=0.8",
}


@dataclass
class SearchCandidate:
    url: str
    domain: str
    title: str = ""
    snippet: str = ""
    origin: str = "search"  # page_link | searxng | ddg_lite | bing


@dataclass
class SiteDiscoveryResult:
    lead_id: int | None
    found_url: str | None = None
    found_domain: str | None = None
    match_score: int = 0
    match_reasons: list[str] = field(default_factory=list)
    audit: AuditResult | None = None
    extracted_contacts: dict[str, str] = field(default_factory=dict)
    search_succeeded: bool = False
    candidates_checked: int = 0
    source_origin: str | None = None


def transliterate_ru(text: str) -> list[str]:
    """Возвращает варианты латинской транслитерации русского токена (включая v/w, c/k)."""
    low = text.lower().strip()
    base = "".join(_TRANSLIT_MAP.get(ch, ch) for ch in low)
    base = re.sub(r"[^a-z0-9]", "", base)
    if not base:
        return []
    variants = {base}
    if "k" in base:
        variants.add(base.replace("k", "c"))
    if "v" in base:
        variants.add(base.replace("v", "w"))
    if "y" in base:
        variants.add(base.replace("y", "i"))
    return sorted(variants)


def extract_brand_tokens(name: str) -> list[str]:
    """Выделяет значимые брендовые слова из названия компании."""
    norm = normalize_name(name)
    tokens = [t for t in norm.split() if len(t) >= 3 and t not in GENERIC_NICHE_TOKENS]
    if not tokens:
        tokens = [t for t in norm.split() if len(t) >= 2]
    return tokens


def _is_excluded_domain(domain: str | None, exclude_domain: str | None = None) -> bool:
    if not domain:
        return True
    d = domain.lower().strip()
    if exclude_domain and (d == exclude_domain.lower() or d.endswith("." + exclude_domain.lower())):
        return True
    for ex in EXCLUDED_DISCOVERY_DOMAINS:
        if d == ex or d.endswith("." + ex):
            return True
    return False


def extract_external_links_from_html(
    html: str, base_url: str, exclude_domain: str | None = None
) -> list[str]:
    """Извлекает внешние ссылки на потенциальный сайт компании со страницы (VK, Taplink и др.)."""
    if not html:
        return []
    seen_domains: set[str] = set()
    urls: list[str] = []
    for m in re.finditer(r'href\s*=\s*["\'](https?://[^"\'\s<>]+)["\']', html[:200_000], re.I):
        raw = m.group(1).strip()
        dom = normalize_domain(raw)
        if not dom or dom in seen_domains:
            continue
        if _is_excluded_domain(dom, exclude_domain=exclude_domain):
            continue
        base_dom = normalize_domain(base_url)
        if base_dom and dom == base_dom:
            continue
        if any(raw.lower().endswith(ext) for ext in (".css", ".js", ".png", ".jpg", ".svg", ".ico", ".woff2")):
            continue
        seen_domains.add(dom)
        urls.append(raw)
    return urls[:8]


def build_site_search_queries(
    name: str, city: str, niche: str, phone: str | None = None
) -> list[str]:
    """Формирует компактный набор запросов для поиска реального сайта компании."""
    brand_tokens = extract_brand_tokens(name)
    brand_phrase = " ".join(brand_tokens) if brand_tokens else normalize_name(name) or name
    niche_word = (niche or "").split()[0].lower() if niche else ""
    queries: list[str] = []

    if name.strip():
        queries.append(f"{name.strip()} {city}")
    if brand_phrase:
        niche_hint = "мебельная фабрика" if "кухн" in (niche or "").lower() else niche_word
        q2 = f"{brand_phrase} {niche_hint} {city}".strip()
        if q2 not in queries:
            queries.append(q2)
    if brand_phrase and brand_phrase != name.strip().lower():
        q3 = f"{brand_phrase} {city} сайт".strip()
        if q3 not in queries:
            queries.append(q3)

    norm_phone = normalize_phone(phone)
    if norm_phone and len(norm_phone) >= 8:
        digits = re.sub(r"\D+", "", norm_phone)
        last7 = digits[-7:]
        formatted = f"{last7[:3]}-{last7[3:5]}-{last7[5:]}"
        queries.append(f'"{formatted}" {city}')

    return queries[:3]


def _http_search_request(url: str, data: dict[str, str] | None = None, timeout: float = 10.0) -> tuple[int, str]:
    if importlib.util.find_spec("httpx"):
        import httpx  # type: ignore

        with httpx.Client(timeout=timeout, follow_redirects=True, headers=_SEARCH_HEADERS) as client:
            resp = client.post(url, data=data) if data is not None else client.get(url)
            return resp.status_code, resp.text

    from urllib.parse import urlencode

    encoded = urlencode(data).encode("utf-8") if data is not None else None
    req = Request(url, data=encoded, headers=_SEARCH_HEADERS, method="POST" if data else "GET")
    with urlopen(req, timeout=timeout) as resp:
        return int(resp.status), resp.read(250_000).decode("utf-8", errors="replace")


def parse_ddg_lite_html(html: str) -> list[SearchCandidate]:
    """Парсит выдачу DuckDuckGo Lite без обязательной зависимости от внешних SDK."""
    if not html:
        return []
    candidates: list[SearchCandidate] = []
    if importlib.util.find_spec("bs4"):
        from bs4 import BeautifulSoup  # type: ignore

        soup = BeautifulSoup(html, "html.parser")
        for a in soup.select("a.result-link"):
            href = str(a.get("href") or "").strip()
            title = a.get_text(" ", strip=True)
            dom = normalize_domain(href)
            if not dom:
                continue
            snippet = ""
            tr = a.find_parent("tr")
            if tr and tr.find_next_sibling("tr"):
                sn_td = tr.find_next_sibling("tr").select_one("td.result-snippet")
                if sn_td:
                    snippet = sn_td.get_text(" ", strip=True)
            candidates.append(SearchCandidate(url=href, domain=dom, title=title, snippet=snippet, origin="ddg_lite"))
        return candidates

    for m in re.finditer(r'<a[^>]+class=["\'][^"\']*result-link[^"\']*["\'][^>]+href=["\']([^"\']+)["\'][^>]*>(.*?)</a>', html, re.I | re.S):
        href = m.group(1).strip()
        title = re.sub(r"<[^>]+>", " ", m.group(2)).strip()
        dom = normalize_domain(href)
        if dom:
            candidates.append(SearchCandidate(url=href, domain=dom, title=title, origin="ddg_lite"))
    return candidates


def _decode_bing_redirect(href: str) -> str:
    if "bing.com/ck/a" not in href:
        return href
    qs = parse_qs(urlparse(href).query)
    u = qs.get("u", [""])[0]
    if u.startswith("a1"):
        raw = u[2:]
        raw += "=" * (-len(raw) % 4)
        try:
            return base64.urlsafe_b64decode(raw).decode("utf-8", errors="ignore") or href
        except Exception:
            return href
    return href


def parse_bing_html(html: str) -> list[SearchCandidate]:
    """Парсит органическую выдачу Bing."""
    if not html or not importlib.util.find_spec("bs4"):
        return []
    from bs4 import BeautifulSoup  # type: ignore

    soup = BeautifulSoup(html, "html.parser")
    candidates: list[SearchCandidate] = []
    for li in soup.select("li.b_algo"):
        a = li.select_one("h2 a")
        if not a:
            continue
        href = _decode_bing_redirect(str(a.get("href") or "").strip())
        dom = normalize_domain(href)
        if not dom:
            continue
        title = a.get_text(" ", strip=True)
        snip_el = li.select_one(".b_caption p")
        snippet = snip_el.get_text(" ", strip=True) if snip_el else ""
        candidates.append(SearchCandidate(url=href, domain=dom, title=title, snippet=snippet, origin="bing"))
    return candidates


def search_web_candidates(
    queries: list[str],
    exclude_domain: str | None = None,
    searxng_url: str | None = None,
    max_candidates: int = 5,
) -> tuple[list[SearchCandidate], bool]:
    """Ищет кандидатов сайтов через SearXNG (если задан) -> DuckDuckGo Lite -> Bing."""
    sx_url = (searxng_url or os.environ.get("SEARXNG_URL") or "").strip().rstrip("/")
    seen_domains: set[str] = set()
    collected: list[SearchCandidate] = []
    search_ok = False

    def _add_candidates(raw_list: list[SearchCandidate]) -> None:
        for cand in raw_list:
            if len(collected) >= max_candidates:
                break
            if _is_excluded_domain(cand.domain, exclude_domain=exclude_domain):
                continue
            if cand.domain in seen_domains:
                continue
            seen_domains.add(cand.domain)
            collected.append(cand)

    for idx, q in enumerate(queries):
        if len(collected) >= max_candidates:
            break
        if sx_url:
            try:
                status, body = _http_search_request(
                    f"{sx_url}/search?q={quote_plus(q)}&format=json&language=ru",
                    timeout=5.0,
                )
                if status == 200:
                    search_ok = True
                    payload = json.loads(body)
                    sx_items = [
                        SearchCandidate(
                            url=str(r.get("url") or ""),
                            domain=normalize_domain(r.get("url")) or "",
                            title=str(r.get("title") or ""),
                            snippet=str(r.get("content") or ""),
                            origin="searxng",
                        )
                        for r in (payload.get("results") or [])
                        if isinstance(r, dict)
                    ]
                    _add_candidates([c for c in sx_items if c.domain])
                    if collected:
                        continue
            except Exception:
                pass

        # DuckDuckGo Lite
        ddg_found_any = False
        try:
            if idx > 0:
                time.sleep(0.25)
            status, body = _http_search_request(
                "https://lite.duckduckgo.com/lite/",
                data={"q": q, "kl": "ru-ru"},
                timeout=6.0,
            )
            if status in (200, 202):
                parsed = parse_ddg_lite_html(body)
                if parsed:
                    search_ok = True
                    ddg_found_any = True
                    _add_candidates(parsed)
        except (HTTPError, URLError, TimeoutError, Exception):
            pass

        # Fallback: Bing (только если DDG ничего не вернул по этому запросу)
        if not ddg_found_any:
            try:
                status, body = _http_search_request(
                    f"https://www.bing.com/search?q={quote_plus(q)}&setlang=ru&cc=RU",
                    timeout=6.0,
                )
                if status == 200:
                    parsed_b = parse_bing_html(body)
                    if parsed_b:
                        search_ok = True
                        _add_candidates(parsed_b)
            except Exception:
                pass

    return collected, search_ok


def verify_candidate_ownership(
    *,
    candidate: SearchCandidate,
    final_url: str,
    html: str,
    lead: dict[str, Any],
) -> tuple[int, list[str]]:
    """Проверяет, принадлежит ли найденный сайт именно этой компании (anti-namesake guard)."""
    score = 0
    reasons: list[str] = []
    html_low = html[:120_000].lower()
    snip_low = f"{candidate.title} {candidate.snippet}".lower()
    final_dom = normalize_domain(final_url) or candidate.domain

    title_match = re.search(r"<title[^>]*>(.*?)</title>", html[:30_000], re.I | re.S)
    title_text = re.sub(r"\s+", " ", title_match.group(1)).strip().lower() if title_match else ""
    h1_match = re.search(r"<h1[^>]*>(.*?)</h1>", html[:50_000], re.I | re.S)
    h1_text = re.sub(r"<[^>]+>", " ", h1_match.group(1)).strip().lower() if h1_match else ""
    heading_text = f"{title_text} {h1_text}"

    # 1. Совпадение телефона на сайте (+6)
    norm_phone = normalize_phone(lead.get("normalized_phone") or lead.get("phone") or lead.get("raw_phone"))
    if norm_phone:
        digits_phone = re.sub(r"\D+", "", norm_phone)
        html_digits = re.sub(r"\D+", "", html[:120_000])
        if (len(digits_phone) >= 10 and digits_phone[-10:] in html_digits) or (
            len(digits_phone) >= 7 and digits_phone[-7:] in html_digits
        ):
            score += 6
            reasons.append("совпал телефон компании (+6)")

    # 2. Совпадение соцсети/мессенджера компании в HTML (+5)
    for col in ("telegram", "vk_url", "instagram_url"):
        val = str(lead.get(col) or "").strip().lower()
        handle = val.rsplit("/", 1)[-1].lstrip("@") if val else ""
        if len(handle) >= 4 and handle in html_low:
            score += 5
            reasons.append(f"найдена ссылка {col}:{handle} (+5)")
            break

    # 3. Совпадение улицы/дома из адреса (+4)
    address = str(lead.get("address") or "").strip().lower()
    if address:
        addr_tokens = [t for t in re.findall(r"[а-яёa-z0-9]+", address) if len(t) >= 4 and t not in ("улица", "проспект", "переулок", "бульвар")]
        house_nums = re.findall(r"\b\d+[а-яa-z]?\b", address)
        if addr_tokens and house_nums and any(t in html_low for t in addr_tokens) and any(h in html_low for h in house_nums):
            score += 4
            reasons.append("совпал адрес на сайте (+4)")

    # 4. Бренд-токен в домене или заголовке + контекст ниши/города
    brand_tokens = extract_brand_tokens(str(lead.get("name") or ""))
    city = str(lead.get("city") or "").strip().lower()
    city_stem = city[:6] if len(city) >= 6 else city
    niche_tokens = [t[:4] for t in re.findall(r"[а-яёa-z]+", str(lead.get("niche") or "").lower()) if len(t) >= 4]
    if "кухн" in str(lead.get("niche") or "").lower():
        niche_tokens.extend(["кухн", "мебел"])

    dom_matched = False
    for tok in brand_tokens:
        trans = transliterate_ru(tok)
        if any(len(v) >= 4 and v in final_dom for v in trans) or (len(tok) >= 4 and tok in final_dom):
            dom_matched = True
            break

    niche_match = any(nt in heading_text or nt in html_low[:30_000] or nt in snip_low for nt in niche_tokens)
    city_match = bool(city_stem and (city_stem in html_low or city_stem in snip_low or city_stem in candidate.url.lower()))

    if dom_matched and niche_match:
        score += 4
        reasons.append(f"бренд и ниша в домене {final_dom} (+4)")
    elif dom_matched and city_match:
        score += 3
        reasons.append(f"бренд в домене {final_dom} и город (+3)")
    elif brand_tokens and any(tok in heading_text for tok in brand_tokens if len(tok) >= 4) and niche_match:
        url_path = (urlparse(final_url).path or "/").strip("/")
        # Чужой домен с глубоким путём каталога/статьи (напр. boyard.biz/catalog/...) не считаем сайтом компании
        if not url_path or url_path in ("index.html", "index.php", "about", "contacts", "kontakty"):
            score += 3
            reasons.append("бренд и ниша на главной странице (+3)")
        else:
            score += 1
            reasons.append("совпадение на внутренней странице стороннего домена (+1)")

    if city_match and score > 0:
        score += 1
        reasons.append(f"подтверждён город {lead.get('city')} (+1)")

    return score, reasons


def _rank_candidate_priority(cand: SearchCandidate, brand_tokens: list[str]) -> tuple[int, int]:
    """Сортирует кандидатов: сначала домены с брендом, затем по наличию бренда в заголовке."""
    dom = cand.domain.lower()
    title_low = f"{cand.title} {cand.snippet}".lower()
    dom_hit = 0
    for tok in brand_tokens:
        if (len(tok) >= 4 and tok in dom) or any(len(v) >= 4 and v in dom for v in transliterate_ru(tok)):
            dom_hit = 2
            break
    title_hit = 1 if any(len(tok) >= 3 and tok in title_low for tok in brand_tokens) else 0
    origin_bonus = 1 if cand.origin == "page_link" else 0
    return (-(dom_hit * 2 + title_hit + origin_bonus), len(dom))


def discover_lead_website(
    lead: dict[str, Any],
    config: dict[str, Any],
    searxng_url: str | None = None,
    timeout_sec: float = 6.0,
) -> SiteDiscoveryResult:
    """Ищет реальный рабочий сайт компании (из её страниц и через веб-поиск) и аудирует его."""
    lead_id = int(lead["id"]) if lead.get("id") is not None else None
    current_domain = normalize_domain(lead.get("website_raw"))
    result = SiteDiscoveryResult(lead_id=lead_id)
    candidates: list[SearchCandidate] = []
    seen_domains: set[str] = set()

    # 1. Проверяем уже известные страницы компании (VK / Taplink / текущий URL), чтобы извлечь внешние ссылки и контакты
    for raw_link in (lead.get("website_raw"), lead.get("vk_url")):
        if not raw_link:
            continue
        fetched_own = fetch_public_url_sync(str(raw_link), timeout_sec=min(timeout_sec, 4.0))
        html_own = str(fetched_own.get("html") or "")
        if html_own:
            contacts = extract_social_contacts_from_html(html_own)
            for k, v in contacts.items():
                result.extracted_contacts.setdefault(k, v)
            for ext_url in extract_external_links_from_html(
                html_own, str(fetched_own.get("final_url") or raw_link), exclude_domain=current_domain
            ):
                dom = normalize_domain(ext_url)
                if dom and dom not in seen_domains:
                    seen_domains.add(dom)
                    candidates.append(SearchCandidate(url=ext_url, domain=dom, origin="page_link"))

    # 2. Веб-поиск по названию, городу, нише и телефону
    queries = build_site_search_queries(
        name=str(lead.get("name") or ""),
        city=str(lead.get("city") or ""),
        niche=str(lead.get("niche") or ""),
        phone=lead.get("normalized_phone") or lead.get("raw_phone") or lead.get("phone"),
    )
    searched, search_ok = search_web_candidates(
        queries,
        exclude_domain=current_domain,
        searxng_url=searxng_url,
        max_candidates=6,
    )
    result.search_succeeded = search_ok
    for cand in searched:
        if cand.domain not in seen_domains:
            seen_domains.add(cand.domain)
            candidates.append(cand)

    # Приоритизируем домены с совпадением бренда и проверяем кандидатов параллельно
    brand_tokens = extract_brand_tokens(str(lead.get("name") or ""))
    candidates.sort(key=lambda c: _rank_candidate_priority(c, brand_tokens))
    top_candidates = candidates[:5]

    fetched_list: list[dict[str, Any]] = []
    if top_candidates:
        with ThreadPoolExecutor(max_workers=min(5, len(top_candidates))) as pool:
            fetched_list = list(
                pool.map(lambda c: fetch_public_url_sync(c.url, timeout_sec=max(timeout_sec, 7.0)), top_candidates)
            )

    # 3. Верифицируем полученные ответы
    best: tuple[int, SearchCandidate, dict[str, Any], list[str]] | None = None
    for cand, fetched in zip(top_candidates, fetched_list):
        result.candidates_checked += 1
        http_status = fetched.get("http_status")
        html = str(fetched.get("html") or "")
        if fetched.get("tech_error") or (http_status is not None and http_status >= 400):
            continue
        if is_captcha_wall(html) or any(m in html[:60_000].lower() for m in PARKED_MARKERS):
            continue

        final_url = str(fetched.get("final_url") or cand.url)
        final_dom = normalize_domain(final_url)
        if _is_excluded_domain(final_dom, exclude_domain=current_domain):
            continue

        match_score, reasons = verify_candidate_ownership(
            candidate=cand,
            final_url=final_url,
            html=html,
            lead=lead,
        )
        if match_score >= 4 and (best is None or match_score > best[0]):
            best = (match_score, cand, fetched, reasons)
            if match_score >= 6:
                break

    if best:
        match_score, cand, fetched, reasons = best
        final_url = str(fetched.get("final_url") or cand.url)
        html = str(fetched.get("html") or "")
        for k, v in extract_social_contacts_from_html(html).items():
            result.extracted_contacts.setdefault(k, v)

        freshness = assess_freshness(
            first_review_date=lead.get("first_review_date"),
            last_review_date=lead.get("last_review_date"),
            reviews_count=int(lead.get("reviews_count") or 0),
            config=config,
        )
        audit = evaluate_audit_signals(
            url=final_url,
            html=html,
            http_status=fetched.get("http_status"),
            has_https=bool(fetched.get("has_https")),
            ssl_valid=bool(fetched.get("ssl_valid")),
            ttfb_ms=fetched.get("ttfb_ms"),
            config=config,
            is_active_business=freshness.is_active_business or int(lead.get("reviews_count") or 0) > 0,
            tech_error=fetched.get("tech_error"),
        )
        result.found_url = final_url
        result.found_domain = audit.domain
        result.match_score = match_score
        result.match_reasons = reasons
        result.audit = audit
        result.source_origin = cand.origin

    return result


def run_site_discovery_batch(
    conn: sqlite3.Connection,
    config: dict[str, Any],
    city: str | None = None,
    niche: str | None = None,
    limit: int | None = None,
    lead_id: int | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Ищет реальные/другие сайты для отобранных лидов и обновляет БД + аудит + скоринг."""
    current = now or utc_now()
    now_iso = utc_now_iso(current)
    max_items = int(limit or config.get("limits", {}).get("web_recheck_top_n", 40))
    timeout_sec = float(config.get("thresholds", {}).get("httpx_timeout_sec", 6))

    if lead_id is not None:
        rows = conn.execute("SELECT * FROM leads WHERE id = ?", (int(lead_id),)).fetchall()
    else:
        clauses = [
            "pipeline_status IN ('NEW', 'PASSED')",
            "website_status IN ('UNKNOWN', 'SOCIAL_ONLY', 'LINK_AGGREGATOR_ONLY', 'MARKETPLACE_ONLY', 'BROKEN_WEBSITE', 'OUTDATED_WEBSITE', 'TECH_HTTP_403', 'TECH_ACCESS_ERROR', 'TECH_TIMEOUT', 'TECH_CAPTCHA')",
        ]
        params: list[Any] = []
        if city:
            clauses.append("city = ?")
            params.append(city)
        if niche:
            clauses.append("niche = ?")
            params.append(niche)
        params.append(max_items)
        rows = conn.execute(
            f"SELECT * FROM leads WHERE {' AND '.join(clauses)} ORDER BY score DESC, id ASC LIMIT ?",
            params,
        ).fetchall()

    summary: dict[str, Any] = {
        "checked": 0,
        "found_other_site": 0,
        "skipped_good_site": 0,
        "updated_outdated_site": 0,
        "confirmed_no_website": 0,
        "contacts_enriched": 0,
        "matches": [],
    }
    if not rows:
        return summary

    for row in rows:
        lead_d = dict(row)
        disc = discover_lead_website(lead_d, config, timeout_sec=max(6.0, timeout_sec))
        summary["checked"] += 1

        if disc.extracted_contacts:
            changed = enrich_lead_missing_fields(
                conn,
                int(row["id"]),
                telegram=disc.extracted_contacts.get("telegram"),
                whatsapp=disc.extracted_contacts.get("whatsapp"),
                vk_url=disc.extracted_contacts.get("vk_url"),
                instagram_url=disc.extracted_contacts.get("instagram_url"),
                now_iso=now_iso,
            )
            if changed:
                summary["contacts_enriched"] += 1

        if disc.found_url and disc.audit:
            conn.execute(
                "UPDATE leads SET website_raw = ?, domain = ?, updated_at = ? WHERE id = ?",
                (disc.found_url, disc.audit.domain, now_iso, int(row["id"])),
            )
            conn.commit()
            refreshed_row = conn.execute("SELECT * FROM leads WHERE id = ?", (int(row["id"]),)).fetchone()
            saved = save_audit_to_db(conn, refreshed_row, disc.audit, config, now=current)
            summary["found_other_site"] += 1
            if saved["pipeline_status"] == "SKIP_GOOD_SITE":
                summary["skipped_good_site"] += 1
            elif saved["website_status"] in ("OUTDATED_WEBSITE", "BROKEN_WEBSITE"):
                summary["updated_outdated_site"] += 1
            summary["matches"].append(
                {
                    "lead_id": int(row["id"]),
                    "name": row["name"],
                    "previous_website": row["website_raw"],
                    "found_url": disc.found_url,
                    "website_status": saved["website_status"],
                    "pipeline_status": saved["pipeline_status"],
                    "match_score": disc.match_score,
                    "reasons": disc.match_reasons,
                }
            )
        elif disc.search_succeeded and not row["website_raw"] and row["website_status"] == "UNKNOWN":
            conn.execute(
                "UPDATE leads SET website_status = 'NO_WEBSITE_CONFIRMED', updated_at = ? WHERE id = ?",
                (now_iso, int(row["id"])),
            )
            conn.commit()
            summary["confirmed_no_website"] += 1

    score_leads_in_db(conn, config, city=city, niche=niche, now=current)
    return summary
```


## `leadgen/collectors/twogis.py`

```python
"""Коллектор 2ГИС (Этап 2): CLI-обёртка над parser-2gis-new + импорт CSV/JSON выгрузок в SQLite."""

from __future__ import annotations

import csv
import io
import json
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any
from urllib.parse import quote

from leadgen.collectors import CollectionOutcome


def _first_non_empty(row: dict[str, Any], keys: tuple[str, ...]) -> str | None:
    lower_map = {str(k).strip().lower(): v for k, v in row.items()}
    for key in keys:
        val = lower_map.get(key.lower())
        if val is not None and str(val).strip():
            return str(val).strip()
    return None


def _parse_float(raw: str | None) -> float | None:
    if not raw:
        return None
    try:
        return float(raw.replace(",", ".").strip())
    except ValueError:
        return None


def _parse_int(raw: str | None) -> int:
    if not raw:
        return 0
    digits = "".join(ch for ch in str(raw) if ch.isdigit())
    return int(digits) if digits else 0


def _split_contacts_from_links(raw_links: str | None) -> dict[str, str | None]:
    result: dict[str, str | None] = {
        "telegram": None,
        "whatsapp": None,
        "vk_url": None,
        "instagram_url": None,
        "website": None,
    }
    if not raw_links:
        return result
    parts = [p.strip() for p in raw_links.replace(";", ",").split(",") if p.strip()]
    for part in parts:
        low = part.lower()
        if "t.me/" in low or "telegram.me/" in low or part.startswith("@"):
            result["telegram"] = result["telegram"] or part
        elif "wa.me/" in low or "whatsapp.com" in low:
            result["whatsapp"] = result["whatsapp"] or part
        elif "vk.com/" in low or "vk.ru/" in low:
            result["vk_url"] = result["vk_url"] or part
        elif "instagram.com/" in low:
            result["instagram_url"] = result["instagram_url"] or part
        elif not result["website"]:
            result["website"] = part
    return result


def normalize_twogis_record(
    raw: dict[str, Any], city: str, niche: str, index: int = 0
) -> dict[str, Any] | None:
    """Преобразует строку CSV/JSON из parser-2gis-new в унифицированную карточку LeadGen."""
    name = _first_non_empty(
        raw,
        ("наименование", "название", "name", "title", "company", "organization"),
    )
    if not name:
        return None

    source_id = _first_non_empty(raw, ("id", "source_id", "2gis_id", "url", "ссылка")) or f"2gis_{city}_{index}"
    address = _first_non_empty(raw, ("адрес", "address", "full_address"))
    phone = _first_non_empty(raw, ("телефон", "телефоны", "phone", "phones"))
    if phone and "," in phone:
        phone = phone.split(",")[0].strip()

    website = _first_non_empty(raw, ("веб-сайт", "сайт", "website", "site", "url_site"))
    telegram = _first_non_empty(raw, ("telegram", "телеграм", "tg"))
    whatsapp = _first_non_empty(raw, ("whatsapp", "ватсап", "wa"))
    vk_url = _first_non_empty(raw, ("vkontakte", "вконтакте", "vk", "vk_url"))
    instagram_url = _first_non_empty(raw, ("instagram", "инстаграм", "ig", "instagram_url"))

    # Если все ссылки свалены в одну колонку website / socials
    extra_links = _split_contacts_from_links(website)
    telegram = telegram or extra_links["telegram"]
    whatsapp = whatsapp or extra_links["whatsapp"]
    vk_url = vk_url or extra_links["vk_url"]
    instagram_url = instagram_url or extra_links["instagram_url"]
    if extra_links["website"]:
        website = extra_links["website"]
    elif website and ("," in website or ";" in website):
        website = vk_url or telegram or whatsapp or instagram_url or None

    rating = _parse_float(_first_non_empty(raw, ("рейтинг", "rating")))
    reviews_count = _parse_int(_first_non_empty(raw, ("количество отзывов", "отзывы", "reviews", "reviews_count")))
    first_review_date = _first_non_empty(raw, ("first_review_date", "дата первого отзыва"))
    last_review_date = _first_non_empty(raw, ("last_review_date", "дата последнего отзыва"))
    parsed_city = _first_non_empty(raw, ("город", "city")) or city

    return {
        "source": "twogis",
        "source_id": source_id,
        "name": name,
        "city": parsed_city,
        "niche": niche,
        "address": address,
        "phone": phone,
        "website": website,
        "telegram": telegram,
        "whatsapp": whatsapp,
        "vk_url": vk_url,
        "instagram_url": instagram_url,
        "rating": rating,
        "reviews_count": reviews_count,
        "first_review_date": first_review_date,
        "last_review_date": last_review_date,
    }


def parse_twogis_csv(csv_text: str, city: str, niche: str, limit: int = 200) -> list[dict[str, Any]]:
    """Парсит CSV-выгрузку parser-2gis-new (поддерживает разделители ';' и ',')."""
    sample = csv_text[:2048]
    delimiter = ";" if sample.count(";") >= sample.count(",") else ","
    reader = csv.DictReader(io.StringIO(csv_text), delimiter=delimiter)
    items: list[dict[str, Any]] = []
    for idx, row in enumerate(reader):
        if len(items) >= limit:
            break
        normalized = normalize_twogis_record(row, city=city, niche=niche, index=idx)
        if normalized:
            items.append(normalized)
    return items


def parse_twogis_json(json_text: str, city: str, niche: str, limit: int = 200) -> list[dict[str, Any]]:
    """Парсит JSON-выгрузку parser-2gis-new."""
    payload = json.loads(json_text)
    rows = payload if isinstance(payload, list) else payload.get("items") or payload.get("results") or []
    items: list[dict[str, Any]] = []
    for idx, row in enumerate(rows):
        if len(items) >= limit:
            break
        if not isinstance(row, dict):
            continue
        normalized = normalize_twogis_record(row, city=city, niche=niche, index=idx)
        if normalized:
            items.append(normalized)
    return items


class TwoGisCollector:
    """Интеграция с опенсорсным parser-2gis / parser-2gis-new (CLI или файл выгрузки)."""

    source_name = "twogis"

    CITY_SLUGS = {
        "Екатеринбург": "ekaterinburg",
        "Челябинск": "chelyabinsk",
        "Казань": "kazan",
        "Уфа": "ufa",
        "Пермь": "perm",
        "Самара": "samara",
        "Новосибирск": "novosibirsk",
        "Нижний Новгород": "n_novgorod",
        "Краснодар": "krasnodar",
        "Ростов-на-Дону": "rostov",
        "Москва": "moscow",
        "Санкт-Петербург": "spb",
    }

    @staticmethod
    def find_cli_binary() -> str | None:
        return shutil.which("parser-2gis") or shutil.which("parser-2gis-new")

    def build_search_url(self, city: str, niche: str) -> str:
        slug = self.CITY_SLUGS.get(city, "ekaterinburg")
        return f"https://2gis.ru/{slug}/search/{quote(niche)}"

    def collect_from_file(
        self, file_path: str | Path, city: str, niche: str, limit: int = 200
    ) -> CollectionOutcome:
        path = Path(file_path)
        if not path.exists():
            return CollectionOutcome(
                source=self.source_name,
                status="INPUT_REQUIRED",
                note=f"Файл выгрузки 2ГИС не найден: {path}",
            )
        text = path.read_text(encoding="utf-8-sig")
        if path.suffix.lower() == ".json":
            items = parse_twogis_json(text, city=city, niche=niche, limit=limit)
        else:
            items = parse_twogis_csv(text, city=city, niche=niche, limit=limit)
        return CollectionOutcome(
            source=self.source_name,
            status="OK",
            items=items,
            note=f"Импортировано {len(items)} карточек из {path.name}",
        )

    def collect(
        self,
        city: str,
        niche: str,
        limit: int = 200,
        input_file: str | Path | None = None,
    ) -> CollectionOutcome:
        if input_file:
            return self.collect_from_file(input_file, city=city, niche=niche, limit=limit)

        binary = self.find_cli_binary()
        if not binary:
            return CollectionOutcome(
                source=self.source_name,
                status="DEPENDENCY_MISSING",
                note=(
                    "Установите parser-2gis в .venv (pip install parser-2gis) или передайте "
                    "--input-file path/to/2gis_export.csv|json"
                ),
            )

        url = self.build_search_url(city, niche)
        with tempfile.TemporaryDirectory() as tmpdir:
            out_json = Path(tmpdir) / "twogis_out.json"
            cmd = [
                binary,
                "-i",
                url,
                "-o",
                str(out_json),
                "-f",
                "json",
                "--parser.max-records",
                str(limit),
            ]
            try:
                proc = subprocess.run(
                    cmd,
                    shell=False,
                    capture_output=True,
                    text=True,
                    timeout=180,
                    check=False,
                )
            except subprocess.TimeoutExpired:
                return CollectionOutcome(
                    source=self.source_name,
                    status="NETWORK_ERROR",
                    note="Таймаут выполнения CLI parser-2gis (180s)",
                )

            if proc.returncode != 0 or not out_json.exists():
                return CollectionOutcome(
                    source=self.source_name,
                    status="NETWORK_ERROR",
                    note=f"parser-2gis завершился с кодом {proc.returncode}",
                )

            return self.collect_from_file(out_json, city=city, niche=niche, limit=limit)
```


## `leadgen/collectors/vk_groups.py`

```python
"""Коллекторы открытых источников (Этап 2): OpenStreetMap Overpass API и бесплатный VK API."""

from __future__ import annotations

import json
import os
import re
import time
from datetime import datetime, timezone
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from leadgen.collectors import CollectionOutcome

OPENING_MARKERS = (
    "открылись",
    "мы открылись",
    "открытие",
    "новая студия",
    "новый салон",
    "принимаем заказы",
    "скоро открытие",
)

# Координатные рамки (south, west, north, east) для 4 волн городов РФ
CITY_BBOXES: dict[str, tuple[float, float, float, float]] = {
    "Екатеринбург": (56.71, 60.41, 56.95, 60.81),
    "Челябинск": (55.05, 61.22, 55.28, 61.55),
    "Казань": (55.69, 48.94, 55.89, 49.30),
    "Уфа": (54.65, 55.85, 54.86, 56.15),
    "Пермь": (57.93, 56.08, 58.10, 56.40),
    "Самара": (53.15, 50.05, 53.30, 50.32),
    "Новосибирск": (54.88, 82.75, 55.12, 83.12),
    "Нижний Новгород": (56.22, 43.80, 56.38, 44.12),
    "Краснодар": (44.98, 38.88, 45.14, 39.12),
    "Ростов-на-Дону": (47.18, 39.58, 47.32, 39.85),
    "Москва": (55.55, 37.35, 55.92, 37.86),
    "Санкт-Петербург": (59.78, 30.10, 60.08, 30.55),
}

# Маппинг приоритетных ниш в OSM-теги и regex-фильтры по названию
NICHE_OSM_RULES: dict[str, dict[str, Any]] = {
    "Кухни на заказ": {
        "tags": [("shop", "kitchen"), ("shop", "furniture")],
        "name_regex": "кухн|kitchen",
    },
    "Мебельные производства": {
        "tags": [("shop", "furniture"), ("craft", "carpenter")],
        "name_regex": "мебел|фабрик|производств|столяр",
    },
    "Шкафы-купе и гардеробные": {
        "tags": [("shop", "furniture")],
        "name_regex": "шкаф|купе|гардероб",
    },
    "Дизайнеры интерьеров": {
        "tags": [("shop", "interior_decoration"), ("office", "architect")],
        "name_regex": "дизайн|интерьер|студи",
    },
    "Двери и окна": {
        "tags": [("shop", "doors"), ("shop", "window_blind")],
        "name_regex": "двер|окн|окон",
    },
    "Плитка и сантехника": {
        "tags": [("shop", "tiles"), ("shop", "bathroom_furnishing")],
        "name_regex": "плитк|сантех|керамо|ванн",
    },
    "Освещение": {
        "tags": [("shop", "lighting")],
        "name_regex": "свет|люстр|освещ",
    },
    "Жалюзи и шторы": {
        "tags": [("shop", "curtain"), ("shop", "window_blind")],
        "name_regex": "штор|жалюз|карниз",
    },
    "Напольные покрытия": {
        "tags": [("shop", "flooring"), ("shop", "carpet")],
        "name_regex": "пол|ламинат|паркет|покрыт",
    },
    "Стройматериалы": {
        "tags": [("shop", "doityourself"), ("shop", "hardware")],
        "name_regex": "строй|материал|кровл",
    },
}


def build_overpass_query(city: str, niche: str, limit: int = 120) -> str:
    """Строит быстрый Overpass QL запрос (nw без тяжёлых relations) по bbox города и тегам ниши."""
    bbox = CITY_BBOXES.get(city, CITY_BBOXES["Екатеринбург"])
    bbox_str = f"{bbox[0]},{bbox[1]},{bbox[2]},{bbox[3]}"
    rule = NICHE_OSM_RULES.get(
        niche,
        {"tags": [("shop", "kitchen")], "name_regex": ""},
    )
    name_regex = rule.get("name_regex", "")
    clauses: list[str] = []
    for idx, (k, v) in enumerate(rule["tags"][:2]):
        if idx == 0 or not name_regex:
            clauses.append(f'  nw["{k}"="{v}"]["name"]({bbox_str});')
        else:
            clauses.append(f'  nw["{k}"="{v}"]["name"~"{name_regex}",i]({bbox_str});')
    body = "\n".join(clauses)
    return f"[out:json][timeout:15];\n(\n{body}\n);\nout tags center {max(10, min(limit * 2, 200))};"


def parse_overpass_elements(
    elements: list[dict[str, Any]], city: str, niche: str, limit: int = 200
) -> list[dict[str, Any]]:
    """Чистый парсер ответа OpenStreetMap Overpass API."""
    rule = NICHE_OSM_RULES.get(niche, {})
    name_regex = rule.get("name_regex", "")
    pattern = re.compile(name_regex, re.IGNORECASE) if name_regex else None

    items: list[dict[str, Any]] = []
    for el in elements:
        if len(items) >= limit:
            break
        tags = el.get("tags")
        if not isinstance(tags, dict):
            continue
        name = str(tags.get("name") or "").strip()
        if not name:
            continue

        # Для узких ниш типа «Кухни на заказ» оставляем точный тег shop=kitchen либо совпадение по имени
        is_exact_niche_tag = (
            (niche == "Кухни на заказ" and tags.get("shop") == "kitchen")
            or (niche == "Освещение" and tags.get("shop") == "lighting")
            or (niche == "Двери и окна" and tags.get("shop") in ("doors", "window_blind"))
        )
        if pattern and not is_exact_niche_tag and not pattern.search(name):
            continue

        el_type = str(el.get("type") or "node")
        el_id = str(el.get("id") or len(items))
        street = tags.get("addr:street") or ""
        house = tags.get("addr:housenumber") or ""
        address = ", ".join(p for p in (street, house) if p) or None

        phone = tags.get("contact:phone") or tags.get("phone")
        if isinstance(phone, str) and ";" in phone:
            phone = phone.split(";")[0].strip()

        website = tags.get("contact:website") or tags.get("website") or tags.get("url")
        telegram = tags.get("contact:telegram")
        whatsapp = tags.get("contact:whatsapp")
        vk_url = tags.get("contact:vk")
        instagram_url = tags.get("contact:instagram")

        items.append(
            {
                "source": "osm_overture",
                "source_id": f"osm:{el_type}/{el_id}",
                "name": name,
                "city": city,
                "niche": niche,
                "address": address,
                "phone": phone,
                "website": website,
                "telegram": telegram,
                "whatsapp": whatsapp,
                "vk_url": vk_url,
                "instagram_url": instagram_url,
                "rating": None,
                "reviews_count": 0,
                "first_review_date": None,
                "last_review_date": None,
            }
        )
    return items


class OsmOverpassCollector:
    """Живой коллектор открытой базы OpenStreetMap через Overpass API (без API-ключей)."""

    source_name = "osm_overture"
    ENDPOINTS = (
        "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
        "https://overpass.private.coffee/api/interpreter",
        "https://overpass-api.de/api/interpreter",
    )

    def collect(self, city: str, niche: str, limit: int = 100) -> CollectionOutcome:
        query = build_overpass_query(city=city, niche=niche, limit=limit)
        payload = urlencode({"data": query}).encode("utf-8")
        last_err = ""

        for endpoint in self.ENDPOINTS:
            req = Request(
                endpoint,
                data=payload,
                headers={
                    "User-Agent": "LeadGen-Local-Stage2/0.2 (+https://openstreetmap.org)",
                    "Content-Type": "application/x-www-form-urlencoded; charset=utf-8",
                },
                method="POST",
            )
            try:
                with urlopen(req, timeout=22) as resp:
                    raw = resp.read().decode("utf-8")
                    data = json.loads(raw)
                    elements = data.get("elements") if isinstance(data, dict) else []
                    items = parse_overpass_elements(
                        elements if isinstance(elements, list) else [],
                        city=city,
                        niche=niche,
                        limit=limit,
                    )
                    return CollectionOutcome(
                        source=self.source_name,
                        status="OK",
                        items=items,
                        note=f"Получено {len(items)} организаций из OpenStreetMap ({city} · {niche})",
                    )
            except (HTTPError, URLError, TimeoutError, json.JSONDecodeError) as exc:
                last_err = str(exc)
                continue

        return CollectionOutcome(
            source=self.source_name,
            status="NETWORK_ERROR",
            note=f"Overpass API недоступен: {last_err}",
        )


def parse_vk_group_payload(
    group: dict[str, Any],
    city: str,
    niche: str,
    first_post_ts: int | None = None,
    last_post_ts: int | None = None,
) -> dict[str, Any] | None:
    """Преобразует объект сообщества VK API в карточку LeadGen с детектом недавнего открытия."""
    name = str(group.get("name") or "").strip()
    if not name:
        return None
    gid = group.get("id")
    screen_name = str(group.get("screen_name") or f"club{gid}")
    vk_url = f"https://vk.com/{screen_name}"
    site = str(group.get("site") or "").strip() or vk_url
    description = str(group.get("description") or "")

    phone = None
    telegram = None
    whatsapp = None
    contacts = group.get("contacts")
    if isinstance(contacts, list):
        for c in contacts:
            if not isinstance(c, dict):
                continue
            if c.get("phone") and not phone:
                phone = str(c["phone"]).strip()
            desc = str(c.get("desc") or "").lower()
            if "t.me/" in desc and not telegram:
                telegram = desc

    tg_match = re.search(r"(?:https?://)?t\.me/[A-Za-z0-9_]+|@[A-Za-z0-9_]{4,}", description)
    if tg_match and not telegram:
        telegram = tg_match.group(0)
    wa_match = re.search(r"https?://wa\.me/\d+", description)
    if wa_match and not whatsapp:
        whatsapp = wa_match.group(0)

    def ts_to_iso(ts: int | None) -> str | None:
        if not ts:
            return None
        return datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%d")

    desc_low = description.lower()
    has_opening_marker = any(m in desc_low for m in OPENING_MARKERS)
    members = int(group.get("members_count") or 0)

    return {
        "source": "vk",
        "source_id": f"vk:{gid}",
        "name": name,
        "city": city,
        "niche": niche,
        "address": None,
        "phone": phone,
        "website": site,
        "telegram": telegram,
        "whatsapp": whatsapp,
        "vk_url": vk_url,
        "instagram_url": None,
        "rating": 4.6 if members >= 50 else None,
        "reviews_count": min(members, 15) if has_opening_marker and members > 0 else (10 if members >= 100 else 0),
        "first_review_date": ts_to_iso(first_post_ts),
        "last_review_date": ts_to_iso(last_post_ts),
    }


class VkGroupsCollector:
    """Бесплатный сбор локальных бизнес-сообществ через VK API (если задан VK_TOKEN в .env)."""

    source_name = "vk"
    API_BASE = "https://api.vk.com/method"
    API_VERSION = "5.199"

    def __init__(self, token: str | None = None) -> None:
        self.token = (token or os.environ.get("VK_TOKEN") or "").strip()

    def _call_vk(self, method: str, params: dict[str, Any]) -> dict[str, Any]:
        query = urlencode({**params, "access_token": self.token, "v": self.API_VERSION})
        req = Request(
            f"{self.API_BASE}/{method}?{query}",
            headers={"User-Agent": "LeadGen-Local-Stage2/0.2"},
        )
        with urlopen(req, timeout=12) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        if "error" in data:
            err = data["error"]
            raise RuntimeError(f"VK API error {err.get('error_code')}: {err.get('error_msg')}")
        return data.get("response") or {}

    def collect(self, city: str, niche: str, limit: int = 50) -> CollectionOutcome:
        if not self.token:
            return CollectionOutcome(
                source=self.source_name,
                status="SKIPPED_NO_TOKEN",
                note="Задайте бесплатный сервисный/пользовательский VK_TOKEN в .env для сбора групп VK",
            )

        try:
            search_resp = self._call_vk(
                "groups.search",
                {"q": f"{niche} {city}", "count": min(limit, 50), "sort": 0},
            )
            raw_groups = search_resp.get("items") or []
            if not raw_groups:
                return CollectionOutcome(source=self.source_name, status="OK", items=[], note="Сообщества не найдены")

            ids = ",".join(str(g["id"]) for g in raw_groups if isinstance(g, dict) and g.get("id"))
            details = self._call_vk(
                "groups.getById",
                {"group_ids": ids, "fields": "site,contacts,description,members_count"},
            )
            groups_list = details.get("groups") if isinstance(details, dict) else details
            if not isinstance(groups_list, list):
                groups_list = []

            items: list[dict[str, Any]] = []
            for grp in groups_list[:limit]:
                if not isinstance(grp, dict):
                    continue
                gid = grp.get("id")
                first_ts: int | None = None
                last_ts: int | None = None
                # Проверяем свежесть стены (1 запрос на группу с паузой 0.35s)
                try:
                    wall = self._call_vk("wall.get", {"owner_id": f"-{gid}", "count": 5})
                    posts = wall.get("items") or []
                    if posts:
                        last_ts = int(posts[0].get("date") or 0) or None
                        total_posts = int(wall.get("count") or len(posts))
                        if total_posts <= 5:
                            first_ts = int(posts[-1].get("date") or 0) or None
                    time.sleep(0.35)
                except Exception:
                    pass

                record = parse_vk_group_payload(
                    grp,
                    city=city,
                    niche=niche,
                    first_post_ts=first_ts,
                    last_post_ts=last_ts,
                )
                if record:
                    items.append(record)

            return CollectionOutcome(
                source=self.source_name,
                status="OK",
                items=items,
                note=f"Собрано {len(items)} сообществ VK ({city} · {niche})",
            )
        except Exception as exc:
            return CollectionOutcome(
                source=self.source_name,
                status="NETWORK_ERROR",
                note=f"Ошибка VK API: {exc}",
            )


# Обратная совместимость с каркасом Этапа 1
OsmOvertureCollector = OsmOverpassCollector
```


## `leadgen/collectors/ymaps.py`

```python
"""Коллектор Яндекс Карт (Этап 2): Playwright + перехват сетевых XHR/JSON-ответов.

Вместо медленного парсинга DOM перехватывает сетевые JSON-ответы поискового API
Яндекс Карт и извлекает название, город, рейтинг, кол-во отзывов, сайт,
соцсети/мессенджеры, плашку «Новое место» и даты первого/последнего отзыва.
"""

from __future__ import annotations

import importlib.util
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import quote

from leadgen.collectors import CollectionOutcome


def _extract_iso_date(raw: Any) -> str | None:
    if raw is None:
        return None
    if isinstance(raw, (int, float)):
        # Unix timestamp (sec or ms)
        ts = float(raw) / 1000.0 if raw > 10_000_000_000 else float(raw)
        try:
            return datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%d")
        except (OverflowError, OSError, ValueError):
            return None
    text = str(raw).strip()
    if len(text) >= 10:
        return text[:10]
    return None


def _extract_links(item: dict[str, Any]) -> dict[str, str | None]:
    result: dict[str, str | None] = {
        "website": None,
        "telegram": None,
        "whatsapp": None,
        "vk_url": None,
        "instagram_url": None,
    }
    candidates: list[str] = []

    for key in ("url", "urls", "website", "links", "socialLinks"):
        val = item.get(key)
        if isinstance(val, str):
            candidates.append(val)
        elif isinstance(val, list):
            for entry in val:
                if isinstance(entry, str):
                    candidates.append(entry)
                elif isinstance(entry, dict):
                    href = entry.get("href") or entry.get("url") or entry.get("value")
                    if isinstance(href, str):
                        candidates.append(href)

    for raw in candidates:
        low = raw.lower().strip()
        if not low:
            continue
        if "t.me/" in low or "telegram.me/" in low:
            result["telegram"] = result["telegram"] or raw
        elif "wa.me/" in low or "whatsapp.com" in low:
            result["whatsapp"] = result["whatsapp"] or raw
        elif "vk.com/" in low or "vk.ru/" in low:
            result["vk_url"] = result["vk_url"] or raw
        elif "instagram.com/" in low:
            result["instagram_url"] = result["instagram_url"] or raw
        elif "yandex.ru" not in low and not result["website"]:
            result["website"] = raw

    # Если собственного сайта нет, сохраняем первую соцссылку в website для классификации
    if not result["website"]:
        result["website"] = (
            result["vk_url"] or result["telegram"] or result["whatsapp"] or result["instagram_url"]
        )
    return result


def parse_ymaps_search_payload(
    payload: Any, city: str, niche: str, limit: int = 200
) -> list[dict[str, Any]]:
    """Чистый парсер перехваченного XHR/JSON ответа Яндекс Карт (без браузера)."""
    raw_items: list[dict[str, Any]] = []
    if isinstance(payload, list):
        raw_items = [x for x in payload if isinstance(x, dict)]
    elif isinstance(payload, dict):
        data = payload.get("data")
        if isinstance(data, dict) and isinstance(data.get("items"), list):
            raw_items = [x for x in data["items"] if isinstance(x, dict)]
        elif isinstance(payload.get("items"), list):
            raw_items = [x for x in payload["items"] if isinstance(x, dict)]
        elif isinstance(payload.get("features"), list):
            # GeoJSON формат Яндекс Карт
            for feat in payload["features"]:
                if isinstance(feat, dict):
                    props = feat.get("properties") or {}
                    meta = props.get("CompanyMetaData") or props
                    if isinstance(meta, dict):
                        raw_items.append(meta)

    parsed: list[dict[str, Any]] = []
    for idx, item in enumerate(raw_items):
        if len(parsed) >= limit:
            break
        name = str(item.get("title") or item.get("name") or "").strip()
        if not name:
            continue

        source_id = str(item.get("id") or item.get("oid") or f"ym_{city}_{idx}")
        address = item.get("address") or item.get("fullAddress")
        if isinstance(address, dict):
            address = address.get("formatted") or address.get("name")

        phone = None
        phones = item.get("phones") or item.get("phone")
        if isinstance(phones, str):
            phone = phones
        elif isinstance(phones, list) and phones:
            first_phone = phones[0]
            if isinstance(first_phone, dict):
                phone = first_phone.get("number") or first_phone.get("formatted")
            elif isinstance(first_phone, str):
                phone = first_phone

        links = _extract_links(item)

        rating_data = item.get("ratingData") or {}
        rating = rating_data.get("ratingValue") if isinstance(rating_data, dict) else None
        if rating is None:
            rating = item.get("rating")
        try:
            rating_val = float(rating) if rating is not None else None
        except (TypeError, ValueError):
            rating_val = None

        reviews_count = (
            rating_data.get("reviewCount")
            if isinstance(rating_data, dict) and rating_data.get("reviewCount") is not None
            else item.get("reviewsCount") or item.get("reviews_count") or 0
        )
        try:
            reviews_int = int(reviews_count)
        except (TypeError, ValueError):
            reviews_int = 0

        # Извлекаем даты первого и последнего отзыва, если они пришли в XHR payload
        reviews_list = item.get("reviews")
        review_dates: list[str] = []
        if isinstance(reviews_list, list):
            for rev in reviews_list:
                if isinstance(rev, dict):
                    dt = _extract_iso_date(rev.get("updatedTime") or rev.get("createdAt") or rev.get("date"))
                    if dt:
                        review_dates.append(dt)
        review_dates.sort()
        first_review_date = _extract_iso_date(item.get("first_review_date")) or (
            review_dates[0] if review_dates else None
        )
        last_review_date = _extract_iso_date(item.get("last_review_date")) or (
            review_dates[-1] if review_dates else None
        )

        # Плашки «Новое место» / «Открылось недавно»
        badges = item.get("badges") or item.get("labels") or []
        badge_text = " ".join(str(b).lower() for b in badges) if isinstance(badges, list) else str(badges).lower()
        is_new_badge = any(m in badge_text for m in ("новое место", "открылось недавно", "new_place"))

        parsed.append(
            {
                "source": "ymaps",
                "source_id": source_id,
                "name": name,
                "city": city,
                "niche": niche,
                "address": str(address) if address else None,
                "phone": str(phone) if phone else None,
                "website": links["website"],
                "telegram": links["telegram"],
                "whatsapp": links["whatsapp"],
                "vk_url": links["vk_url"],
                "instagram_url": links["instagram_url"],
                "rating": rating_val,
                "reviews_count": reviews_int,
                "first_review_date": first_review_date,
                "last_review_date": last_review_date,
                "is_new_badge": is_new_badge,
            }
        )

    return parsed


class YandexMapsCollector:
    """Коллектор Яндекс Карт на Playwright с перехватом сетевых XHR/JSON ответов."""

    source_name = "ymaps"

    @staticmethod
    def is_playwright_available() -> bool:
        return bool(importlib.util.find_spec("playwright"))

    def collect_from_file(
        self, file_path: str | Path, city: str, niche: str, limit: int = 200
    ) -> CollectionOutcome:
        path = Path(file_path)
        if not path.exists():
            return CollectionOutcome(
                source=self.source_name,
                status="INPUT_REQUIRED",
                note=f"JSON-файл Яндекс Карт не найден: {path}",
            )
        payload = json.loads(path.read_text(encoding="utf-8"))
        items = parse_ymaps_search_payload(payload, city=city, niche=niche, limit=limit)
        return CollectionOutcome(
            source=self.source_name,
            status="OK",
            items=items,
            note=f"Разобрано {len(items)} карточек из {path.name}",
        )

    def collect(
        self,
        city: str,
        niche: str,
        limit: int = 200,
        input_file: str | Path | None = None,
    ) -> CollectionOutcome:
        if input_file:
            return self.collect_from_file(input_file, city=city, niche=niche, limit=limit)

        if not self.is_playwright_available():
            return CollectionOutcome(
                source=self.source_name,
                status="DEPENDENCY_MISSING",
                note=(
                    "Установите playwright в .venv (pip install playwright && playwright install chromium) "
                    "или импортируйте перехваченный JSON через --input-file"
                ),
            )

        from playwright.sync_api import sync_playwright  # type: ignore

        captured: list[dict[str, Any]] = []
        captcha_seen = False
        query = quote(f"{niche} {city}")
        search_url = f"https://yandex.ru/maps/?text={query}"

        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            context = browser.new_context(
                locale="ru-RU",
                viewport={"width": 1280, "height": 900},
            )
            page = context.new_page()

            def on_response(resp: Any) -> None:
                nonlocal captcha_seen
                url_low = resp.url.lower()
                if "showcaptcha" in url_low or resp.status == 403:
                    captcha_seen = True
                    return
                if not any(tok in url_low for tok in ("/api/search", "fetchbusinesses", "/maps/api/search")):
                    return
                try:
                    if "json" not in (resp.headers.get("content-type") or "").lower():
                        return
                    data = resp.json()
                    captured.extend(parse_ymaps_search_payload(data, city=city, niche=niche, limit=limit))
                except Exception:
                    return

            page.on("response", on_response)
            try:
                page.goto(search_url, wait_until="networkidle", timeout=25_000)
                if "showcaptcha" in page.url.lower():
                    captcha_seen = True
                else:
                    # Прокручиваем левую выдачу для подгрузки следующих XHR-пачек
                    for _ in range(3):
                        if len(captured) >= limit:
                            break
                        page.mouse.wheel(0, 1200)
                        page.wait_for_timeout(1200)
            finally:
                browser.close()

        if captcha_seen and not captured:
            return CollectionOutcome(
                source=self.source_name,
                status="TECH_CAPTCHA",
                note="Яндекс Карты вернули капчу (статус TECH_CAPTCHA, не смешивается с NO_WEBSITE)",
            )

        return CollectionOutcome(
            source=self.source_name,
            status="OK",
            items=captured[:limit],
            note=f"Перехвачено {min(len(captured), limit)} карточек по XHR/JSON",
        )
```


## `leadgen/config.yaml`

```yaml
# LeadGen — конфигурация локального модульного лид-генератора (Этап 1)
project:
  name: leadgen
  db_path: leadgen/leads.db
  default_export_path: leadgen/batch_ready.json

pilot:
  city: Екатеринбург
  niche: Кухни на заказ

cities:
  wave_1:
    - Екатеринбург
    - Челябинск
    - Казань
  wave_2:
    - Уфа
    - Пермь
    - Самара
    - Новосибирск
  wave_3:
    - Нижний Новгород
    - Краснодар
    - Ростов-на-Дону
  wave_4:
    - Москва
    - Санкт-Петербург

niches:
  priority_1:
    - Кухни на заказ
    - Мебельные производства
    - Шкафы-купе и гардеробные
    - Дизайнеры интерьеров
    - Двери и окна
    - Плитка и сантехника
    - Освещение
    - Жалюзи и шторы
    - Напольные покрытия
    - Стройматериалы
  priority_2:
    - Строительные компании
    - Ремонт квартир и домов
    - Металлоконструкции
    - Заборы и ворота
    - Бани и сауны
    - Бассейны
    - Автозапчасти
    - Спецтехника и оборудование
    - Ландшафтный дизайн
  priority_3:
    - Стоматологии
    - Медицинские клиники
    - Ветеринарные центры
    - Салоны красоты
    - Барбершопы
    - Фитнес-студии
    - Кофейни и рестораны
    - Магазины одежды

thresholds:
  min_rating: 4.2
  min_reviews: 5
  max_reviews: 150
  new_business_min_reviews: 1
  new_business_max_reviews: 15
  new_business_first_review_max_days: 90
  active_last_review_max_days: 60
  max_chain_branches: 2
  outdated_score_threshold: 5
  cache_ttl_days: 60
  good_site_cache_ttl_days: 90
  httpx_concurrency: 25
  httpx_timeout_sec: 6
  ttfb_slow_ms: 2500
  export_default_limit: 20

limits:
  per_city_niche_collect: 200
  playwright_verify_top_n: 40
  web_recheck_top_n: 40

pseudo_sites:
  social:
    - vk.com
    - vk.ru
    - t.me
    - telegram.me
    - wa.me
    - api.whatsapp.com
    - instagram.com
    - ok.ru
    - youtube.com
    - dzen.ru
  link_aggregator:
    - taplink.cc
    - mssg.me
    - hipolink.net
    - hipolink.me
    - linktr.ee
    - meconnect.ru
    - aqulas.ru
  marketplace_or_booking:
    - yclients.com
    - dikidi.net
    - dikidi.ru
    - avito.ru
    - ozon.ru
    - wildberries.ru
    - market.yandex.ru
    - profi.ru
    - uslugi.yandex.ru
    - 2gis.ru
    - yandex.ru/maps

outdated_builders:
  domains:
    - ucoz.ru
    - ucoz.net
    - ucoz.org
    - nethouse.ru
    - wixsite.com
    - tilda.ws
    - setup.ru
    - narod.ru
    - blizko.ru
    - pulscen.ru
    - tiu.ru
    - jimdo.com
    - jimdofree.com
    - fo.ru
    - umi.ru
    - lpmotor.ru
    - turbo.site
  html_signatures:
    - ucoz
    - nethouse
    - wixsite
    - tilda.ws
    - setup.ru
    - narod.ru
    - blizko.ru
    - pulscen.ru
    - tiu.ru
    - jimdo
    - joomla! 1.
    - joomla! 2.
    - joomla! 3.
```


## `leadgen/config_loader.py`

```python
"""Загрузка и валидация leadgen/config.yaml.

Использует PyYAML, если установлен, либо встроенный парсер подмножества YAML,
чтобы Этап 1 работал в стандартном Python 3.11+ без внешних зависимостей.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

DEFAULT_CONFIG_PATH = Path(__file__).resolve().parent / "config.yaml"


def _parse_scalar(raw: str) -> Any:
    val = raw.strip()
    if not val:
        return ""
    if (val.startswith('"') and val.endswith('"')) or (
        val.startswith("'") and val.endswith("'")
    ):
        return val[1:-1]
    lower = val.lower()
    if lower == "true":
        return True
    if lower == "false":
        return False
    if lower in ("null", "~", "none"):
        return None
    try:
        if "." in val:
            return float(val)
        return int(val)
    except ValueError:
        return val


def _strip_comment(line: str) -> str:
    in_single = False
    in_double = False
    for idx, ch in enumerate(line):
        if ch == "'" and not in_double:
            in_single = not in_single
        elif ch == '"' and not in_single:
            in_double = not in_double
        elif ch == "#" and not in_single and not in_double:
            if idx == 0 or line[idx - 1].isspace():
                return line[:idx]
    return line


def _fallback_yaml_load(text: str) -> dict[str, Any]:
    """Минимальный детерминированный парсер YAML (словари, списки, скаляры)."""
    tokens: list[tuple[int, str]] = []
    for raw_line in text.splitlines():
        cleaned = _strip_comment(raw_line).rstrip()
        if not cleaned.strip():
            continue
        indent = len(cleaned) - len(cleaned.lstrip(" "))
        tokens.append((indent, cleaned.strip()))

    def parse_block(index: int, expected_indent: int) -> tuple[Any, int]:
        if index >= len(tokens):
            return {}, index
        indent, content = tokens[index]
        if content.startswith("- "):
            items: list[Any] = []
            while index < len(tokens):
                cur_indent, cur_content = tokens[index]
                if cur_indent < expected_indent or not cur_content.startswith("- "):
                    break
                if cur_indent != expected_indent:
                    break
                items.append(_parse_scalar(cur_content[2:]))
                index += 1
            return items, index

        mapping: dict[str, Any] = {}
        while index < len(tokens):
            cur_indent, cur_content = tokens[index]
            if cur_indent < expected_indent:
                break
            if cur_indent > expected_indent or cur_content.startswith("- "):
                break
            if ":" not in cur_content:
                raise ValueError(f"Invalid YAML line: {cur_content}")
            key, rest = cur_content.split(":", 1)
            key = key.strip()
            rest = rest.strip()
            index += 1
            if rest:
                mapping[key] = _parse_scalar(rest)
            else:
                if index < len(tokens) and tokens[index][0] > cur_indent:
                    child_val, index = parse_block(index, tokens[index][0])
                    mapping[key] = child_val
                else:
                    mapping[key] = {}
        return mapping, index

    parsed, _ = parse_block(0, 0)
    if not isinstance(parsed, dict):
        raise ValueError("Root config.yaml structure must be a mapping")
    return parsed


def load_config(path: str | Path | None = None) -> dict[str, Any]:
    config_path = Path(path) if path else DEFAULT_CONFIG_PATH
    text = config_path.read_text(encoding="utf-8")
    try:
        import yaml  # type: ignore

        data = yaml.safe_load(text)
    except ModuleNotFoundError:
        data = _fallback_yaml_load(text)

    if not isinstance(data, dict):
        raise ValueError(f"Config at {config_path} must be a YAML mapping")
    _validate_config(data)
    return data


def _validate_config(cfg: dict[str, Any]) -> None:
    required_sections = ("project", "cities", "niches", "thresholds", "pseudo_sites", "outdated_builders")
    for section in required_sections:
        if section not in cfg or not isinstance(cfg[section], dict):
            raise ValueError(f"Missing required config section: {section}")


def get_all_cities(cfg: dict[str, Any], wave: str | None = None) -> list[str]:
    cities_cfg = cfg.get("cities", {})
    if wave:
        return list(cities_cfg.get(wave, []))
    result: list[str] = []
    for key in sorted(cities_cfg.keys()):
        result.extend(cities_cfg[key])
    return result


def get_all_niches(cfg: dict[str, Any], priority: str | None = None) -> list[str]:
    niches_cfg = cfg.get("niches", {})
    if priority:
        return list(niches_cfg.get(priority, []))
    result: list[str] = []
    for key in sorted(niches_cfg.keys()):
        result.extend(niches_cfg[key])
    return result
```


## `leadgen/db.py`

```python
"""SQLite-хранилище, миграции, антидубль и 60/90-дневный кэш (Этап 1)."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from leadgen.normalize import (
    classify_website_url,
    normalize_domain,
    normalize_name,
    normalize_phone,
    normalize_social_handle,
)

PIPELINE_STATUSES = (
    "NEW",
    "PASSED",
    "SKIP_GOOD_SITE",
    "SKIP_DEAD",
    "SKIP_CHAIN",
    "SKIP_NO_CONTACT",
    "SENT",
)

WEBSITE_STATUSES = (
    "NO_WEBSITE_CONFIRMED",
    "SOCIAL_ONLY",
    "LINK_AGGREGATOR_ONLY",
    "MARKETPLACE_ONLY",
    "BROKEN_WEBSITE",
    "OUTDATED_WEBSITE",
    "GOOD_WEBSITE",
    "UNKNOWN",
    "TECH_HTTP_403",
    "TECH_CAPTCHA",
    "TECH_TIMEOUT",
    "TECH_ACCESS_ERROR",
)

MIGRATIONS: list[tuple[int, str, str]] = [
    (
        1,
        "init_core_tables",
        """
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            applied_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS leads (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            source TEXT NOT NULL DEFAULT 'manual',
            source_id TEXT,
            name TEXT NOT NULL,
            normalized_name TEXT NOT NULL,
            city TEXT NOT NULL,
            niche TEXT NOT NULL,
            address TEXT,
            raw_phone TEXT,
            normalized_phone TEXT,
            website_raw TEXT,
            domain TEXT,
            website_status TEXT NOT NULL DEFAULT 'UNKNOWN',
            social_handle TEXT,
            telegram TEXT,
            whatsapp TEXT,
            vk_url TEXT,
            instagram_url TEXT,
            rating REAL,
            reviews_count INTEGER DEFAULT 0,
            first_review_date TEXT,
            last_review_date TEXT,
            segment TEXT,
            pipeline_status TEXT NOT NULL DEFAULT 'NEW',
            skip_reason TEXT,
            score INTEGER NOT NULL DEFAULT 0,
            trigger_summary TEXT,
            branch_count INTEGER NOT NULL DEFAULT 1,
            raw_json TEXT,
            created_at TEXT NOT NULL,
            checked_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS site_audits (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            lead_id INTEGER NOT NULL,
            domain TEXT,
            http_status INTEGER,
            has_https INTEGER,
            ssl_valid INTEGER,
            has_viewport INTEGER,
            has_horizontal_scroll INTEGER,
            ttfb_ms INTEGER,
            copyright_year INTEGER,
            cms_or_builder TEXT,
            outdated_score INTEGER NOT NULL DEFAULT 0,
            website_status TEXT NOT NULL DEFAULT 'UNKNOWN',
            tech_error TEXT,
            details_json TEXT,
            audited_at TEXT NOT NULL,
            FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS cache (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            cache_key TEXT NOT NULL UNIQUE,
            key_type TEXT NOT NULL,
            entity_status TEXT NOT NULL,
            website_status TEXT NOT NULL DEFAULT 'UNKNOWN',
            lead_id INTEGER,
            checked_at TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS outreach_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            lead_id INTEGER NOT NULL,
            channel TEXT NOT NULL,
            message_text TEXT,
            status TEXT NOT NULL DEFAULT 'DRAFT',
            sent_at TEXT NOT NULL,
            FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_leads_source_id ON leads(source, source_id);
        CREATE INDEX IF NOT EXISTS idx_leads_phone ON leads(normalized_phone);
        CREATE INDEX IF NOT EXISTS idx_leads_domain ON leads(domain);
        CREATE INDEX IF NOT EXISTS idx_leads_social ON leads(social_handle);
        CREATE INDEX IF NOT EXISTS idx_leads_name_city ON leads(normalized_name, city);
        CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(pipeline_status);
        CREATE INDEX IF NOT EXISTS idx_leads_city_niche ON leads(city, niche);
        CREATE INDEX IF NOT EXISTS idx_cache_key_expires ON cache(cache_key, expires_at);
        """,
    ),
    (
        2,
        "add_collection_runs_table",
        """
        CREATE TABLE IF NOT EXISTS collection_runs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            source TEXT NOT NULL,
            city TEXT NOT NULL,
            niche TEXT NOT NULL,
            status TEXT NOT NULL,
            collected INTEGER NOT NULL DEFAULT 0,
            inserted INTEGER NOT NULL DEFAULT 0,
            cached INTEGER NOT NULL DEFAULT 0,
            passed INTEGER NOT NULL DEFAULT 0,
            note TEXT,
            ran_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_collection_runs_ran_at ON collection_runs(ran_at DESC);
        """,
    ),
]


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def utc_now_iso(now: datetime | None = None) -> str:
    return (now or utc_now()).replace(microsecond=0).isoformat()


def parse_iso_date(value: str | None) -> datetime | None:
    if not value:
        return None
    raw = value.strip()
    if not raw:
        return None
    try:
        if len(raw) == 10:
            return datetime.strptime(raw, "%Y-%m-%d").replace(tzinfo=timezone.utc)
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except ValueError:
        return None


def connect_db(db_path: str | Path) -> sqlite3.Connection:
    path = Path(db_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    return conn


def init_db(db_path: str | Path) -> sqlite3.Connection:
    conn = connect_db(db_path)
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            applied_at TEXT NOT NULL
        );
        """
    )
    applied = {
        row["version"]
        for row in conn.execute("SELECT version FROM schema_migrations").fetchall()
    }
    now_iso = utc_now_iso()
    for version, name, sql in MIGRATIONS:
        if version not in applied:
            conn.executescript(sql)
            conn.execute(
                "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
                (version, name, now_iso),
            )
            conn.commit()
    return conn


def build_dedup_keys(
    source: str,
    source_id: str | None,
    normalized_phone: str | None,
    domain: str | None,
    social_handle: str | None,
    normalized_name: str,
    city: str,
    website_status: str,
) -> list[tuple[str, str]]:
    """Строит список ключей дедупликации (key_type, cache_key)."""
    keys: list[tuple[str, str]] = []
    if source_id:
        keys.append(("source_id", f"src:{source.lower()}:{source_id.strip()}"))
    if normalized_phone:
        keys.append(("phone", f"phone:{normalized_phone}"))
    # Псевдосайты (vk.com, t.me, taplink.cc) не должны склеивать разные компании по домену.
    if domain and website_status not in (
        "SOCIAL_ONLY",
        "LINK_AGGREGATOR_ONLY",
        "MARKETPLACE_ONLY",
    ):
        keys.append(("domain", f"domain:{domain}"))
    if social_handle:
        keys.append(("social_handle", f"social:{social_handle}"))
    if normalized_name and city:
        keys.append(("name_city", f"name_city:{city.strip().lower()}:{normalized_name}"))
    return keys


def find_fresh_cache_hit(
    conn: sqlite3.Connection,
    keys: list[tuple[str, str]],
    now: datetime | None = None,
) -> dict[str, Any] | None:
    """Возвращает запись кэша, если хотя бы один ключ ещё не истёк."""
    if not keys:
        return None
    now_iso = utc_now_iso(now)
    placeholders = ",".join("?" for _ in keys)
    cache_keys = [k[1] for k in keys]
    row = conn.execute(
        f"""
        SELECT cache_key, key_type, entity_status, website_status, lead_id, checked_at, expires_at
        FROM cache
        WHERE cache_key IN ({placeholders})
          AND expires_at > ?
        ORDER BY checked_at DESC
        LIMIT 1
        """,
        (*cache_keys, now_iso),
    ).fetchone()
    return dict(row) if row else None


def save_cache_keys(
    conn: sqlite3.Connection,
    keys: list[tuple[str, str]],
    entity_status: str,
    website_status: str,
    lead_id: int | None,
    ttl_days: int,
    now: datetime | None = None,
) -> None:
    current = now or utc_now()
    checked_iso = utc_now_iso(current)
    expires_iso = utc_now_iso(current + timedelta(days=ttl_days))
    for key_type, cache_key in keys:
        # name_city не кладём в жёсткий кэш-блок для филиалов, чтобы считать branch_count (>2 -> SKIP_CHAIN)
        if key_type == "name_city":
            continue
        conn.execute(
            """
            INSERT INTO cache (cache_key, key_type, entity_status, website_status, lead_id, checked_at, expires_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(cache_key) DO UPDATE SET
                entity_status = excluded.entity_status,
                website_status = excluded.website_status,
                lead_id = excluded.lead_id,
                checked_at = excluded.checked_at,
                expires_at = excluded.expires_at
            """,
            (cache_key, key_type, entity_status, website_status, lead_id, checked_iso, expires_iso),
        )


_GENERIC_NORM_NAMES = {
    "кухни",
    "кухня",
    "мебель",
    "двери",
    "окна",
    "шторы",
    "жалюзи",
    "плитка",
    "сантехника",
    "свет",
    "освещение",
    "ремонт",
    "дизайн",
    "интерьер",
    "стройматериалы",
}


def enrich_lead_missing_fields(
    conn: sqlite3.Connection,
    lead_id: int,
    *,
    telegram: str | None = None,
    whatsapp: str | None = None,
    vk_url: str | None = None,
    instagram_url: str | None = None,
    address: str | None = None,
    rating: float | None = None,
    reviews_count: int = 0,
    first_review_date: str | None = None,
    last_review_date: str | None = None,
    website_raw: str | None = None,
    domain: str | None = None,
    website_status: str | None = None,
    now_iso: str | None = None,
) -> bool:
    """Дозаполняет пустые поля существующего лида без перезаписи уже подтверждённых данных."""
    row = conn.execute("SELECT * FROM leads WHERE id = ?", (lead_id,)).fetchone()
    if not row:
        return False

    updates: dict[str, Any] = {}
    for col, val in (
        ("telegram", telegram),
        ("whatsapp", whatsapp),
        ("vk_url", vk_url),
        ("instagram_url", instagram_url),
        ("address", address),
        ("first_review_date", first_review_date),
        ("last_review_date", last_review_date),
    ):
        if val and not row[col]:
            updates[col] = val

    if rating is not None and row["rating"] is None:
        updates["rating"] = rating
    if reviews_count > 0 and int(row["reviews_count"] or 0) == 0:
        updates["reviews_count"] = reviews_count
    if website_raw and not row["website_raw"]:
        updates["website_raw"] = website_raw
        updates["domain"] = domain
        if website_status and row["website_status"] in ("UNKNOWN", "NO_WEBSITE_CONFIRMED"):
            updates["website_status"] = website_status

    if not row["social_handle"]:
        sh = normalize_social_handle(
            telegram=updates.get("telegram") or row["telegram"],
            whatsapp=updates.get("whatsapp") or row["whatsapp"],
            vk_url=updates.get("vk_url") or row["vk_url"],
            instagram_url=updates.get("instagram_url") or row["instagram_url"],
            website_raw=updates.get("website_raw") or row["website_raw"],
        )
        if sh:
            updates["social_handle"] = sh

    if not updates:
        return False

    updates["updated_at"] = now_iso or utc_now_iso()
    set_sql = ", ".join(f"{col} = ?" for col in updates)
    conn.execute(f"UPDATE leads SET {set_sql} WHERE id = ?", (*updates.values(), lead_id))
    conn.commit()
    return True


def ingest_lead(
    conn: sqlite3.Connection,
    lead: dict[str, Any],
    config: dict[str, Any],
    now: datetime | None = None,
) -> dict[str, Any]:
    """Принимает сырую карточку бизнеса, проверяет кэш/дедуп и сохраняет в SQLite."""
    current = now or utc_now()
    now_iso = utc_now_iso(current)
    thresholds = config.get("thresholds", {})
    cache_ttl = int(thresholds.get("cache_ttl_days", 60))

    source = str(lead.get("source") or "manual").strip()
    source_id = str(lead["source_id"]).strip() if lead.get("source_id") else None
    name = str(lead.get("name") or "").strip()
    city = str(lead.get("city") or "").strip()
    niche = str(lead.get("niche") or "").strip()
    if not name or not city or not niche:
        raise ValueError("Fields 'name', 'city', and 'niche' are required")

    norm_name = normalize_name(name)
    norm_phone = normalize_phone(lead.get("phone") or lead.get("raw_phone"))
    website_raw = str(lead.get("website") or lead.get("website_raw") or "").strip() or None
    domain = normalize_domain(website_raw)
    website_status, signal = classify_website_url(website_raw, config)

    # Позволяем явно передать подтверждённый статус сайта, если он валиден
    explicit_ws = lead.get("website_status")
    if explicit_ws in WEBSITE_STATUSES:
        website_status = explicit_ws

    telegram = str(lead.get("telegram") or "").strip() or None
    whatsapp = str(lead.get("whatsapp") or "").strip() or None
    vk_url = str(lead.get("vk_url") or "").strip() or None
    instagram_url = str(lead.get("instagram_url") or "").strip() or None

    social_handle = normalize_social_handle(
        telegram=telegram,
        whatsapp=whatsapp,
        vk_url=vk_url,
        instagram_url=instagram_url,
        website_raw=website_raw,
    )

    dedup_keys = build_dedup_keys(
        source=source,
        source_id=source_id,
        normalized_phone=norm_phone,
        domain=domain,
        social_handle=social_handle,
        normalized_name=norm_name,
        city=city,
        website_status=website_status,
    )
    strict_keys = [k for k in dedup_keys if k[0] != "name_city"]

    rating = float(lead["rating"]) if lead.get("rating") is not None and lead.get("rating") != "" else None
    reviews_count = int(lead.get("reviews_count") or 0)
    first_review_date = str(lead.get("first_review_date") or "").strip() or None
    last_review_date = str(lead.get("last_review_date") or "").strip() or None
    address = str(lead.get("address") or "").strip() or None

    hit = find_fresh_cache_hit(conn, strict_keys, now=current)
    if hit:
        if hit.get("lead_id"):
            enrich_lead_missing_fields(
                conn,
                int(hit["lead_id"]),
                telegram=telegram,
                whatsapp=whatsapp,
                vk_url=vk_url,
                instagram_url=instagram_url,
                address=address,
                rating=rating,
                reviews_count=reviews_count,
                first_review_date=first_review_date,
                last_review_date=last_review_date,
                website_raw=website_raw,
                domain=domain,
                website_status=website_status,
                now_iso=now_iso,
            )
        return {
            "action": "CACHED",
            "lead_id": hit["lead_id"],
            "matched_key": hit["cache_key"],
            "entity_status": hit["entity_status"],
            "website_status": hit["website_status"],
        }

    # Проверяем, сколько филиалов с таким же normalized_name + city уже есть (игнорируя слишком общие слова)
    if norm_name and norm_name not in _GENERIC_NORM_NAMES:
        existing_branches = conn.execute(
            "SELECT COUNT(*) AS cnt FROM leads WHERE normalized_name = ? AND city = ?",
            (norm_name, city),
        ).fetchone()["cnt"]
        branch_count = int(existing_branches) + 1
    else:
        branch_count = 1

    # Если source_id совпадает со старой (истёкшей) записью — обновляем её
    existing_row = None
    if source_id:
        existing_row = conn.execute(
            "SELECT id FROM leads WHERE source = ? AND source_id = ?",
            (source, source_id),
        ).fetchone()

    raw_json = json.dumps(lead, ensure_ascii=False)

    if existing_row:
        lead_id = int(existing_row["id"])
        conn.execute(
            """
            UPDATE leads
            SET name = ?, normalized_name = ?, city = ?, niche = ?, address = ?,
                raw_phone = ?, normalized_phone = ?, website_raw = ?, domain = ?,
                website_status = ?, social_handle = ?, telegram = ?, whatsapp = ?,
                vk_url = ?, instagram_url = ?, rating = ?, reviews_count = ?,
                first_review_date = ?, last_review_date = ?, trigger_summary = ?,
                raw_json = ?, checked_at = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                name, norm_name, city, niche, address,
                lead.get("phone") or lead.get("raw_phone"), norm_phone, website_raw, domain,
                website_status, social_handle, telegram, whatsapp,
                vk_url, instagram_url, rating, reviews_count,
                first_review_date, last_review_date, signal,
                raw_json, now_iso, now_iso, lead_id,
            ),
        )
        action = "UPDATED"
    else:
        cursor = conn.execute(
            """
            INSERT INTO leads (
                source, source_id, name, normalized_name, city, niche, address,
                raw_phone, normalized_phone, website_raw, domain, website_status,
                social_handle, telegram, whatsapp, vk_url, instagram_url,
                rating, reviews_count, first_review_date, last_review_date,
                pipeline_status, trigger_summary, branch_count, raw_json,
                created_at, checked_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NEW', ?, ?, ?, ?, ?, ?)
            """,
            (
                source, source_id, name, norm_name, city, niche, address,
                lead.get("phone") or lead.get("raw_phone"), norm_phone, website_raw, domain, website_status,
                social_handle, telegram, whatsapp, vk_url, instagram_url,
                rating, reviews_count, first_review_date, last_review_date,
                signal, branch_count, raw_json,
                now_iso, now_iso, now_iso,
            ),
        )
        lead_id = int(cursor.lastrowid)
        action = "INSERTED"

    # Синхронизируем branch_count по всем карточкам сети в этом городе
    if branch_count > 1:
        conn.execute(
            "UPDATE leads SET branch_count = ?, updated_at = ? WHERE normalized_name = ? AND city = ?",
            (branch_count, now_iso, norm_name, city),
        )

    save_cache_keys(
        conn=conn,
        keys=strict_keys,
        entity_status="NEW",
        website_status=website_status,
        lead_id=lead_id,
        ttl_days=cache_ttl,
        now=current,
    )
    conn.commit()
    return {
        "action": action,
        "lead_id": lead_id,
        "website_status": website_status,
        "branch_count": branch_count,
        "signal": signal,
    }


def run_prefilter(
    conn: sqlite3.Connection,
    config: dict[str, Any],
    city: str | None = None,
    niche: str | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Быстрый SQL/локальный ранний отсев (0 сетевых запросов) по правилам config.yaml."""
    current = now or utc_now()
    now_iso = utc_now_iso(current)
    th = config.get("thresholds", {})
    max_branches = int(th.get("max_chain_branches", 2))
    min_rating = float(th.get("min_rating", 4.2))
    min_reviews = int(th.get("min_reviews", 5))
    max_reviews = int(th.get("max_reviews", 150))
    new_min_rev = int(th.get("new_business_min_reviews", 1))
    new_max_rev = int(th.get("new_business_max_reviews", 15))
    new_first_days = int(th.get("new_business_first_review_max_days", 90))
    active_last_days = int(th.get("active_last_review_max_days", 60))
    cache_ttl = int(th.get("cache_ttl_days", 60))
    good_ttl = int(th.get("good_site_cache_ttl_days", 90))

    clauses = ["pipeline_status != 'SENT'"]
    params: list[Any] = []
    if city:
        clauses.append("city = ?")
        params.append(city)
    if niche:
        clauses.append("niche = ?")
        params.append(niche)

    rows = conn.execute(
        f"SELECT * FROM leads WHERE {' AND '.join(clauses)} ORDER BY id ASC",
        params,
    ).fetchall()

    summary: dict[str, Any] = {
        "total": len(rows),
        "passed": 0,
        "skipped_by_reason": {},
    }

    for row in rows:
        lead_id = int(row["id"])
        status = "PASSED"
        skip_reason: str | None = None
        segment: str | None = None
        trigger = row["trigger_summary"] or ""
        ws = row["website_status"] or "UNKNOWN"
        has_contact = bool(
            row["telegram"] or row["whatsapp"] or row["vk_url"] or row["instagram_url"] or row["social_handle"]
        )
        rating = row["rating"]
        reviews = int(row["reviews_count"] or 0)
        branches = int(row["branch_count"] or 1)

        first_dt = parse_iso_date(row["first_review_date"])
        last_dt = parse_iso_date(row["last_review_date"])
        days_since_first = (current - first_dt).days if first_dt else None
        days_since_last = (current - last_dt).days if last_dt else None

        is_new_business = (
            new_min_rev <= reviews <= new_max_rev
            and days_since_first is not None
            and days_since_first <= new_first_days
        )

        if branches > max_branches:
            status = "SKIP_CHAIN"
            skip_reason = f"chain_branches:{branches}>{max_branches}"
        elif ws == "GOOD_WEBSITE":
            status = "SKIP_GOOD_SITE"
            skip_reason = "good_website_confirmed"
        elif not has_contact:
            status = "SKIP_NO_CONTACT"
            skip_reason = "no_direct_messenger_or_social"
        elif rating is not None and rating < min_rating:
            status = "SKIP_DEAD"
            skip_reason = f"low_rating:{rating}<{min_rating}"
        elif reviews > max_reviews:
            status = "SKIP_CHAIN"
            skip_reason = f"too_many_reviews:{reviews}>{max_reviews}"
        elif days_since_last is not None and days_since_last > active_last_days:
            status = "SKIP_DEAD"
            skip_reason = f"stale_reviews:{days_since_last}d>{active_last_days}d"
        elif not is_new_business and reviews < min_reviews:
            status = "SKIP_DEAD"
            skip_reason = f"too_few_reviews:{reviews}<{min_reviews}"
        else:
            # Определяем целевой сегмент (A / B / C)
            if is_new_business and ws in (
                "UNKNOWN",
                "NO_WEBSITE_CONFIRMED",
                "SOCIAL_ONLY",
                "LINK_AGGREGATOR_ONLY",
                "MARKETPLACE_ONLY",
            ):
                segment = "NEW_BUSINESS"
                trigger = f"Новый бизнес ({reviews} отз., первый {days_since_first} дн. назад), сайт: {ws}"
            elif ws in ("OUTDATED_WEBSITE", "BROKEN_WEBSITE"):
                segment = "OUTDATED_SITE"
                trigger = f"Признак устаревшего/битого сайта ({row['domain'] or ws})"
            elif ws in ("NO_WEBSITE_CONFIRMED", "SOCIAL_ONLY", "LINK_AGGREGATOR_ONLY", "MARKETPLACE_ONLY"):
                segment = "NO_SITE_SOCIALS"
                trigger = f"Без собственного сайта ({ws}), активные отзывы и прямой контакт"
            else:
                # Собственный домен — пройдёт в Этап 3 (async httpx аудит)
                segment = "OUTDATED_SITE"
                trigger = f"Собственный домен {row['domain'] or 'не указан'} — очередь на аудит (Этап 3)"

        ttl = good_ttl if status == "SKIP_GOOD_SITE" else cache_ttl
        conn.execute(
            """
            UPDATE leads
            SET pipeline_status = ?, skip_reason = ?, segment = ?, trigger_summary = ?,
                checked_at = ?, updated_at = ?
            WHERE id = ?
            """,
            (status, skip_reason, segment, trigger, now_iso, now_iso, lead_id),
        )
        conn.execute(
            """
            UPDATE cache
            SET entity_status = ?, website_status = ?, checked_at = ?, expires_at = ?
            WHERE lead_id = ?
            """,
            (
                status,
                ws,
                now_iso,
                utc_now_iso(current + timedelta(days=ttl)),
                lead_id,
            ),
        )

        if status == "PASSED":
            summary["passed"] += 1
        else:
            summary["skipped_by_reason"][status] = summary["skipped_by_reason"].get(status, 0) + 1

    conn.commit()
    return summary


def get_compact_stats(
    conn: sqlite3.Connection,
    city: str | None = None,
    niche: str | None = None,
) -> dict[str, Any]:
    clauses: list[str] = []
    params: list[Any] = []
    if city:
        clauses.append("city = ?")
        params.append(city)
    if niche:
        clauses.append("niche = ?")
        params.append(niche)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""

    total = conn.execute(f"SELECT COUNT(*) AS c FROM leads {where}", params).fetchone()["c"]
    status_rows = conn.execute(
        f"SELECT pipeline_status, COUNT(*) AS c FROM leads {where} GROUP BY pipeline_status",
        params,
    ).fetchall()
    by_status = {r["pipeline_status"]: int(r["c"]) for r in status_rows}

    ws_rows = conn.execute(
        f"SELECT website_status, COUNT(*) AS c FROM leads {where} GROUP BY website_status",
        params,
    ).fetchall()
    by_website_status = {r["website_status"]: int(r["c"]) for r in ws_rows}

    seg_rows = conn.execute(
        f"SELECT COALESCE(segment, 'UNASSIGNED') AS seg, COUNT(*) AS c FROM leads {where} GROUP BY seg",
        params,
    ).fetchall()
    by_segment = {r["seg"]: int(r["c"]) for r in seg_rows}

    now_iso = utc_now_iso()
    cached_keys = conn.execute(
        "SELECT COUNT(*) AS c FROM cache WHERE expires_at > ?", (now_iso,)
    ).fetchone()["c"]

    skipped = {k: v for k, v in by_status.items() if k.startswith("SKIP_")}
    return {
        "total": int(total),
        "cached_keys": int(cached_keys),
        "passed": int(by_status.get("PASSED", 0)),
        "new": int(by_status.get("NEW", 0)),
        "sent": int(by_status.get("SENT", 0)),
        "skipped_by_reason": skipped,
        "by_website_status": by_website_status,
        "by_segment": by_segment,
    }


def log_collection_run(
    conn: sqlite3.Connection,
    source: str,
    city: str,
    niche: str,
    status: str,
    collected: int = 0,
    inserted: int = 0,
    cached: int = 0,
    passed: int = 0,
    note: str = "",
) -> int:
    cursor = conn.execute(
        """
        INSERT INTO collection_runs (source, city, niche, status, collected, inserted, cached, passed, note, ran_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (source, city, niche, status, collected, inserted, cached, passed, note, utc_now_iso()),
    )
    conn.commit()
    return int(cursor.lastrowid)
```


## `leadgen/normalize.py`

```python
"""Нормализация телефонов, доменов, названий и первичная классификация URL."""

from __future__ import annotations

import re
from typing import Any
from urllib.parse import urlparse

LEGAL_PREFIX_RE = re.compile(
    r"\b(ооо|ип|ао|зао|пао|оао|тд|торговый дом|студия|салон|фабрика|компания|магазин|мастерская)\b",
    re.IGNORECASE,
)
NON_ALNUM_RE = re.compile(r"[^a-zа-яё0-9]+", re.IGNORECASE)
PHONE_DIGITS_RE = re.compile(r"\D+")


def normalize_phone(raw: str | None) -> str | None:
    if not raw:
        return None
    digits = PHONE_DIGITS_RE.sub("", raw)
    if not digits:
        return None
    if len(digits) == 11 and digits.startswith("8"):
        digits = "7" + digits[1:]
    elif len(digits) == 10 and digits.startswith("9"):
        digits = "7" + digits
    elif len(digits) == 10 and digits[0] in ("3", "4", "8"):
        digits = "7" + digits
    if len(digits) == 11 and digits.startswith("7"):
        return f"+{digits}"
    if 7 <= len(digits) <= 15:
        return f"+{digits}"
    return None


def normalize_name(raw: str | None) -> str:
    if not raw:
        return ""
    cleaned = raw.lower().replace("ё", "е")
    cleaned = LEGAL_PREFIX_RE.sub(" ", cleaned)
    cleaned = NON_ALNUM_RE.sub(" ", cleaned).strip()
    return re.sub(r"\s+", " ", cleaned)


def normalize_domain(raw_url: str | None) -> str | None:
    if not raw_url:
        return None
    val = raw_url.strip()
    if not val:
        return None
    if "://" not in val:
        val = "https://" + val
    parsed = urlparse(val)
    host = (parsed.hostname or "").lower().strip(".")
    if not host or "." not in host:
        return None
    if host.startswith("www."):
        host = host[4:]
    path = (parsed.path or "").strip("/")
    if host == "yandex.ru" and path.startswith("maps"):
        return "yandex.ru/maps"
    return host


def normalize_social_handle(
    telegram: str | None = None,
    whatsapp: str | None = None,
    vk_url: str | None = None,
    instagram_url: str | None = None,
    website_raw: str | None = None,
) -> str | None:
    """Возвращает канонический ключ соцсети/мессенджера для дедупликации."""
    if telegram:
        handle = telegram.strip().lower()
        handle = re.sub(r"^https?://(www\.)?(t\.me|telegram\.me)/", "", handle)
        handle = handle.strip("/@").split("?")[0].split("/")[0]
        if handle:
            return f"tg:{handle}"

    if whatsapp:
        wa_phone = normalize_phone(whatsapp)
        if wa_phone:
            return f"wa:{wa_phone}"
        handle = whatsapp.strip().lower()
        handle = re.sub(r"^https?://(www\.)?(wa\.me|api\.whatsapp\.com)/", "", handle)
        handle = handle.strip("/").split("?")[0]
        if handle:
            return f"wa:{handle}"

    if vk_url:
        handle = vk_url.strip().lower()
        handle = re.sub(r"^https?://(www\.)?(vk\.com|vk\.ru)/", "", handle)
        handle = handle.strip("/").split("?")[0].split("/")[0]
        if handle:
            return f"vk:{handle}"

    if instagram_url:
        handle = instagram_url.strip().lower()
        handle = re.sub(r"^https?://(www\.)?instagram\.com/", "", handle)
        handle = handle.strip("/@").split("?")[0].split("/")[0]
        if handle:
            return f"ig:{handle}"

    if website_raw:
        dom = normalize_domain(website_raw)
        if dom in ("vk.com", "vk.ru"):
            return normalize_social_handle(vk_url=website_raw)
        if dom in ("t.me", "telegram.me"):
            return normalize_social_handle(telegram=website_raw)
        if dom in ("wa.me", "api.whatsapp.com"):
            return normalize_social_handle(whatsapp=website_raw)
        if dom == "instagram.com":
            return normalize_social_handle(instagram_url=website_raw)
    return None


def _matches_domain_list(domain: str, patterns: list[str]) -> bool:
    for pattern in patterns:
        p = pattern.lower().strip()
        if not p:
            continue
        if "/" in p:
            if domain == p or domain.startswith(p + "/"):
                return True
        elif domain == p or domain.endswith("." + p):
            return True
    return False


def classify_website_url(
    raw_url: str | None, config: dict[str, Any]
) -> tuple[str, str | None]:
    """Быстрая (бессетевая) классификация URL на Этапе 1.

    Возвращает (website_status, matched_signal).
    Пустой URL получает статус UNKNOWN (подтверждается в NO_WEBSITE_CONFIRMED на этапе веб-проверки).
    """
    domain = normalize_domain(raw_url)
    if not domain:
        return "UNKNOWN", None

    pseudo = config.get("pseudo_sites", {})
    if _matches_domain_list(domain, pseudo.get("social", [])):
        return "SOCIAL_ONLY", f"social:{domain}"
    if _matches_domain_list(domain, pseudo.get("link_aggregator", [])):
        return "LINK_AGGREGATOR_ONLY", f"aggregator:{domain}"
    if _matches_domain_list(domain, pseudo.get("marketplace_or_booking", [])):
        return "MARKETPLACE_ONLY", f"marketplace:{domain}"

    builders = config.get("outdated_builders", {}).get("domains", [])
    if _matches_domain_list(domain, builders):
        return "OUTDATED_WEBSITE", f"builder_subdomain:{domain}"

    return "UNKNOWN", f"own_domain:{domain}"


_NOISE_TG = {"share", "iv", "s", "joinchat", "proxy", "addstickers", "socks"}
_NOISE_VK = {"share.php", "dev", "widget", "widgets", "away.php", "images", "js", "css", "login.php"}


def extract_social_contacts_from_html(html: str) -> dict[str, str]:
    """Извлекает прямые контакты (telegram / whatsapp / vk_url / instagram_url) из HTML."""
    out: dict[str, str] = {}
    if not html:
        return out
    chunk = html[:200_000]

    for m in re.finditer(r"https?://(?:www\.)?(?:t\.me|telegram\.me)/([A-Za-z0-9_]{3,})", chunk, re.I):
        handle = m.group(1).lower()
        if handle not in _NOISE_TG:
            out["telegram"] = f"https://t.me/{m.group(1)}"
            break

    for m in re.finditer(
        r"https?://(?:www\.)?(?:wa\.me/(\d{7,15})|api\.whatsapp\.com/send\?[^\"'\s<>]*phone=(\d{7,15}))",
        chunk,
        re.I,
    ):
        num = m.group(1) or m.group(2)
        if num:
            out["whatsapp"] = f"https://wa.me/{num}"
            break

    for m in re.finditer(r"https?://(?:www\.)?(?:vk\.com|vk\.ru)/([A-Za-z0-9_.]{3,})", chunk, re.I):
        handle = m.group(1).lower()
        if handle not in _NOISE_VK and not handle.endswith((".js", ".css", ".png", ".jpg")):
            out["vk_url"] = f"https://vk.com/{m.group(1)}"
            break

    for m in re.finditer(r"https?://(?:www\.)?instagram\.com/([A-Za-z0-9_.]{3,})", chunk, re.I):
        handle = m.group(1).lower()
        if handle not in ("p", "reel", "stories", "explore"):
            out["instagram_url"] = f"https://instagram.com/{m.group(1)}"
            break

    return out
```


## `leadgen/pilot_data.py`

```python
"""Детерминированный тестовый набор Этапа 1: 1 город (Екатеринбург) × 1 ниша (Кухни на заказ).

Проверяет все ветки воронки Этапа 1 без сетевых вызовов:
- Сценарий A: соцсети / Taplink / Avito вместо сайта
- Сценарий B: устаревшие поддомены конструкторов (tilda.ws, blizko.ru, ucoz.ru)
- Сценарий C: недавно открывшийся бизнес (1–15 отзывов, первый отзыв <= 90 дней)
- Отсев сети (>2 филиалов -> SKIP_CHAIN)
- Отсев по отсутствию прямых контактов (-> SKIP_NO_CONTACT)
- Отсев неактивной карточки / низкого рейтинга (-> SKIP_DEAD)
- Кэширование подтверждённого хорошего сайта на 90 дней (-> SKIP_GOOD_SITE)
- Мгновенный кэш-хит при повторной подаче того же телефона / source_id / social_handle
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from leadgen.db import utc_now


def _iso_days_ago(days: int, now: datetime) -> str:
    return (now - timedelta(days=days)).strftime("%Y-%m-%d")


def get_yekaterinburg_kitchens_pilot(now: datetime | None = None) -> list[dict[str, Any]]:
    ref = now or utc_now()
    city = "Екатеринбург"
    niche = "Кухни на заказ"

    return [
        # 1. Сегмент A (SOCIAL_ONLY) — живой бизнес, только VK + TG
        {
            "source": "twogis",
            "source_id": "2gis_ekb_k_001",
            "name": "Студия кухонь Урал-Мастер",
            "city": city,
            "niche": niche,
            "address": "ул. Малышева, 51",
            "phone": "8 (343) 201-44-11",
            "website": "https://vk.com/ural_master_kitchens",
            "telegram": "@ural_master_ekb",
            "vk_url": "https://vk.com/ural_master_kitchens",
            "rating": 4.8,
            "reviews_count": 38,
            "first_review_date": _iso_days_ago(420, ref),
            "last_review_date": _iso_days_ago(11, ref),
        },
        # 2. Сегмент A (LINK_AGGREGATOR_ONLY) — Taplink + WhatsApp
        {
            "source": "ymaps",
            "source_id": "ym_ekb_k_002",
            "name": "Кухни с характером",
            "city": city,
            "niche": niche,
            "address": "ул. Белинского, 86",
            "phone": "+7 (912) 602-88-19",
            "website": "https://taplink.cc/kuhni_harakter_ekb",
            "whatsapp": "https://wa.me/79126028819",
            "rating": 4.9,
            "reviews_count": 64,
            "first_review_date": _iso_days_ago(310, ref),
            "last_review_date": _iso_days_ago(7, ref),
        },
        # 3. Сегмент B (OUTDATED_WEBSITE) — бесплатный поддомен .tilda.ws
        {
            "source": "twogis",
            "source_id": "2gis_ekb_k_003",
            "name": "Мебельная мастерская Вектор",
            "city": city,
            "niche": niche,
            "address": "ул. Щорса, 29",
            "phone": "+7 343 318-22-05",
            "website": "http://vektor-mebel-ekb.tilda.ws",
            "telegram": "https://t.me/vektor_mebel_ekb",
            "rating": 4.6,
            "reviews_count": 29,
            "first_review_date": _iso_days_ago(540, ref),
            "last_review_date": _iso_days_ago(18, ref),
        },
        # 4. Сегмент B (OUTDATED_WEBSITE) — каталог на blizko.ru
        {
            "source": "ymaps",
            "source_id": "ym_ekb_k_004",
            "name": "Ателье мебели Сканди-Урал",
            "city": city,
            "niche": niche,
            "address": "пр. Космонавтов, 41",
            "phone": "8-922-110-77-30",
            "website": "https://skandi-ural.blizko.ru",
            "whatsapp": "+79221107730",
            "vk_url": "https://vk.com/skandi_ural_ekb",
            "rating": 4.5,
            "reviews_count": 47,
            "first_review_date": _iso_days_ago(610, ref),
            "last_review_date": _iso_days_ago(24, ref),
        },
        # 5. Сегмент C (NEW_BUSINESS) — открылись недавно (8 отзывов, первый 34 дня назад)
        {
            "source": "ymaps",
            "source_id": "ym_ekb_k_005",
            "name": "Норд Кухни",
            "city": city,
            "niche": niche,
            "address": "ул. Татищева, 77",
            "phone": "+7 (904) 541-90-12",
            "website": "",
            "telegram": "@nord_kuhni_ekb",
            "vk_url": "https://vk.com/nord_kuhni_ekb",
            "rating": 5.0,
            "reviews_count": 8,
            "first_review_date": _iso_days_ago(34, ref),
            "last_review_date": _iso_days_ago(4, ref),
        },
        # 6. Сегмент A (MARKETPLACE_ONLY) — только Avito + Telegram
        {
            "source": "twogis",
            "source_id": "2gis_ekb_k_006",
            "name": "ИП Самойлов Кухни",
            "city": city,
            "niche": niche,
            "address": "ул. Амундсена, 65",
            "phone": "89122456011",
            "website": "https://www.avito.ru/ekaterinburg/samoilov-kuhni",
            "telegram": "@samoilov_kitchen",
            "rating": 4.7,
            "reviews_count": 19,
            "first_review_date": _iso_days_ago(210, ref),
            "last_review_date": _iso_days_ago(15, ref),
        },
        # 7. Кандидат с собственным доменом -> очередь на Этап 3 (httpx + Playwright)
        {
            "source": "osm_overture",
            "source_id": "osm_ekb_k_007",
            "name": "Фабрика кухонь Березка",
            "city": city,
            "niche": niche,
            "address": "Сибирский тракт, 12",
            "phone": "+7 (343) 268-14-90",
            "website": "https://berezka-kuhni-ekb.ru",
            "whatsapp": "+79122681490",
            "rating": 4.4,
            "reviews_count": 52,
            "first_review_date": _iso_days_ago(720, ref),
            "last_review_date": _iso_days_ago(19, ref),
        },
        # 8. Подтверждённый хороший сайт -> SKIP_GOOD_SITE (кэш-игнор 90 дней)
        {
            "source": "twogis",
            "source_id": "2gis_ekb_k_008",
            "name": "Премиум Кухни Ателье",
            "city": city,
            "niche": niche,
            "address": "ул. Радищева, 28",
            "phone": "+7 (343) 380-11-55",
            "website": "https://premium-atelier-ekb.ru",
            "website_status": "GOOD_WEBSITE",
            "telegram": "@premium_atelier",
            "rating": 4.9,
            "reviews_count": 88,
            "first_review_date": _iso_days_ago(600, ref),
            "last_review_date": _iso_days_ago(5, ref),
        },
        # 9. Отсев: нет прямых контактов (мессенджеров/соцсетей) -> SKIP_NO_CONTACT
        {
            "source": "twogis",
            "source_id": "2gis_ekb_k_009",
            "name": "ООО УралМебельТорг",
            "city": city,
            "niche": niche,
            "address": "ул. Фронтовых Бригад, 18",
            "phone": "+7 (343) 222-90-01",
            "website": "http://uralmebeltorg.ucoz.ru",
            "rating": 4.3,
            "reviews_count": 14,
            "first_review_date": _iso_days_ago(300, ref),
            "last_review_date": _iso_days_ago(20, ref),
        },
        # 10. Отсев: мёртвая карточка (последний отзыв 190 дней назад) -> SKIP_DEAD
        {
            "source": "ymaps",
            "source_id": "ym_ekb_k_010",
            "name": "Кухни Классик",
            "city": city,
            "niche": niche,
            "address": "ул. 8 Марта, 149",
            "phone": "+7 (343) 211-04-88",
            "website": "https://vk.com/kuhni_classic_old",
            "vk_url": "https://vk.com/kuhni_classic_old",
            "rating": 4.4,
            "reviews_count": 12,
            "first_review_date": _iso_days_ago(700, ref),
            "last_review_date": _iso_days_ago(190, ref),
        },
        # 11-13. Сеть (3 филиала с одним normalized_name в городе) -> SKIP_CHAIN
        {
            "source": "twogis",
            "source_id": "2gis_ekb_k_011a",
            "name": "Салон Кухни Мария",
            "city": city,
            "niche": niche,
            "address": "ул. Вайнера, 10",
            "phone": "+7 (343) 300-01-01",
            "website": "https://vk.com/marya_ekb_1",
            "telegram": "@marya_ekb_1",
            "rating": 4.7,
            "reviews_count": 61,
            "first_review_date": _iso_days_ago(500, ref),
            "last_review_date": _iso_days_ago(6, ref),
        },
        {
            "source": "twogis",
            "source_id": "2gis_ekb_k_011b",
            "name": "Студия Кухни Мария",
            "city": city,
            "niche": niche,
            "address": "ул. Металлургов, 84",
            "phone": "+7 (343) 300-01-02",
            "website": "https://vk.com/marya_ekb_2",
            "telegram": "@marya_ekb_2",
            "rating": 4.6,
            "reviews_count": 44,
            "first_review_date": _iso_days_ago(480, ref),
            "last_review_date": _iso_days_ago(9, ref),
        },
        {
            "source": "ymaps",
            "source_id": "ym_ekb_k_011c",
            "name": "ООО Кухни Мария",
            "city": city,
            "niche": niche,
            "address": "ул. Свердлова, 22",
            "phone": "+7 (343) 300-01-03",
            "website": "https://vk.com/marya_ekb_3",
            "telegram": "@marya_ekb_3",
            "rating": 4.8,
            "reviews_count": 53,
            "first_review_date": _iso_days_ago(450, ref),
            "last_review_date": _iso_days_ago(3, ref),
        },
        # 14. Дубликат записи #1 из другого источника (тот же телефон в другом формате) -> CACHED
        {
            "source": "ymaps",
            "source_id": "ym_ekb_k_dup_001",
            "name": "ООО Урал-Мастер",
            "city": city,
            "niche": niche,
            "address": "ул. Малышева, 51",
            "phone": "+7-343-201-44-11",
            "website": "https://vk.com/ural_master_kitchens",
            "telegram": "@ural_master_ekb",
            "rating": 4.8,
            "reviews_count": 38,
            "first_review_date": _iso_days_ago(420, ref),
            "last_review_date": _iso_days_ago(11, ref),
        },
    ]
```


## `leadgen/pipeline/__init__.py`

```python
"""Модули обработки пайплайна: дедупликация, аудит сайтов, свежесть, скоринг."""
```


## `leadgen/pipeline/dedup.py`

```python
"""Пакетная дедупликация и ранний префильтр (Этап 1)."""

from __future__ import annotations

import sqlite3
from datetime import datetime
from typing import Any, Iterable

from leadgen.db import ingest_lead, run_prefilter


def ingest_batch(
    conn: sqlite3.Connection,
    items: Iterable[dict[str, Any]],
    config: dict[str, Any],
    now: datetime | None = None,
) -> dict[str, Any]:
    """Принимает пакет сырых карточек и возвращает компактную статистику без шума в stdout."""
    stats: dict[str, Any] = {
        "total": 0,
        "inserted": 0,
        "updated": 0,
        "cached": 0,
        "errors": 0,
    }
    for item in items:
        stats["total"] += 1
        try:
            res = ingest_lead(conn, item, config, now=now)
            action = res["action"]
            if action == "INSERTED":
                stats["inserted"] += 1
            elif action == "UPDATED":
                stats["updated"] += 1
            elif action == "CACHED":
                stats["cached"] += 1
        except ValueError:
            stats["errors"] += 1
    return stats


def run_stage1_funnel(
    conn: sqlite3.Connection,
    items: Iterable[dict[str, Any]],
    config: dict[str, Any],
    city: str | None = None,
    niche: str | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    ingest_stats = ingest_batch(conn, items, config, now=now)
    prefilter_stats = run_prefilter(conn, config, city=city, niche=niche, now=now)
    return {
        "ingest": ingest_stats,
        "prefilter": prefilter_stats,
    }
```


## `leadgen/pipeline/freshness.py`

```python
"""Проверка свежести отзывов/постов и финальная сегментация лида (Этап 3)."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any

from leadgen.db import parse_iso_date, utc_now


@dataclass(frozen=True)
class FreshnessAssessment:
    days_since_first_review: int | None
    days_since_last_review: int | None
    is_active_business: bool
    is_new_business: bool


def days_since(date_str: str | None, now: datetime | None = None) -> int | None:
    parsed = parse_iso_date(date_str)
    if not parsed:
        return None
    ref = now or utc_now()
    return (ref - parsed).days


def assess_freshness(
    first_review_date: str | None,
    last_review_date: str | None,
    reviews_count: int,
    config: dict[str, Any],
    now: datetime | None = None,
) -> FreshnessAssessment:
    """Оценивает живость бизнеса и признак недавнего открытия (Сценарий C)."""
    th = config.get("thresholds", {})
    active_max_days = int(th.get("active_last_review_max_days", 60))
    new_min_rev = int(th.get("new_business_min_reviews", 1))
    new_max_rev = int(th.get("new_business_max_reviews", 15))
    new_first_max_days = int(th.get("new_business_first_review_max_days", 90))

    d_first = days_since(first_review_date, now=now)
    d_last = days_since(last_review_date, now=now)

    is_active = d_last is not None and d_last <= active_max_days
    is_new = (
        new_min_rev <= reviews_count <= new_max_rev
        and d_first is not None
        and d_first <= new_first_max_days
    )
    return FreshnessAssessment(
        days_since_first_review=d_first,
        days_since_last_review=d_last,
        is_active_business=is_active,
        is_new_business=is_new,
    )


def determine_segment_after_audit(
    website_status: str,
    freshness: FreshnessAssessment,
    outdated_score: int,
    threshold: int = 5,
    domain: str | None = None,
    reasons: list[str] | None = None,
) -> tuple[str, str | None, str]:
    """Возвращает (pipeline_status, segment, trigger_summary) по итогам Этапа 3.

    Технические ошибки (TECH_HTTP_403, TECH_CAPTCHA, TECH_TIMEOUT, TECH_ACCESS_ERROR)
    никогда не превращаются в NO_WEBSITE_CONFIRMED и не отсеивают компанию как GOOD_SITE.
    """
    reason_str = ", ".join(reasons or [])

    if website_status == "GOOD_WEBSITE":
        return (
            "SKIP_GOOD_SITE",
            None,
            f"Хороший современный сайт ({domain or 'ok'}, outdated_score={outdated_score}<{threshold}) — кэш 90 дн.",
        )

    if website_status.startswith("TECH_"):
        return (
            "PASSED",
            "OUTDATED_SITE",
            f"Техническое ограничение проверки ({website_status}) для {domain or 'сайта'} — требуется ручная/повторная проверка",
        )

    if freshness.is_new_business and website_status in (
        "UNKNOWN",
        "NO_WEBSITE_CONFIRMED",
        "SOCIAL_ONLY",
        "LINK_AGGREGATOR_ONLY",
        "MARKETPLACE_ONLY",
    ):
        return (
            "PASSED",
            "NEW_BUSINESS",
            f"Новый бизнес (первый отзыв {freshness.days_since_first_review} дн. назад), сайт: {website_status}",
        )

    if website_status in ("BROKEN_WEBSITE", "OUTDATED_WEBSITE"):
        detail = reason_str or f"outdated_score={outdated_score}"
        return (
            "PASSED",
            "OUTDATED_SITE",
            f"Сайт требует обновления ({website_status}, балл {outdated_score}): {detail}",
        )

    if website_status in (
        "NO_WEBSITE_CONFIRMED",
        "SOCIAL_ONLY",
        "LINK_AGGREGATOR_ONLY",
        "MARKETPLACE_ONLY",
    ):
        return (
            "PASSED",
            "NO_SITE_SOCIALS",
            f"Без полноценного сайта ({website_status}), активный бизнес с прямым контактом",
        )

    return (
        "PASSED",
        "OUTDATED_SITE",
        f"Статус {website_status} ({domain or 'без домена'}) — требуется перепроверка",
    )
```


## `leadgen/pipeline/scorer.py`

```python
"""Финальный скоринг 0–20, приоритизация и компактный экспорт batch_ready.json (Этап 4).

Шкала 0–20 (детерминированная, 0 платных API):
  1. Сила триггера сайта / сегмента (0–6)
  2. Прямой канал связи с ЛПР (0–5)
  3. Платёжеспособность и свежесть отзывов (0–4)
  4. Приоритет ниши и волны города из config.yaml (0–3)
  5. Оптимальный размер локального бизнеса (0–2)
"""

from __future__ import annotations

import json
import sqlite3
from dataclasses import asdict, dataclass
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

from leadgen.db import utc_now, utc_now_iso
from leadgen.pipeline.freshness import assess_freshness


@dataclass(frozen=True)
class ScoreBreakdown:
    website_trigger: int
    direct_channel: int
    reviews_freshness: int
    niche_city_priority: int
    local_scale: int
    total: int
    tier: str
    recommended_channel: str
    outreach_hook: str
    reasons: list[str]


def _pick_recommended_channel(lead: dict[str, Any]) -> tuple[str, int, str]:
    if lead.get("telegram"):
        return "telegram", 5, "прямой Telegram (+5)"
    if lead.get("whatsapp"):
        return "whatsapp", 4, "прямой WhatsApp (+4)"
    if lead.get("vk_url"):
        return "vk", 3, "открытая группа VK (+3)"
    if lead.get("instagram_url") or lead.get("social_handle"):
        return "social", 3, "прямая соцсеть (+3)"
    if lead.get("normalized_phone"):
        return "phone", 1, "только телефон (+1)"
    return "none", 0, "нет прямого контакта (0)"


def _niche_city_points(city: str, niche: str, config: dict[str, Any]) -> tuple[int, list[str]]:
    pts = 0
    notes: list[str] = []
    niches_cfg = config.get("niches", {})
    p1 = {x.lower().strip() for x in niches_cfg.get("priority_1", [])}
    p2 = {x.lower().strip() for x in niches_cfg.get("priority_2", [])}
    n_low = (niche or "").lower().strip()
    if n_low in p1:
        pts += 2
        notes.append("ниша приоритет 1 (+2)")
    elif n_low in p2:
        pts += 1
        notes.append("ниша приоритет 2 (+1)")

    cities_cfg = config.get("cities", {})
    priority_cities = {
        x.lower().strip()
        for wave in ("wave_1", "wave_2")
        for x in cities_cfg.get(wave, [])
    }
    if (city or "").lower().strip() in priority_cities:
        pts += 1
        notes.append("город волны 1–2 (+1)")
    return pts, notes


def _build_outreach_hook(lead: dict[str, Any], audit: dict[str, Any] | None) -> str:
    ws = str(lead.get("website_status") or "UNKNOWN")
    domain = lead.get("domain") or lead.get("website_raw")
    reviews = int(lead.get("reviews_count") or 0)
    rating = lead.get("rating")
    rating_str = f"{float(rating):.1f}★" if rating is not None else "активная карточка"

    if ws == "BROKEN_WEBSITE":
        http_code = audit.get("http_status") if audit else None
        code_hint = f"отдаёт HTTP {http_code}" if http_code else "не открывается корректно"
        return (
            f"Сайт {domain or 'компании'} {code_hint} — при рейтинге {rating_str} ({reviews} отз.) "
            f"часть обращений теряется до заявки."
        )
    if ws == "OUTDATED_WEBSITE":
        cms = audit.get("cms_or_builder") if audit else None
        cms_hint = f" на {cms}" if cms else ""
        return (
            f"Текущий сайт {domain or ''}{cms_hint} устарел и теряет мобильный трафик при живом спросе "
            f"({rating_str}, {reviews} отз.)."
        )
    if lead.get("segment") == "NEW_BUSINESS":
        return (
            f"Недавно открылись ({reviews} отз., {rating_str}) и пока без полноценного сайта — "
            f"можно быстро забрать локальный поиск."
        )
    if ws in ("NO_WEBSITE_CONFIRMED", "SOCIAL_ONLY", "LINK_AGGREGATOR_ONLY", "MARKETPLACE_ONLY"):
        return (
            f"Высокий рейтинг {rating_str} ({reviews} отз.), но заявки идут только через соцсети/карты "
            f"без собственного сайта с каталогом и расчётом."
        )
    if ws.startswith("TECH_"):
        return (
            f"Сайт {domain or ''} ограничил автопроверку ({ws}) — проверить вручную перед отправкой."
        )
    return lead.get("trigger_summary") or f"Локальный бизнес ({rating_str}, {reviews} отз.) — проверить актуальность сайта."


def calculate_lead_score(
    lead: dict[str, Any] | sqlite3.Row,
    config: dict[str, Any],
    latest_audit: dict[str, Any] | sqlite3.Row | None = None,
    now: datetime | None = None,
) -> ScoreBreakdown:
    """Рассчитывает детерминированный скоринг лида 0–20 и повод для персонализации."""
    lead_d = dict(lead)
    audit_d = dict(latest_audit) if latest_audit is not None else None
    current = now or utc_now()
    reasons: list[str] = []

    ws = str(lead_d.get("website_status") or "UNKNOWN")
    segment = lead_d.get("segment")
    freshness = assess_freshness(
        first_review_date=lead_d.get("first_review_date"),
        last_review_date=lead_d.get("last_review_date"),
        reviews_count=int(lead_d.get("reviews_count") or 0),
        config=config,
        now=current,
    )

    # 1. Сила триггера сайта / сегмента (0–6)
    if ws in ("OUTDATED_WEBSITE", "BROKEN_WEBSITE"):
        website_pts = 6
        reasons.append(f"подтверждённый устаревший/битый сайт ({ws}, +6)")
    elif ws in ("NO_WEBSITE_CONFIRMED", "SOCIAL_ONLY", "LINK_AGGREGATOR_ONLY", "MARKETPLACE_ONLY"):
        if segment == "NEW_BUSINESS" or freshness.is_new_business:
            website_pts = 5
            reasons.append(f"новый бизнес без сайта ({ws}, +5)")
        else:
            website_pts = 4
            reasons.append(f"активный бизнес без сайта ({ws}, +4)")
    elif ws == "GOOD_WEBSITE":
        website_pts = 0
        reasons.append("современный сайт (0)")
    elif ws.startswith("TECH_"):
        website_pts = 2
        reasons.append(f"тех. ограничение проверки ({ws}, +2)")
    else:
        website_pts = 3 if (segment == "NEW_BUSINESS" or freshness.is_new_business) else 2
        reasons.append(f"статус сайта {ws} (+{website_pts})")

    # 2. Прямой канал связи (0–5)
    channel, channel_pts, channel_reason = _pick_recommended_channel(lead_d)
    reasons.append(channel_reason)

    # 3. Платёжеспособность и свежесть отзывов (0–4)
    reviews_pts = 0
    rating = lead_d.get("rating")
    if rating is not None:
        r_val = float(rating)
        if r_val >= 4.6:
            reviews_pts += 2
            reasons.append(f"высокий рейтинг {r_val:.1f} (+2)")
        elif r_val >= float(config.get("thresholds", {}).get("min_rating", 4.2)):
            reviews_pts += 1
            reasons.append(f"рейтинг {r_val:.1f} (+1)")

    if freshness.days_since_last_review is not None and freshness.days_since_last_review <= 30:
        reviews_pts += 2
        reasons.append(f"свежий отзыв {freshness.days_since_last_review} дн. назад (+2)")
    elif freshness.is_active_business or freshness.is_new_business:
        reviews_pts += 1
        reasons.append("активные отзывы за 60–90 дн. (+1)")

    # 4. Приоритет ниши и волны города (0–3)
    niche_city_pts, nc_notes = _niche_city_points(
        str(lead_d.get("city") or ""),
        str(lead_d.get("niche") or ""),
        config,
    )
    reasons.extend(nc_notes)

    # 5. Оптимальный размер локального бизнеса (0–2)
    scale_pts = 0
    branches = int(lead_d.get("branch_count") or 1)
    reviews_count = int(lead_d.get("reviews_count") or 0)
    if branches == 1:
        scale_pts += 1
        reasons.append("1 точка / прямой ЛПР (+1)")
    if (10 <= reviews_count <= 100) or (
        (segment == "NEW_BUSINESS" or freshness.is_new_business) and 3 <= reviews_count <= 15
    ):
        scale_pts += 1
        reasons.append(f"оптимальный объём отзывов ({reviews_count}, +1)")

    total = max(0, min(20, website_pts + channel_pts + reviews_pts + niche_city_pts + scale_pts))
    if total >= 15:
        tier = "A"
    elif total >= 11:
        tier = "B"
    else:
        tier = "C"

    hook = _build_outreach_hook(lead_d, audit_d)
    return ScoreBreakdown(
        website_trigger=website_pts,
        direct_channel=channel_pts,
        reviews_freshness=reviews_pts,
        niche_city_priority=niche_city_pts,
        local_scale=scale_pts,
        total=total,
        tier=tier,
        recommended_channel=channel,
        outreach_hook=hook,
        reasons=reasons,
    )


def _fetch_latest_audits_map(conn: sqlite3.Connection, lead_ids: list[int]) -> dict[int, dict[str, Any]]:
    if not lead_ids:
        return {}
    placeholders = ",".join("?" for _ in lead_ids)
    rows = conn.execute(
        f"""
        SELECT sa.*
        FROM site_audits sa
        INNER JOIN (
            SELECT lead_id, MAX(id) AS max_id
            FROM site_audits
            WHERE lead_id IN ({placeholders})
            GROUP BY lead_id
        ) latest ON latest.max_id = sa.id
        """,
        lead_ids,
    ).fetchall()
    return {int(r["lead_id"]): dict(r) for r in rows}


def score_leads_in_db(
    conn: sqlite3.Connection,
    config: dict[str, Any],
    city: str | None = None,
    niche: str | None = None,
    only_passed: bool = False,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Пересчитывает и сохраняет скоринг 0–20 в таблице leads."""
    current = now or utc_now()
    now_iso = utc_now_iso(current)

    clauses: list[str] = []
    params: list[Any] = []
    if only_passed:
        clauses.append("pipeline_status = 'PASSED'")
    if city:
        clauses.append("city = ?")
        params.append(city)
    if niche:
        clauses.append("niche = ?")
        params.append(niche)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""

    rows = conn.execute(f"SELECT * FROM leads {where} ORDER BY id ASC", params).fetchall()
    audits_map = _fetch_latest_audits_map(conn, [int(r["id"]) for r in rows])

    tiers = {"A": 0, "B": 0, "C": 0}
    passed_scores: list[int] = []
    ranked_passed: list[dict[str, Any]] = []

    for row in rows:
        lead_id = int(row["id"])
        breakdown = calculate_lead_score(row, config, audits_map.get(lead_id), now=current)
        conn.execute(
            "UPDATE leads SET score = ?, updated_at = ? WHERE id = ?",
            (breakdown.total, now_iso, lead_id),
        )
        if row["pipeline_status"] == "PASSED":
            tiers[breakdown.tier] += 1
            passed_scores.append(breakdown.total)
            ranked_passed.append(
                {
                    "id": lead_id,
                    "name": row["name"],
                    "score": breakdown.total,
                    "tier": breakdown.tier,
                    "segment": row["segment"],
                    "website_status": row["website_status"],
                    "channel": breakdown.recommended_channel,
                }
            )

    conn.commit()
    ranked_passed.sort(key=lambda x: (-x["score"], x["id"]))
    avg_score = round(sum(passed_scores) / len(passed_scores), 1) if passed_scores else 0.0

    return {
        "scored_total": len(rows),
        "passed_scored": len(passed_scores),
        "avg_passed_score": avg_score,
        "tiers": tiers,
        "top_5": ranked_passed[:5],
    }


def export_passed_batch(
    conn: sqlite3.Connection,
    out_path: str | Path,
    limit: int = 20,
    city: str | None = None,
    niche: str | None = None,
    config: dict[str, Any] | None = None,
    min_score: int = 0,
    segment: str | None = None,
    exclude_tech: bool = False,
) -> dict[str, Any]:
    """Экспортирует компактный ранжированный JSON-батч прошедших отбор лидов."""
    cfg = config or {
        "cities": {},
        "niches": {},
        "thresholds": {
            "min_rating": 4.2,
            "active_last_review_max_days": 60,
            "new_business_min_reviews": 1,
            "new_business_max_reviews": 15,
            "new_business_first_review_max_days": 90,
        },
    }
    now = utc_now()
    score_leads_in_db(conn, cfg, city=city, niche=niche, only_passed=True, now=now)

    clauses = ["pipeline_status = 'PASSED'", "score >= ?"]
    params: list[Any] = [int(min_score)]
    if city:
        clauses.append("city = ?")
        params.append(city)
    if niche:
        clauses.append("niche = ?")
        params.append(niche)
    if segment:
        clauses.append("segment = ?")
        params.append(segment)
    if exclude_tech:
        clauses.append("website_status NOT LIKE 'TECH_%'")
    params.append(int(limit))

    rows = conn.execute(
        f"""
        SELECT *
        FROM leads
        WHERE {' AND '.join(clauses)}
        ORDER BY score DESC, reviews_count DESC, id ASC
        LIMIT ?
        """,
        params,
    ).fetchall()

    audits_map = _fetch_latest_audits_map(conn, [int(r["id"]) for r in rows])
    tiers = {"A": 0, "B": 0, "C": 0}
    items: list[dict[str, Any]] = []

    for r in rows:
        lead_id = int(r["id"])
        bd = calculate_lead_score(r, cfg, audits_map.get(lead_id), now=now)
        tiers[bd.tier] += 1
        items.append(
            {
                "id": lead_id,
                "score": bd.total,
                "tier": bd.tier,
                "score_breakdown": {
                    "website_trigger": bd.website_trigger,
                    "direct_channel": bd.direct_channel,
                    "reviews_freshness": bd.reviews_freshness,
                    "niche_city_priority": bd.niche_city_priority,
                    "local_scale": bd.local_scale,
                },
                "name": r["name"],
                "city": r["city"],
                "niche": r["niche"],
                "segment": r["segment"],
                "website_status": r["website_status"],
                "recommended_channel": bd.recommended_channel,
                "outreach_hook": bd.outreach_hook,
                "trigger": r["trigger_summary"],
                "website": r["website_raw"],
                "contacts": {
                    "phone": r["normalized_phone"],
                    "telegram": r["telegram"],
                    "whatsapp": r["whatsapp"],
                    "vk": r["vk_url"],
                    "instagram": r["instagram_url"],
                },
                "metrics": {
                    "rating": r["rating"],
                    "reviews": r["reviews_count"],
                },
                "source": {"name": r["source"], "id": r["source_id"]},
            }
        )

    batch_doc = {
        "generated_at": utc_now_iso(now),
        "filters": {
            "city": city or "ALL",
            "niche": niche or "ALL",
            "segment": segment or "ALL",
            "min_score": int(min_score),
            "exclude_tech": bool(exclude_tech),
            "limit": int(limit),
        },
        "total_exported": len(items),
        "tier_counts": tiers,
        "items": items,
    }

    dest = Path(out_path)
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(batch_doc, ensure_ascii=False, indent=2), encoding="utf-8")
    return {
        "exported": len(items),
        "tiers": tiers,
        "out_path": str(dest),
        "top_lead": items[0]["name"] if items else None,
        "top_score": items[0]["score"] if items else 0,
    }


def mark_lead_sent(
    conn: sqlite3.Connection,
    lead_id: int,
    channel: str,
    config: dict[str, Any],
    message_text: str | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Фиксирует отправку касания в outreach_log, переводит лид в SENT и продлевает кэш."""
    row = conn.execute("SELECT id, name, website_status FROM leads WHERE id = ?", (lead_id,)).fetchone()
    if not row:
        raise ValueError(f"Lead {lead_id} not found")

    allowed_channels = {"telegram", "whatsapp", "vk", "instagram", "social", "phone", "email"}
    ch = channel.strip().lower()
    if ch not in allowed_channels:
        raise ValueError(f"Unsupported outreach channel: {channel}")

    current = now or utc_now()
    now_iso = utc_now_iso(current)
    ttl = int(config.get("thresholds", {}).get("cache_ttl_days", 60))
    expires_iso = utc_now_iso(current + timedelta(days=ttl))

    conn.execute(
        """
        INSERT INTO outreach_log (lead_id, channel, message_text, status, sent_at)
        VALUES (?, ?, ?, 'SENT', ?)
        """,
        (lead_id, ch, message_text, now_iso),
    )
    conn.execute(
        "UPDATE leads SET pipeline_status = 'SENT', checked_at = ?, updated_at = ? WHERE id = ?",
        (now_iso, now_iso, lead_id),
    )
    conn.execute(
        "UPDATE cache SET entity_status = 'SENT', checked_at = ?, expires_at = ? WHERE lead_id = ?",
        (now_iso, expires_iso, lead_id),
    )
    conn.commit()
    return {
        "lead_id": lead_id,
        "name": row["name"],
        "channel": ch,
        "pipeline_status": "SENT",
        "cache_expires_at": expires_iso,
    }
```


## `leadgen/pipeline/site_auditor.py`

```python
"""Асинхронный аудитор сайтов (Этап 3): 1-й фильтр (async HTTP) + 2-й фильтр (Playwright 390x844).

Принципы:
- Разделяет технические ошибки доступа (TECH_HTTP_403, TECH_CAPTCHA, TECH_TIMEOUT, TECH_ACCESS_ERROR)
  от подтверждённого отсутствия сайта (NO_WEBSITE_CONFIRMED) и битого сайта (BROKEN_WEBSITE).
- Защита от SSRF: проверяет схему http/https и блокирует loopback/private/link-local адреса.
- Многофакторный скоринг outdated_score (порог >= 5 из config.yaml).
"""

from __future__ import annotations

import asyncio
import importlib.util
import ipaddress
import json
import re
import socket
import sqlite3
import ssl
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

from leadgen.db import enrich_lead_missing_fields, utc_now, utc_now_iso
from leadgen.normalize import extract_social_contacts_from_html, normalize_domain
from leadgen.pipeline.freshness import assess_freshness, determine_segment_after_audit

VIEWPORT_RE = re.compile(r"<meta[^>]+name\s*=\s*['\"]?viewport['\"]?", re.IGNORECASE)
COPYRIGHT_RE = re.compile(r"(?:©|&copy;|copyright)\s*(?:20\d{2}\s*[-–—]\s*)?(20\d{2})", re.IGNORECASE)
YEAR_FOOTER_RE = re.compile(r"<footer[\s\S]{0,4000}?(20[0-2]\d)", re.IGNORECASE)

CAPTCHA_WALL_MARKERS = (
    "yandex.ru/showcaptcha",
    "cf-browser-verification",
    "just a moment",
    "ddos-guard",
    "подтвердите, что вы не робот",
    "вы не робот",
)
CAPTCHA_FORM_MARKERS = (
    "smartcaptcha",
    "recaptcha",
    "g-recaptcha",
    "hcaptcha",
)


def is_captcha_wall(html: str) -> bool:
    """Отличает реальную антибот-заглушку от обычного сайта с reCAPTCHA в форме заказа."""
    if not html:
        return False
    low = html[:60000].lower()
    if any(m in low for m in CAPTCHA_WALL_MARKERS):
        return True
    if any(m in low for m in CAPTCHA_FORM_MARKERS):
        # На полноценных сайтах (>25 КБ с каталогом/контентом) капча стоит только в форме обратной связи
        if len(html) < 25000:
            return True
        if len(html) < 40000 and not any(tok in low for tok in ("<main", "каталог", "товар", "цена", "услуг")):
            return True
    return False


def _is_beget_cookie_wall(html: str) -> bool:
    return bool(html) and len(html) < 2048 and "beget=begetok" in html

PARKED_MARKERS = (
    "срок регистрации домена истёк",
    "срок регистрации домена истек",
    "домен не продлён",
    "домен не продлен",
    "domain has expired",
    "domain is expired",
    "buy this domain",
    "парковочная страница",
    "reg.ru/domain/expired",
)

CMS_SIGNATURES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("uCoz", ("ucoz", "u-site")),
    ("Nethouse", ("nethouse",)),
    ("Wix", ("wixsite.com", "wix-warmup-data", "x-wix-")),
    ("Tilda", ("tilda.ws", "tildacdn", "t-records")),
    ("Blizko", ("blizko.ru",)),
    ("Pulscen", ("pulscen.ru",)),
    ("Tiu", ("tiu.ru",)),
    ("Setup.ru", ("setup.ru",)),
    ("Jimdo", ("jimdo",)),
    ("Joomla (legacy)", ("joomla! 1.", "joomla! 2.", "joomla! 3.")),
    ("1C-Битрикс", ("bitrix/js", "bitrix/templates", "bx-core")),
    ("WordPress", ("wp-content", "wp-includes")),
)


@dataclass
class AuditResult:
    domain: str
    website_status: str
    outdated_score: int
    http_status: int | None = None
    has_https: bool | None = None
    ssl_valid: bool | None = None
    has_viewport: bool | None = None
    has_horizontal_scroll: bool | None = None
    ttfb_ms: int | None = None
    copyright_year: int | None = None
    cms_or_builder: str | None = None
    has_catalog_hints: bool = False
    has_cta_hints: bool = False
    tech_error: str | None = None
    reasons: list[str] = field(default_factory=list)


def is_safe_public_url(raw_url: str) -> tuple[bool, str | None, str]:
    """Проверяет URL на допустимую схему http/https и отсутствие приватных/loopback IP (анти-SSRF)."""
    candidate = raw_url.strip()
    if not candidate:
        return False, None, "empty_url"
    if re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*:", candidate) and not re.match(
        r"^https?://", candidate, re.IGNORECASE
    ):
        scheme = candidate.split(":", 1)[0].lower()
        return False, None, f"unsupported_scheme:{scheme}"
    if "://" not in candidate:
        candidate = "https://" + candidate
    parsed = urlparse(candidate)
    if parsed.scheme not in ("http", "https"):
        return False, None, f"unsupported_scheme:{parsed.scheme}"
    try:
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
    except ValueError:
        return False, None, "invalid_port"
    host = (parsed.hostname or "").strip().lower()
    if not host or host in ("localhost", "localhost.localdomain") or host.endswith(".local"):
        return False, None, "blocked_local_host"

    try:
        ip_obj = ipaddress.ip_address(host)
        if _is_restricted_ip(ip_obj):
            return False, None, "blocked_private_ip"
        return True, candidate, "ok"
    except ValueError:
        pass

    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
        for info in infos:
            addr = info[4][0]
            ip_obj = ipaddress.ip_address(addr)
            if _is_restricted_ip(ip_obj):
                return False, None, f"blocked_resolved_private_ip:{addr}"
    except socket.gaierror:
        return True, candidate, "dns_unresolved"
    except OSError:
        return False, None, "dns_error"

    return True, candidate, "ok"


def _is_restricted_ip(ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    return (
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
    )


def detect_cms_or_builder(url: str, html: str) -> str | None:
    haystack = f"{url}\n{html[:40000]}".lower()
    for label, markers in CMS_SIGNATURES:
        if any(m in haystack for m in markers):
            return label
    return None


def extract_copyright_year(html: str) -> int | None:
    tail = html[-30000:] if len(html) > 30000 else html
    matches = [int(y) for y in COPYRIGHT_RE.findall(tail)]
    if not matches:
        matches = [int(y) for y in YEAR_FOOTER_RE.findall(tail)]
    valid = [y for y in matches if 2005 <= y <= 2030]
    return max(valid) if valid else None


def evaluate_audit_signals(
    *,
    url: str,
    html: str,
    http_status: int | None,
    has_https: bool,
    ssl_valid: bool,
    ttfb_ms: int | None,
    config: dict[str, Any],
    is_active_business: bool = True,
    has_horizontal_scroll: bool | None = None,
    tech_error: str | None = None,
) -> AuditResult:
    """Чистый детерминированный расчёт outdated_score и website_status по сигналам HTML/HTTP."""
    domain = normalize_domain(url) or url
    th = config.get("thresholds", {})
    outdated_threshold = int(th.get("outdated_score_threshold", 5))
    ttfb_slow_ms = int(th.get("ttfb_slow_ms", 2500))
    html_low = html[:60000].lower()

    # 1. Технические ограничения доступа (НИКОГДА не превращаются в NO_WEBSITE_CONFIRMED)
    if tech_error:
        err_low = tech_error.lower()
        if "timeout" in err_low or "timed out" in err_low:
            return AuditResult(
                domain=domain,
                website_status="TECH_TIMEOUT",
                outdated_score=0,
                http_status=http_status,
                has_https=has_https,
                ssl_valid=ssl_valid,
                ttfb_ms=ttfb_ms,
                tech_error=tech_error,
                reasons=["таймаут ответа сервера"],
            )
        if "ssl" in err_low or "certificate" in err_low:
            return AuditResult(
                domain=domain,
                website_status="BROKEN_WEBSITE",
                outdated_score=3,
                http_status=http_status,
                has_https=False,
                ssl_valid=False,
                ttfb_ms=ttfb_ms,
                tech_error=tech_error,
                reasons=["просроченный или невалидный SSL (+3)"],
            )
        return AuditResult(
            domain=domain,
            website_status="TECH_ACCESS_ERROR",
            outdated_score=0,
            http_status=http_status,
            has_https=has_https,
            ssl_valid=ssl_valid,
            ttfb_ms=ttfb_ms,
            tech_error=tech_error,
            reasons=[f"ошибка доступа: {tech_error}"],
        )

    if http_status == 403:
        return AuditResult(
            domain=domain,
            website_status="TECH_HTTP_403",
            outdated_score=0,
            http_status=403,
            has_https=has_https,
            ssl_valid=ssl_valid,
            ttfb_ms=ttfb_ms,
            tech_error="HTTP 403 Forbidden",
            reasons=["сервер вернул HTTP 403 (ограничение доступа)"],
        )

    if http_status == 429:
        return AuditResult(
            domain=domain,
            website_status="TECH_ACCESS_ERROR",
            outdated_score=0,
            http_status=429,
            has_https=has_https,
            ssl_valid=ssl_valid,
            ttfb_ms=ttfb_ms,
            tech_error="HTTP 429 Too Many Requests",
            reasons=["ограничение частоты запросов (HTTP 429)"],
        )

    if is_captcha_wall(html):
        return AuditResult(
            domain=domain,
            website_status="TECH_CAPTCHA",
            outdated_score=0,
            http_status=http_status,
            has_https=has_https,
            ssl_valid=ssl_valid,
            ttfb_ms=ttfb_ms,
            tech_error="CAPTCHA / anti-bot wall",
            reasons=["страница закрыта капчей / защитой от ботов"],
        )

    score = 0
    reasons: list[str] = []
    is_broken = False

    # 2. Битые коды 404 / 5xx или припаркованный/истёкший домен (+3)
    if http_status is not None and (http_status == 404 or http_status >= 500):
        score += 3
        is_broken = True
        reasons.append(f"ошибка HTTP {http_status} (+3)")
    elif any(marker in html_low for marker in PARKED_MARKERS):
        score += 3
        is_broken = True
        reasons.append("домен истёк или припаркован (+3)")
    elif not has_https or not ssl_valid:
        score += 3
        reasons.append("нет HTTPS или проблема с SSL (+3)")

    # 3. Старые конструкторы и бесплатные поддомены (+4)
    builder_domains = config.get("outdated_builders", {}).get("domains", [])
    builder_sigs = config.get("outdated_builders", {}).get("html_signatures", [])
    matched_builder = None
    for bdom in builder_domains:
        b = bdom.lower().strip()
        if b and (domain == b or domain.endswith("." + b)):
            matched_builder = b
            break
    if not matched_builder:
        for sig in builder_sigs:
            s = sig.lower().strip()
            if s and s in html_low:
                matched_builder = s
                break
    if matched_builder:
        score += 4
        reasons.append(f"старый конструктор/поддомен {matched_builder} (+4)")

    # 4. Неадаптивность под телефон (+3)
    has_viewport = bool(VIEWPORT_RE.search(html[:25000])) if html else None
    if has_viewport is False:
        score += 3
        reasons.append("нет <meta name='viewport'> (+3)")
    elif has_horizontal_scroll is True:
        score += 3
        reasons.append("горизонтальный скролл на 390×844 (+3)")

    # 5. Старый копирайт при живом бизнесе (+2)
    copyright_year = extract_copyright_year(html) if html else None
    if copyright_year is not None and copyright_year <= 2023 and is_active_business:
        score += 2
        reasons.append(f"копирайт {copyright_year} при живых отзывах (+2)")

    # 6. Медленная загрузка TTFB > 2.5с (+2)
    if ttfb_ms is not None and ttfb_ms > ttfb_slow_ms:
        score += 2
        reasons.append(f"медленный TTFB {ttfb_ms} мс (+2)")

    cms_or_builder = detect_cms_or_builder(url, html) or matched_builder
    has_catalog_hints = any(tok in html_low for tok in ("каталог", "фильтр", "характеристик", "цена", "товар"))
    has_cta_hints = any(tok in html_low for tok in ("заявк", "рассчит", "заказ", "wa.me", "t.me", "tel:"))

    if is_broken:
        ws = "BROKEN_WEBSITE"
    elif score >= outdated_threshold:
        ws = "OUTDATED_WEBSITE"
    else:
        ws = "GOOD_WEBSITE"

    return AuditResult(
        domain=domain,
        website_status=ws,
        outdated_score=score,
        http_status=http_status,
        has_https=has_https,
        ssl_valid=ssl_valid,
        has_viewport=has_viewport,
        has_horizontal_scroll=has_horizontal_scroll,
        ttfb_ms=ttfb_ms,
        copyright_year=copyright_year,
        cms_or_builder=cms_or_builder,
        has_catalog_hints=has_catalog_hints,
        has_cta_hints=has_cta_hints,
        reasons=reasons,
    )


def _fetch_sync_stdlib(
    url: str, timeout_sec: float, cookie_header: str | None = None
) -> dict[str, Any]:
    """Безопасный HTTP-запрос через стандартную библиотеку Python (фолбэк, если httpx не установлен)."""
    safe, normalized_url, safety_reason = is_safe_public_url(url)
    if not safe or not normalized_url:
        return {"tech_error": f"blocked_url:{safety_reason}", "has_https": False, "ssl_valid": False}

    parsed = urlparse(normalized_url)
    has_https = parsed.scheme == "https"
    ssl_valid = has_https
    headers = {
        "User-Agent": "Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 LeadGenAudit/0.3",
        "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "ru-RU,ru;q=0.9",
    }
    if cookie_header:
        headers["Cookie"] = cookie_header
    req = Request(normalized_url, headers=headers)
    t0 = time.perf_counter()
    try:
        with urlopen(req, timeout=timeout_sec) as resp:
            ttfb_ms = int((time.perf_counter() - t0) * 1000)
            final_url = resp.geturl()
            final_safe, _, _ = is_safe_public_url(final_url)
            if not final_safe:
                return {"tech_error": "blocked_redirect_private_ip", "has_https": False, "ssl_valid": False}
            final_parsed = urlparse(final_url)
            raw_bytes = resp.read(160_000)
            html = raw_bytes.decode("utf-8", errors="replace")
            if not cookie_header and _is_beget_cookie_wall(html):
                return _fetch_sync_stdlib(final_url, timeout_sec, cookie_header="beget=begetok")
            return {
                "final_url": final_url,
                "http_status": int(resp.status),
                "has_https": final_parsed.scheme == "https",
                "ssl_valid": final_parsed.scheme == "https",
                "ttfb_ms": ttfb_ms,
                "html": html,
                "tech_error": None,
            }
    except HTTPError as err:
        ttfb_ms = int((time.perf_counter() - t0) * 1000)
        body = ""
        try:
            body = err.read(40_000).decode("utf-8", errors="replace")
        except Exception:
            pass
        return {
            "final_url": normalized_url,
            "http_status": int(err.code),
            "has_https": has_https,
            "ssl_valid": ssl_valid,
            "ttfb_ms": ttfb_ms,
            "html": body,
            "tech_error": None,
        }
    except ssl.SSLError as err:
        return {"final_url": normalized_url, "http_status": None, "has_https": False, "ssl_valid": False, "ttfb_ms": None, "html": "", "tech_error": f"ssl_error:{err}"}
    except URLError as err:
        reason_str = str(err.reason)
        if "CERTIFICATE_VERIFY_FAILED" in reason_str or "SSL" in reason_str.upper():
            return {"final_url": normalized_url, "http_status": None, "has_https": False, "ssl_valid": False, "ttfb_ms": None, "html": "", "tech_error": f"ssl_error:{reason_str}"}
        return {"final_url": normalized_url, "http_status": None, "has_https": has_https, "ssl_valid": False, "ttfb_ms": None, "html": "", "tech_error": f"url_error:{reason_str}"}
    except TimeoutError:
        return {"final_url": normalized_url, "http_status": None, "has_https": has_https, "ssl_valid": False, "ttfb_ms": None, "html": "", "tech_error": "timeout"}
    except Exception as exc:
        return {"final_url": normalized_url, "http_status": None, "has_https": has_https, "ssl_valid": False, "ttfb_ms": None, "html": "", "tech_error": str(exc)}


def fetch_public_url_sync(url: str, timeout_sec: float = 8.0) -> dict[str, Any]:
    """Синхронный SSRF-безопасный fetch с пошаговой проверкой редиректов и Beget-куки."""
    if importlib.util.find_spec("httpx"):
        import httpx  # type: ignore
        from urllib.parse import urljoin

        safe, current_url, safety_reason = is_safe_public_url(url)
        if not safe or not current_url:
            return {"tech_error": f"blocked_url:{safety_reason}", "has_https": False, "ssl_valid": False}

        headers = {
            "User-Agent": "Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 LeadGenAudit/0.3",
            "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "ru-RU,ru;q=0.9",
        }
        t0 = time.perf_counter()
        try:
            with httpx.Client(timeout=timeout_sec, follow_redirects=False, headers=headers) as client:
                for _hop in range(5):
                    with client.stream("GET", current_url) as resp:
                        if resp.status_code in (301, 302, 303, 307, 308):
                            loc = resp.headers.get("location")
                            if not loc:
                                break
                            next_url = urljoin(current_url, loc)
                            next_safe, norm_next, next_reason = is_safe_public_url(next_url)
                            if not next_safe or not norm_next:
                                return {"tech_error": f"blocked_redirect:{next_reason}", "has_https": False, "ssl_valid": False}
                            current_url = norm_next
                            continue
                        ttfb_ms = int((time.perf_counter() - t0) * 1000)
                        buf = bytearray()
                        for chunk in resp.iter_bytes():
                            buf.extend(chunk)
                            if len(buf) >= 160_000:
                                break
                        html = bytes(buf[:160_000]).decode(resp.encoding or "utf-8", errors="replace")
                        status_code = resp.status_code
                    if _is_beget_cookie_wall(html):
                        resp2 = client.get(current_url, cookies={"beget": "begetok"})
                        html = resp2.text[:160_000]
                        status_code = resp2.status_code
                    is_https = current_url.startswith("https://")
                    return {
                        "final_url": current_url,
                        "http_status": status_code,
                        "has_https": is_https,
                        "ssl_valid": is_https,
                        "ttfb_ms": ttfb_ms,
                        "html": html,
                        "tech_error": None,
                    }
                return {"final_url": current_url, "http_status": None, "has_https": current_url.startswith("https://"), "ssl_valid": False, "ttfb_ms": None, "html": "", "tech_error": "too_many_redirects"}
        except Exception as exc:
            return {"final_url": current_url, "http_status": None, "has_https": current_url.startswith("https://"), "ssl_valid": False, "ttfb_ms": None, "html": "", "tech_error": str(exc)}
    return _fetch_sync_stdlib(url, timeout_sec)


async def _fetch_one_async(
    url: str,
    timeout_sec: float,
    sem: asyncio.Semaphore,
    executor: ThreadPoolExecutor,
) -> dict[str, Any]:
    async with sem:
        if importlib.util.find_spec("httpx"):
            import httpx  # type: ignore
            from urllib.parse import urljoin

            safe, current_url, safety_reason = is_safe_public_url(url)
            if not safe or not current_url:
                return {"tech_error": f"blocked_url:{safety_reason}", "has_https": False, "ssl_valid": False}
            t0 = time.perf_counter()
            try:
                async with httpx.AsyncClient(
                    timeout=timeout_sec,
                    follow_redirects=False,
                    headers={
                        "User-Agent": "Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 LeadGenAudit/0.3",
                        "Accept-Language": "ru-RU,ru;q=0.9",
                    },
                ) as client:
                    for _hop in range(5):
                        resp = await client.get(current_url)
                        if resp.status_code in (301, 302, 303, 307, 308):
                            loc = resp.headers.get("location")
                            if not loc:
                                break
                            next_url = urljoin(current_url, loc)
                            next_safe, norm_next, next_reason = is_safe_public_url(next_url)
                            if not next_safe or not norm_next:
                                return {"tech_error": f"blocked_redirect:{next_reason}", "has_https": False, "ssl_valid": False}
                            current_url = norm_next
                            continue
                        ttfb_ms = int((time.perf_counter() - t0) * 1000)
                        html = resp.text[:160_000]
                        if _is_beget_cookie_wall(html):
                            resp = await client.get(current_url, cookies={"beget": "begetok"})
                            html = resp.text[:160_000]
                        is_https = current_url.startswith("https://")
                        return {
                            "final_url": current_url,
                            "http_status": resp.status_code,
                            "has_https": is_https,
                            "ssl_valid": is_https,
                            "ttfb_ms": ttfb_ms,
                            "html": html,
                            "tech_error": None,
                        }
                    return {"final_url": current_url, "http_status": None, "has_https": current_url.startswith("https://"), "ssl_valid": False, "ttfb_ms": None, "html": "", "tech_error": "too_many_redirects"}
            except Exception as exc:
                return {"final_url": current_url, "http_status": None, "has_https": False, "ssl_valid": False, "ttfb_ms": None, "html": "", "tech_error": str(exc)}

        loop = asyncio.get_running_loop()
        return await loop.run_in_executor(executor, _fetch_sync_stdlib, url, timeout_sec)


def run_playwright_mobile_check(url: str) -> bool | None:
    """2-й фильтр (выборочно): проверяет горизонтальный скролл на экране 390×844 через Playwright."""
    if not importlib.util.find_spec("playwright"):
        return None
    safe, normalized_url, _ = is_safe_public_url(url)
    if not safe or not normalized_url:
        return None
    from playwright.sync_api import sync_playwright  # type: ignore

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        try:
            context = browser.new_context(viewport={"width": 390, "height": 844}, locale="ru-RU")
            page = context.new_page()
            page.goto(normalized_url, wait_until="domcontentloaded", timeout=12_000)
            has_overflow = bool(
                page.evaluate("() => document.documentElement.scrollWidth > window.innerWidth + 10")
            )
            return has_overflow
        except Exception:
            return None
        finally:
            browser.close()


def save_audit_to_db(
    conn: sqlite3.Connection,
    lead_row: sqlite3.Row | dict[str, Any],
    result: AuditResult,
    config: dict[str, Any],
    now: datetime | None = None,
) -> dict[str, Any]:
    """Сохраняет аудит в site_audits и обновляет статус/сегмент/кэш-TTL лида в SQLite."""
    current = now or utc_now()
    now_iso = utc_now_iso(current)
    th = config.get("thresholds", {})
    cache_ttl = int(th.get("cache_ttl_days", 60))
    good_ttl = int(th.get("good_site_cache_ttl_days", 90))
    threshold = int(th.get("outdated_score_threshold", 5))

    lead_id = int(lead_row["id"])
    freshness = assess_freshness(
        first_review_date=lead_row["first_review_date"],
        last_review_date=lead_row["last_review_date"],
        reviews_count=int(lead_row["reviews_count"] or 0),
        config=config,
        now=current,
    )
    next_pipeline_status, next_segment, trigger = determine_segment_after_audit(
        website_status=result.website_status,
        freshness=freshness,
        outdated_score=result.outdated_score,
        threshold=threshold,
        domain=result.domain,
        reasons=result.reasons,
    )

    conn.execute(
        """
        INSERT INTO site_audits (
            lead_id, domain, http_status, has_https, ssl_valid, has_viewport,
            has_horizontal_scroll, ttfb_ms, copyright_year, cms_or_builder,
            outdated_score, website_status, tech_error, details_json, audited_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            lead_id,
            result.domain,
            result.http_status,
            None if result.has_https is None else int(result.has_https),
            None if result.ssl_valid is None else int(result.ssl_valid),
            None if result.has_viewport is None else int(result.has_viewport),
            None if result.has_horizontal_scroll is None else int(result.has_horizontal_scroll),
            result.ttfb_ms,
            result.copyright_year,
            result.cms_or_builder,
            result.outdated_score,
            result.website_status,
            result.tech_error,
            json.dumps(
                {
                    "reasons": result.reasons,
                    "has_catalog_hints": result.has_catalog_hints,
                    "has_cta_hints": result.has_cta_hints,
                },
                ensure_ascii=False,
            ),
            now_iso,
        ),
    )

    skip_reason = "good_website_confirmed" if next_pipeline_status == "SKIP_GOOD_SITE" else None
    conn.execute(
        """
        UPDATE leads
        SET website_status = ?, pipeline_status = ?, skip_reason = ?, segment = ?,
            trigger_summary = ?, checked_at = ?, updated_at = ?
        WHERE id = ?
        """,
        (
            result.website_status,
            next_pipeline_status,
            skip_reason,
            next_segment,
            trigger,
            now_iso,
            now_iso,
            lead_id,
        ),
    )

    ttl = good_ttl if next_pipeline_status == "SKIP_GOOD_SITE" else cache_ttl
    expires_iso = utc_now_iso(current + timedelta(days=ttl))
    conn.execute(
        """
        UPDATE cache
        SET entity_status = ?, website_status = ?, checked_at = ?, expires_at = ?
        WHERE lead_id = ?
        """,
        (next_pipeline_status, result.website_status, now_iso, expires_iso, lead_id),
    )
    pseudo = config.get("pseudo_sites", {})
    pseudo_domains = {
        d.lower().strip()
        for grp in ("social", "link_aggregator", "marketplace_or_booking")
        for d in pseudo.get(grp, [])
    }
    dom_norm = normalize_domain(result.domain)
    if dom_norm and dom_norm not in pseudo_domains:
        conn.execute(
            """
            INSERT INTO cache (cache_key, key_type, entity_status, website_status, lead_id, checked_at, expires_at)
            VALUES (?, 'domain', ?, ?, ?, ?, ?)
            ON CONFLICT(cache_key) DO UPDATE SET
                entity_status = excluded.entity_status,
                website_status = excluded.website_status,
                lead_id = excluded.lead_id,
                checked_at = excluded.checked_at,
                expires_at = excluded.expires_at
            """,
            (f"domain:{dom_norm}", next_pipeline_status, result.website_status, lead_id, now_iso, expires_iso),
        )
    conn.commit()
    return {
        "lead_id": lead_id,
        "website_status": result.website_status,
        "pipeline_status": next_pipeline_status,
        "segment": next_segment,
        "outdated_score": result.outdated_score,
        "trigger": trigger,
    }


async def run_async_audit_batch(
    conn: sqlite3.Connection,
    config: dict[str, Any],
    city: str | None = None,
    niche: str | None = None,
    limit: int = 40,
    mobile_check: bool = False,
) -> dict[str, Any]:
    """Запускает Stage 3 async HTTP аудит по кандидатам с собственным доменом или подозрительным URL."""
    th = config.get("thresholds", {})
    concurrency = int(th.get("httpx_concurrency", 25))
    timeout_sec = float(th.get("httpx_timeout_sec", 6))

    clauses = [
        "pipeline_status IN ('NEW', 'PASSED')",
        "website_raw IS NOT NULL AND TRIM(website_raw) != ''",
        "website_status NOT IN ('SOCIAL_ONLY', 'LINK_AGGREGATOR_ONLY', 'MARKETPLACE_ONLY', 'GOOD_WEBSITE')",
    ]
    params: list[Any] = []
    if city:
        clauses.append("city = ?")
        params.append(city)
    if niche:
        clauses.append("niche = ?")
        params.append(niche)
    params.append(limit)

    rows = conn.execute(
        f"SELECT * FROM leads WHERE {' AND '.join(clauses)} ORDER BY id DESC LIMIT ?",
        params,
    ).fetchall()

    summary: dict[str, Any] = {
        "audited": 0,
        "outdated": 0,
        "broken": 0,
        "good_site_cached_90d": 0,
        "tech_errors": 0,
    }
    if not rows:
        return summary

    sem = asyncio.Semaphore(max(1, min(concurrency, 30)))
    with ThreadPoolExecutor(max_workers=max(1, min(concurrency, 25))) as executor:
        raw_results = await asyncio.gather(
            *[_fetch_one_async(str(r["website_raw"]), timeout_sec, sem, executor) for r in rows]
        )

    for row, fetched in zip(rows, raw_results):
        html_text = str(fetched.get("html") or "")
        final_url = str(fetched.get("final_url") or row["website_raw"])
        extracted = extract_social_contacts_from_html(html_text)
        if extracted:
            enrich_lead_missing_fields(
                conn,
                int(row["id"]),
                telegram=extracted.get("telegram"),
                whatsapp=extracted.get("whatsapp"),
                vk_url=extracted.get("vk_url"),
                instagram_url=extracted.get("instagram_url"),
            )

        freshness = assess_freshness(
            first_review_date=row["first_review_date"],
            last_review_date=row["last_review_date"],
            reviews_count=int(row["reviews_count"] or 0),
            config=config,
        )
        audit = evaluate_audit_signals(
            url=final_url,
            html=html_text,
            http_status=fetched.get("http_status"),
            has_https=bool(fetched.get("has_https")),
            ssl_valid=bool(fetched.get("ssl_valid")),
            ttfb_ms=fetched.get("ttfb_ms"),
            config=config,
            is_active_business=freshness.is_active_business or (row["reviews_count"] or 0) > 0,
            tech_error=fetched.get("tech_error"),
        )

        # Выборочный 2-й фильтр (Playwright 390x844) только для пограничных сайтов
        if mobile_check and audit.website_status == "GOOD_WEBSITE" and audit.outdated_score >= 2:
            loop = asyncio.get_running_loop()
            overflow = await loop.run_in_executor(None, run_playwright_mobile_check, final_url)
            if overflow is True:
                audit = evaluate_audit_signals(
                    url=final_url,
                    html=html_text,
                    http_status=fetched.get("http_status"),
                    has_https=bool(fetched.get("has_https")),
                    ssl_valid=bool(fetched.get("ssl_valid")),
                    ttfb_ms=fetched.get("ttfb_ms"),
                    config=config,
                    is_active_business=freshness.is_active_business or (row["reviews_count"] or 0) > 0,
                    has_horizontal_scroll=True,
                )

        save_audit_to_db(conn, row, audit, config)
        summary["audited"] += 1
        if audit.website_status == "OUTDATED_WEBSITE":
            summary["outdated"] += 1
        elif audit.website_status == "BROKEN_WEBSITE":
            summary["broken"] += 1
        elif audit.website_status == "GOOD_WEBSITE":
            summary["good_site_cached_90d"] += 1
        elif audit.website_status.startswith("TECH_"):
            summary["tech_errors"] += 1

    return summary
```


## `leadgen/requirements.txt`

```text
# Опциональные зависимости для локального .venv (Этапы 1–4)
# Базовый Этап 1 и OSM/VK/SearXNG/импорт 2ГИС работают на стандартной библиотеке Python 3.11+
pyyaml>=6.0.1
httpx>=0.27.0
selectolax>=0.3.21
playwright>=1.48.0
parser-2gis>=1.3.0
```


## `leadgen/tests/test_site_finder_and_fixes.py`

```python
"""Автотесты модуля поиска реальных сайтов (site_finder) и исправленных багов."""

from __future__ import annotations

import base64
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

from leadgen.collectors.site_finder import (
    SearchCandidate,
    discover_lead_website,
    extract_brand_tokens,
    extract_external_links_from_html,
    parse_bing_html,
    parse_ddg_lite_html,
    run_site_discovery_batch,
    transliterate_ru,
    verify_candidate_ownership,
)
from leadgen.collectors.twogis import normalize_twogis_record
from leadgen.config_loader import load_config
from leadgen.db import ingest_lead, init_db, run_prefilter
from leadgen.normalize import extract_social_contacts_from_html
from leadgen.pipeline.site_auditor import evaluate_audit_signals, is_captcha_wall


class SiteFinderAndFixesTests(unittest.TestCase):
    def setUp(self) -> None:
        self.cfg = load_config()
        self.tmp = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp.name) / "finder_test.db"
        self.conn = init_db(self.db_path)
        self.now = datetime(2026, 12, 3, 12, 0, tzinfo=timezone.utc)

    def tearDown(self) -> None:
        self.conn.close()
        self.tmpdir_cleanup = self.tmp.cleanup()

    def test_brand_extraction_translit_and_link_extraction(self) -> None:
        self.assertEqual(extract_brand_tokens("Салон Кухни Идеал"), ["идеал"])
        self.assertEqual(extract_brand_tokens("Мебельная мастерская Вектор"), ["вектор"])
        self.assertIn("ideal", transliterate_ru("идеал"))
        self.assertIn("vektor", transliterate_ru("вектор"))

        html = """
        <html><body>
          <a href="https://vk.com/share.php?url=1">Share</a>
          <a href="https://vk.com/ideal_ekb">VK</a>
          <a href="https://t.me/ideal_ekb">TG</a>
          <a href="https://wa.me/73432103344">WA</a>
          <a href="https://ideal-mf.ru/">Официальный сайт</a>
          <a href="https://2gis.ru/ekaterinburg/firm/1">2ГИС</a>
        </body></html>
        """
        links = extract_external_links_from_html(html, "https://taplink.cc/ideal")
        self.assertEqual(links, ["https://ideal-mf.ru/"])
        contacts = extract_social_contacts_from_html(html)
        self.assertEqual(contacts["telegram"], "https://t.me/ideal_ekb")
        self.assertEqual(contacts["whatsapp"], "https://wa.me/73432103344")
        self.assertEqual(contacts["vk_url"], "https://vk.com/ideal_ekb")

    def test_ddg_and_bing_parsers_decode_urls(self) -> None:
        ddg_html = """
        <table>
          <tr><td><a class="result-link" href="https://ideal-mf.ru/">Идеал — мебельная фабрика</a></td></tr>
          <tr><td class="result-snippet">Кухни на заказ в Екатеринбурге</td></tr>
        </table>
        """
        ddg = parse_ddg_lite_html(ddg_html)
        self.assertEqual(len(ddg), 1)
        self.assertEqual(ddg[0].domain, "ideal-mf.ru")

        encoded = "a1" + base64.urlsafe_b64encode(b"https://mebvektor.ru/").decode().rstrip("=")
        bing_html = f"""
        <ol><li class="b_algo">
          <h2><a href="https://www.bing.com/ck/a?!&&u={encoded}&ntb=1">Мебельный Вектор</a></h2>
          <div class="b_caption"><p>Кухни Екатеринбург</p></div>
        </li></ol>
        """
        bing = parse_bing_html(bing_html)
        self.assertEqual(len(bing), 1)
        self.assertEqual(bing[0].url, "https://mebvektor.ru/")
        self.assertEqual(bing[0].domain, "mebvektor.ru")

    def test_verify_candidate_ownership_accepts_match_and_rejects_namesake(self) -> None:
        lead = {
            "name": "Салон Кухни Идеал",
            "city": "Екатеринбург",
            "niche": "Кухни на заказ",
            "normalized_phone": "+73432103344",
            "telegram": "@ideal_ekb",
            "address": "ул. Восточная, 15",
        }
        good_html = (
            "<html><head><title>Идеал — мебельная фабрика</title></head>"
            "<body><h1>Кухни на заказ</h1><p>Екатеринбург</p></body></html>"
        )
        score_good, _ = verify_candidate_ownership(
            candidate=SearchCandidate(url="https://ideal-mf.ru/", domain="ideal-mf.ru"),
            final_url="https://ideal-mf.ru/",
            html=good_html,
            lead=lead,
        )
        self.assertGreaterEqual(score_good, 4)

        unrelated_html = (
            "<html><head><title>Доставка цветов</title></head>"
            "<body><h1>Букеты Москва</h1></body></html>"
        )
        score_bad, _ = verify_candidate_ownership(
            candidate=SearchCandidate(url="https://flora-msk.ru/", domain="flora-msk.ru"),
            final_url="https://flora-msk.ru/",
            html=unrelated_html,
            lead=lead,
        )
        self.assertLess(score_bad, 4)

        deep_product_html = (
            "<html><head><title>Опора для столов ВЕКТОР — Boyard</title></head>"
            "<body><h1>Мебельная фурнитура</h1><p>Екатеринбург</p></body></html>"
        )
        score_deep, _ = verify_candidate_ownership(
            candidate=SearchCandidate(
                url="https://www.boyard.biz/catalog/supports/n321gr_1_720.html",
                domain="boyard.biz",
            ),
            final_url="https://www.boyard.biz/catalog/supports/n321gr_1_720.html",
            html=deep_product_html,
            lead={
                "name": "Мебельная мастерская Вектор",
                "city": "Екатеринбург",
                "niche": "Кухни на заказ",
            },
        )
        self.assertLess(score_deep, 4)

    def test_discovery_batch_replaces_broken_tilda_with_real_good_site(self) -> None:
        ing = ingest_lead(
            self.conn,
            {
                "source": "twogis",
                "source_id": "2gis_ideal_test",
                "name": "Салон Кухни Идеал",
                "city": "Екатеринбург",
                "niche": "Кухни на заказ",
                "phone": "8 (343) 210-33-44",
                "website": "http://ideal-ekb.tilda.ws",
                "website_status": "BROKEN_WEBSITE",
                "telegram": "@ideal_ekb",
                "rating": 4.6,
                "reviews_count": 19,
                "last_review_date": "2026-11-20",
            },
            self.cfg,
            now=self.now,
        )
        run_prefilter(self.conn, self.cfg, now=self.now)
        lead_id = ing["lead_id"]

        real_html = (
            "<html><head><meta name='viewport' content='width=device-width, initial-scale=1'>"
            "<title>Идеал — мебельная фабрика</title></head>"
            "<body><main>Каталог кухонь в Екатеринбурге</main><footer>© 2026 Идеал</footer></body></html>"
        )

        def fake_fetch(url: str, timeout_sec: float = 8.0) -> dict:
            if "tilda.ws" in url:
                return {
                    "final_url": url,
                    "http_status": 404,
                    "has_https": False,
                    "ssl_valid": False,
                    "ttfb_ms": 80,
                    "html": "404 Not Found",
                    "tech_error": None,
                }
            return {
                "final_url": "https://ideal-mf.ru/",
                "http_status": 200,
                "has_https": True,
                "ssl_valid": True,
                "ttfb_ms": 140,
                "html": real_html,
                "tech_error": None,
            }

        with (
            patch("leadgen.collectors.site_finder.fetch_public_url_sync", side_effect=fake_fetch),
            patch(
                "leadgen.collectors.site_finder.search_web_candidates",
                return_value=(
                    [SearchCandidate(url="https://ideal-mf.ru/", domain="ideal-mf.ru", origin="ddg_lite")],
                    True,
                ),
            ),
        ):
            summary = run_site_discovery_batch(self.conn, self.cfg, lead_id=lead_id, now=self.now)

        self.assertEqual(summary["found_other_site"], 1)
        self.assertEqual(summary["skipped_good_site"], 1)

        updated = self.conn.execute("SELECT * FROM leads WHERE id = ?", (lead_id,)).fetchone()
        self.assertEqual(updated["domain"], "ideal-mf.ru")
        self.assertEqual(updated["website_status"], "GOOD_WEBSITE")
        self.assertEqual(updated["pipeline_status"], "SKIP_GOOD_SITE")

        cache_row = self.conn.execute(
            "SELECT entity_status FROM cache WHERE cache_key = 'domain:ideal-mf.ru'"
        ).fetchone()
        self.assertIsNotNone(cache_row)
        self.assertEqual(cache_row["entity_status"], "SKIP_GOOD_SITE")

    def test_large_page_with_form_recaptcha_is_not_tech_captcha(self) -> None:
        large_html = (
            "<html><head><meta name='viewport' content='width=device-width'></head>"
            "<body><main>Каталог кухонь <div class='g-recaptcha'></div></main>"
            + ("<div>Товар</div>" * 3000)
            + "<footer>© 2026</footer></body></html>"
        )
        self.assertFalse(is_captcha_wall(large_html))
        res = evaluate_audit_signals(
            url="https://ideal-mf.ru",
            html=large_html,
            http_status=200,
            has_https=True,
            ssl_valid=True,
            ttfb_ms=200,
            config=self.cfg,
        )
        self.assertEqual(res.website_status, "GOOD_WEBSITE")

    def test_twogis_multilink_cleanup_and_cache_enrichment_and_generic_branch_guard(self) -> None:
        rec = normalize_twogis_record(
            {
                "Наименование": "Кухни Урала",
                "Веб-сайт": "https://t.me/kuhni_ural, https://kuhni-ural.ru",
                "Телефон": "+7 343 555-22-11",
            },
            city="Екатеринбург",
            niche="Кухни на заказ",
        )
        self.assertIsNotNone(rec)
        self.assertEqual(rec["telegram"], "https://t.me/kuhni_ural")
        self.assertEqual(rec["website"], "https://kuhni-ural.ru")

        # Обогащение существующей записи при CACHED совпадении по телефону
        first = ingest_lead(
            self.conn,
            {
                "source": "osm_overture",
                "source_id": "osm:1",
                "name": "Студия кухни",
                "city": "Екатеринбург",
                "niche": "Кухни на заказ",
                "phone": "+7 (343) 777-88-99",
            },
            self.cfg,
            now=self.now,
        )
        second = ingest_lead(
            self.conn,
            {
                "source": "twogis",
                "source_id": "2gis:1",
                "name": "Студия кухни",
                "city": "Екатеринбург",
                "niche": "Кухни на заказ",
                "phone": "83437778899",
                "telegram": "@studio_ekb",
                "rating": 4.8,
                "reviews_count": 20,
            },
            self.cfg,
            now=self.now,
        )
        self.assertEqual(second["action"], "CACHED")
        row = self.conn.execute("SELECT * FROM leads WHERE id = ?", (first["lead_id"],)).fetchone()
        self.assertEqual(row["telegram"], "@studio_ekb")
        self.assertEqual(row["reviews_count"], 20)

        # Generic однословные названия ('кухни') не должны склеиваться в фальшивую сеть > 2
        for idx in range(3):
            ingest_lead(
                self.conn,
                {
                    "source": "osm_overture",
                    "source_id": f"osm:gen:{idx}",
                    "name": "Студия кухни",
                    "city": "Екатеринбург",
                    "niche": "Кухни на заказ",
                    "phone": f"+7 343 100-00-0{idx}",
                },
                self.cfg,
                now=self.now,
            )
        gen_rows = self.conn.execute(
            "SELECT branch_count FROM leads WHERE normalized_name = 'кухни'"
        ).fetchall()
        self.assertTrue(all(r["branch_count"] == 1 for r in gen_rows))


if __name__ == "__main__":
    unittest.main()
```


## `leadgen/tests/test_stage1.py`

```python
"""Автотесты Этапа 1: конфиг, миграции SQLite, нормализация, кэш 60/90д, дедуп и пилот Екатеринбург × Кухни на заказ."""

from __future__ import annotations

import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from leadgen.config_loader import get_all_cities, get_all_niches, load_config
from leadgen.db import get_compact_stats, ingest_lead, init_db, run_prefilter
from leadgen.normalize import (
    classify_website_url,
    normalize_domain,
    normalize_name,
    normalize_phone,
    normalize_social_handle,
)
from leadgen.pilot_data import get_yekaterinburg_kitchens_pilot
from leadgen.pipeline.dedup import ingest_batch, run_stage1_funnel


class Stage1Tests(unittest.TestCase):
    def setUp(self) -> None:
        self.cfg = load_config()
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmpdir.name) / "test_leads.db"
        self.conn = init_db(self.db_path)
        self.ref_now = datetime(2026, 12, 3, 12, 0, tzinfo=timezone.utc)

    def tearDown(self) -> None:
        self.conn.close()
        self.tmpdir.cleanup()

    def test_config_loads_waves_niches_and_signatures(self) -> None:
        wave1 = get_all_cities(self.cfg, "wave_1")
        self.assertEqual(wave1, ["Екатеринбург", "Челябинск", "Казань"])
        p1 = get_all_niches(self.cfg, "priority_1")
        self.assertIn("Кухни на заказ", p1)
        self.assertEqual(self.cfg["thresholds"]["cache_ttl_days"], 60)
        self.assertEqual(self.cfg["thresholds"]["good_site_cache_ttl_days"], 90)
        self.assertIn("taplink.cc", self.cfg["pseudo_sites"]["link_aggregator"])
        self.assertIn("tilda.ws", self.cfg["outdated_builders"]["domains"])

    def test_migrations_are_idempotent(self) -> None:
        conn2 = init_db(self.db_path)
        try:
            tables = {
                row["name"]
                for row in conn2.execute(
                    "SELECT name FROM sqlite_master WHERE type='table'"
                ).fetchall()
            }
            self.assertTrue({"leads", "site_audits", "cache", "outreach_log", "schema_migrations"}.issubset(tables))
        finally:
            conn2.close()

    def test_normalization_and_url_classification(self) -> None:
        self.assertEqual(normalize_phone("8 (343) 201-44-11"), "+73432014411")
        self.assertEqual(normalize_phone("+7-912-602-88-19"), "+79126028819")
        self.assertEqual(normalize_domain("https://www.Taplink.cc/studio?ref=1"), "taplink.cc")
        self.assertEqual(normalize_name('ООО "Студия Кухни Мария"'), "кухни мария")
        self.assertEqual(normalize_social_handle(telegram="https://t.me/Studio_EKB/"), "tg:studio_ekb")

        ws_vk, _ = classify_website_url("https://vk.com/ural_master", self.cfg)
        self.assertEqual(ws_vk, "SOCIAL_ONLY")

        ws_tap, _ = classify_website_url("https://taplink.cc/kuhni", self.cfg)
        self.assertEqual(ws_tap, "LINK_AGGREGATOR_ONLY")

        ws_avito, _ = classify_website_url("https://avito.ru/ekb/kuhni", self.cfg)
        self.assertEqual(ws_avito, "MARKETPLACE_ONLY")

        ws_tilda, _ = classify_website_url("http://kitchen-ekb.tilda.ws", self.cfg)
        self.assertEqual(ws_tilda, "OUTDATED_WEBSITE")

        ws_empty, _ = classify_website_url("", self.cfg)
        self.assertEqual(ws_empty, "UNKNOWN")

    def test_cache_ttl_skips_within_60_days_and_allows_after_expiry(self) -> None:
        lead = {
            "source": "twogis",
            "source_id": "2gis_100",
            "name": "Кухни Дом",
            "city": "Екатеринбург",
            "niche": "Кухни на заказ",
            "phone": "8 (343) 555-01-01",
            "website": "https://vk.com/kuhni_dom",
            "telegram": "@kuhni_dom",
            "rating": 4.8,
            "reviews_count": 25,
        }
        first = ingest_lead(self.conn, lead, self.cfg, now=self.ref_now)
        self.assertEqual(first["action"], "INSERTED")

        # Через 30 дней: мгновенный кэш-хит даже по другому source_id, но тому же телефону
        dup_30d = dict(lead, source="ymaps", source_id="ym_999", phone="+7-343-555-01-01")
        second = ingest_lead(self.conn, dup_30d, self.cfg, now=self.ref_now + timedelta(days=30))
        self.assertEqual(second["action"], "CACHED")
        self.assertEqual(second["matched_key"], "phone:+73435550101")

        # Через 61 день: кэш истёк, разрешена повторная проверка/обновление
        after_61d = ingest_lead(self.conn, lead, self.cfg, now=self.ref_now + timedelta(days=61))
        self.assertEqual(after_61d["action"], "UPDATED")

    def test_pilot_yekaterinburg_kitchens_funnel(self) -> None:
        items = get_yekaterinburg_kitchens_pilot(now=self.ref_now)
        result = run_stage1_funnel(
            self.conn,
            items,
            self.cfg,
            city="Екатеринбург",
            niche="Кухни на заказ",
            now=self.ref_now,
        )
        # 14 записей на входе: 13 уникальных + 1 дубликат по телефону -> мгновенно CACHED
        self.assertEqual(result["ingest"]["total"], 14)
        self.assertEqual(result["ingest"]["inserted"], 13)
        self.assertEqual(result["ingest"]["cached"], 1)

        # Повторный прогон того же батча -> 100% CACHED без новых вставок
        second_run = ingest_batch(self.conn, items, self.cfg, now=self.ref_now + timedelta(days=1))
        self.assertEqual(second_run["cached"], 14)
        self.assertEqual(second_run["inserted"], 0)

        # Проверяем воронку отсева: 7 прошли, 3 сети (SKIP_CHAIN), 1 GOOD_SITE, 1 NO_CONTACT, 1 DEAD
        pre = result["prefilter"]
        self.assertEqual(pre["passed"], 7)
        self.assertEqual(pre["skipped_by_reason"].get("SKIP_CHAIN"), 3)
        self.assertEqual(pre["skipped_by_reason"].get("SKIP_GOOD_SITE"), 1)
        self.assertEqual(pre["skipped_by_reason"].get("SKIP_NO_CONTACT"), 1)
        self.assertEqual(pre["skipped_by_reason"].get("SKIP_DEAD"), 1)

        # Проверяем, что для SKIP_GOOD_SITE выставлен TTL 90 дней
        good_cache = self.conn.execute(
            "SELECT expires_at FROM cache WHERE cache_key = 'domain:premium-atelier-ekb.ru'"
        ).fetchone()
        self.assertIsNotNone(good_cache)
        expected_90d = (self.ref_now + timedelta(days=90)).replace(microsecond=0).isoformat()
        self.assertEqual(good_cache["expires_at"], expected_90d)

        stats = get_compact_stats(self.conn, city="Екатеринбург", niche="Кухни на заказ")
        self.assertEqual(stats["total"], 13)
        self.assertEqual(stats["passed"], 7)
        self.assertEqual(stats["by_segment"].get("NEW_BUSINESS"), 1)


if __name__ == "__main__":
    unittest.main()
```


## `leadgen/tests/test_stage2_collectors.py`

```python
"""Автотесты Этапа 2: коллекторы 2ГИС, Яндекс Карт (XHR JSON), OSM Overpass, VK API и SearXNG."""

from __future__ import annotations

import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from leadgen.collectors.search_dorks import (
    SearchDorksCollector,
    build_dork_queries,
    build_new_business_queries,
    build_recheck_queries,
    parse_searxng_results,
)
from leadgen.collectors.twogis import TwoGisCollector, parse_twogis_csv, parse_twogis_json
from leadgen.collectors.vk_groups import (
    VkGroupsCollector,
    build_overpass_query,
    parse_overpass_elements,
    parse_vk_group_payload,
)
from leadgen.collectors.ymaps import parse_ymaps_search_payload
from leadgen.config_loader import load_config
from leadgen.db import init_db, log_collection_run
from leadgen.pipeline.dedup import ingest_batch, run_stage1_funnel


class Stage2CollectorTests(unittest.TestCase):
    def setUp(self) -> None:
        self.cfg = load_config()
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmpdir.name) / "stage2_test.db"
        self.conn = init_db(self.db_path)
        self.ref_now = datetime(2026, 12, 3, 12, 0, tzinfo=timezone.utc)

    def tearDown(self) -> None:
        self.conn.close()
        self.tmpdir.cleanup()

    def test_twogis_csv_and_json_parsing_with_franchise_dedup(self) -> None:
        csv_dump = (
            "Наименование;Адрес;Телефон;Веб-сайт;Telegram;Рейтинг;Количество отзывов;last_review_date\n"
            "Студия Кухни Урал-Лофт;ул. Ленина, 40;8 (343) 209-11-22;https://taplink.cc/ural_loft;@ural_loft_ekb;4,8;24;2026-11-25\n"
            "ООО Кухни Урал-Лофт;ул. Ленина, 40;+7-343-209-11-22;https://taplink.cc/ural_loft;@ural_loft_ekb;4.8;24;2026-11-25\n"
            "Салон Кухни Идеал;ул. Восточная, 15;8 (343) 210-33-44;http://ideal-ekb.tilda.ws;@ideal_ekb;4.6;19;2026-11-20\n"
        )
        items = parse_twogis_csv(csv_dump, city="Екатеринбург", niche="Кухни на заказ")
        self.assertEqual(len(items), 3)
        self.assertEqual(items[0]["source"], "twogis")
        self.assertEqual(items[0]["rating"], 4.8)

        res = run_stage1_funnel(
            self.conn,
            items,
            self.cfg,
            city="Екатеринбург",
            niche="Кухни на заказ",
            now=self.ref_now,
        )
        # 2-я строка имеет тот же телефон -> мгновенный кэш-хит!
        self.assertEqual(res["ingest"]["inserted"], 2)
        self.assertEqual(res["ingest"]["cached"], 1)
        self.assertEqual(res["prefilter"]["passed"], 2)

        json_items = parse_twogis_json(
            '[{"id":"999","name":"Мастерская Кедр","phone":"+79121112233","website":"https://vk.com/kedr_ekb","rating":4.9,"reviews_count":15}]',
            city="Екатеринбург",
            niche="Кухни на заказ",
        )
        self.assertEqual(len(json_items), 1)
        self.assertEqual(json_items[0]["vk_url"], "https://vk.com/kedr_ekb")

        self.assertIn("ekaterinburg", TwoGisCollector().build_search_url("Екатеринбург", "Кухни на заказ"))

    def test_ymaps_xhr_payload_parser_extracts_dates_socials_and_new_badge(self) -> None:
        xhr_payload = {
            "data": {
                "items": [
                    {
                        "id": "1098765",
                        "title": "Кухни Модерн ЕКБ",
                        "address": "ул. Хохрякова, 72",
                        "phones": [{"formatted": "+7 (922) 333-44-55"}],
                        "urls": ["https://t.me/modern_kuhni_ekb", "https://vk.com/modern_kuhni"],
                        "ratingData": {"ratingValue": 4.9, "reviewCount": 6},
                        "badges": ["Новое место"],
                        "reviews": [
                            {"updatedTime": "2026-11-28T10:00:00Z"},
                            {"updatedTime": "2026-10-20T09:15:00Z"},
                        ],
                    }
                ]
            }
        }
        items = parse_ymaps_search_payload(xhr_payload, city="Екатеринбург", niche="Кухни на заказ")
        self.assertEqual(len(items), 1)
        card = items[0]
        self.assertEqual(card["source"], "ymaps")
        self.assertEqual(card["telegram"], "https://t.me/modern_kuhni_ekb")
        self.assertEqual(card["vk_url"], "https://vk.com/modern_kuhni")
        self.assertEqual(card["first_review_date"], "2026-10-20")
        self.assertEqual(card["last_review_date"], "2026-11-28")
        self.assertTrue(card["is_new_badge"])

        # В воронке Этапа 1 определяется как NEW_BUSINESS и проходит отбор
        res = run_stage1_funnel(
            self.conn, items, self.cfg, city="Екатеринбург", niche="Кухни на заказ", now=self.ref_now
        )
        self.assertEqual(res["prefilter"]["passed"], 1)
        seg = self.conn.execute("SELECT segment FROM leads WHERE source_id = '1098765'").fetchone()["segment"]
        self.assertEqual(seg, "NEW_BUSINESS")

    def test_osm_overpass_query_and_parser(self) -> None:
        query = build_overpass_query("Екатеринбург", "Кухни на заказ", limit=50)
        self.assertIn('shop"="kitchen', query)
        self.assertIn("56.71,60.41,56.95,60.81", query)

        elements = [
            {
                "type": "node",
                "id": 123456,
                "tags": {
                    "name": "Кухни Урала",
                    "shop": "kitchen",
                    "addr:street": "ул. Малышева",
                    "addr:housenumber": "12",
                    "contact:phone": "+7 343 200-10-20; +7 343 200-10-21",
                    "contact:vk": "https://vk.com/kuhni_urala_osm",
                    "website": "http://kuhni-urala.blizko.ru",
                },
            },
            {
                "type": "way",
                "id": 999999,
                "tags": {
                    "name": "Столовая №5",
                    "shop": "furniture",
                },
            },
        ]
        parsed = parse_overpass_elements(elements, city="Екатеринбург", niche="Кухни на заказ")
        self.assertEqual(len(parsed), 1)
        self.assertEqual(parsed[0]["source_id"], "osm:node/123456")
        self.assertEqual(parsed[0]["phone"], "+7 343 200-10-20")
        self.assertEqual(parsed[0]["vk_url"], "https://vk.com/kuhni_urala_osm")

    def test_vk_group_parser_and_missing_token_handling(self) -> None:
        outcome = VkGroupsCollector(token="").collect("Екатеринбург", "Кухни на заказ")
        self.assertEqual(outcome.status, "SKIPPED_NO_TOKEN")

        first_ts = int((self.ref_now - timedelta(days=25)).timestamp())
        last_ts = int((self.ref_now - timedelta(days=3)).timestamp())
        group = {
            "id": 778899,
            "name": "Новая студия кухонь Сканди",
            "screen_name": "scandi_kuhni_ekb",
            "site": "",
            "description": "Мы открылись в Екатеринбурге! Принимаем заказы в t.me/scandi_ekb",
            "members_count": 120,
            "contacts": [{"phone": "+7 (912) 444-55-66"}],
        }
        rec = parse_vk_group_payload(
            group, city="Екатеринбург", niche="Кухни на заказ", first_post_ts=first_ts, last_post_ts=last_ts
        )
        self.assertIsNotNone(rec)
        assert rec is not None
        self.assertEqual(rec["telegram"], "t.me/scandi_ekb")
        self.assertEqual(rec["website"], "https://vk.com/scandi_kuhni_ekb")

    def test_searxng_dorks_and_collection_run_logging(self) -> None:
        dorks = build_dork_queries("Екатеринбург", "Кухни на заказ")
        self.assertTrue(any("site:*.tilda.ws" in d for d in dorks))
        self.assertEqual(len(build_new_business_queries("Екатеринбург", "Кухни на заказ")), 3)
        self.assertEqual(len(build_recheck_queries("Норд Кухни", "Екатеринбург")), 3)

        parsed = parse_searxng_results(
            {
                "results": [
                    {"title": "Кухни ЕКБ на заказ", "url": "http://ekb-kuhni-old.tilda.ws/catalog"},
                    {"title": "Дубль того же домена", "url": "http://ekb-kuhni-old.tilda.ws/contacts"},
                ]
            },
            city="Екатеринбург",
            niche="Кухни на заказ",
        )
        self.assertEqual(len(parsed), 1)

        no_url_outcome = SearchDorksCollector(base_url="").collect("Екатеринбург", "Кухни на заказ")
        self.assertEqual(no_url_outcome.status, "SKIPPED_NO_TOKEN")

        run_id = log_collection_run(
            self.conn,
            source="osm_overture",
            city="Екатеринбург",
            niche="Кухни на заказ",
            status="OK",
            collected=10,
            inserted=8,
            cached=2,
            passed=4,
            note="stage2 test",
        )
        self.assertGreater(run_id, 0)
        ingest_again = ingest_batch(self.conn, parsed, self.cfg, now=self.ref_now)
        self.assertEqual(ingest_again["inserted"], 1)


if __name__ == "__main__":
    unittest.main()
```


## `leadgen/tests/test_stage3_auditor.py`

```python
"""Автотесты Этапа 3: асинхронный аудитор сайтов, outdated_score, защита от SSRF, разделение TECH_* и 90-дневный кэш."""

from __future__ import annotations

import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from leadgen.config_loader import load_config
from leadgen.db import ingest_lead, init_db
from leadgen.pipeline.freshness import assess_freshness
from leadgen.pipeline.site_auditor import (
    evaluate_audit_signals,
    is_safe_public_url,
    save_audit_to_db,
)


class Stage3AuditorTests(unittest.TestCase):
    def setUp(self) -> None:
        self.cfg = load_config()
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmpdir.name) / "stage3_test.db"
        self.conn = init_db(self.db_path)
        self.ref_now = datetime(2026, 12, 3, 12, 0, tzinfo=timezone.utc)

    def tearDown(self) -> None:
        self.conn.close()
        self.tmpdir.cleanup()

    def test_ssrf_guard_blocks_loopback_private_and_non_http_schemes(self) -> None:
        for bad in (
            "http://127.0.0.1/admin",
            "http://localhost:3000",
            "http://169.254.169.254/latest/meta-data",
            "http://10.0.0.1",
            "http://192.168.1.5",
            "file:///etc/passwd",
            "javascript:alert(1)",
        ):
            ok, _, _ = is_safe_public_url(bad)
            self.assertFalse(ok, f"Expected SSRF guard to block {bad}")

    def test_outdated_score_requires_threshold_and_handles_weak_single_signal(self) -> None:
        # Один слабый сигнал (только копирайт 2021 = +2, остальное в норме) -> GOOD_WEBSITE (< 5)
        modern_html = (
            "<html><head><meta name='viewport' content='width=device-width, initial-scale=1'></head>"
            "<body><h1>Каталог кухонь</h1><footer>© 2021 Кухни</footer></body></html>"
        )
        weak_only = evaluate_audit_signals(
            url="https://good-kitchen-ekb.ru",
            html=modern_html,
            http_status=200,
            has_https=True,
            ssl_valid=True,
            ttfb_ms=420,
            config=self.cfg,
            is_active_business=True,
        )
        self.assertEqual(weak_only.outdated_score, 2)
        self.assertEqual(weak_only.website_status, "GOOD_WEBSITE")

        # Комбинация: поддомен tilda.ws (+4) + нет HTTPS (+3) + старый копирайт (+2) + TTFB 3100ms (+2) = 11 -> OUTDATED_WEBSITE
        old_html = "<html><head><title>Кухни</title></head><body><footer>© 2019</footer></body></html>"
        outdated = evaluate_audit_signals(
            url="http://vektor-ekb.tilda.ws",
            html=old_html,
            http_status=200,
            has_https=False,
            ssl_valid=False,
            ttfb_ms=3100,
            config=self.cfg,
            is_active_business=True,
        )
        # +3 (no HTTPS) +4 (tilda.ws) +3 (no viewport) +2 (copyright 2019) +2 (slow TTFB) = 14
        self.assertEqual(outdated.outdated_score, 14)
        self.assertEqual(outdated.website_status, "OUTDATED_WEBSITE")
        self.assertEqual(outdated.has_viewport, False)

    def test_technical_errors_stay_separate_from_no_website_and_broken(self) -> None:
        res_403 = evaluate_audit_signals(
            url="https://protected-site.ru",
            html="<html>Forbidden</html>",
            http_status=403,
            has_https=True,
            ssl_valid=True,
            ttfb_ms=300,
            config=self.cfg,
        )
        self.assertEqual(res_403.website_status, "TECH_HTTP_403")

        res_captcha = evaluate_audit_signals(
            url="https://captcha-site.ru",
            html="<html><title>Just a moment...</title><div>SmartCaptcha: подтвердите, что вы не робот</div></html>",
            http_status=200,
            has_https=True,
            ssl_valid=True,
            ttfb_ms=500,
            config=self.cfg,
        )
        self.assertEqual(res_captcha.website_status, "TECH_CAPTCHA")

        res_timeout = evaluate_audit_signals(
            url="https://slow-dead.ru",
            html="",
            http_status=None,
            has_https=True,
            ssl_valid=False,
            ttfb_ms=None,
            config=self.cfg,
            tech_error="timeout",
        )
        self.assertEqual(res_timeout.website_status, "TECH_TIMEOUT")

        res_404 = evaluate_audit_signals(
            url="https://broken-kitchen.ru",
            html="<html>404 Not Found</html>",
            http_status=404,
            has_https=True,
            ssl_valid=True,
            ttfb_ms=250,
            config=self.cfg,
        )
        self.assertEqual(res_404.website_status, "BROKEN_WEBSITE")

    def test_save_audit_updates_site_audits_and_sets_90_day_cache_for_good_site(self) -> None:
        ing = ingest_lead(
            self.conn,
            {
                "source": "twogis",
                "source_id": "2gis_aud_1",
                "name": "Современные Кухни ЕКБ",
                "city": "Екатеринбург",
                "niche": "Кухни на заказ",
                "phone": "+7 (343) 290-00-11",
                "website": "https://modern-good-ekb.ru",
                "telegram": "@modern_good_ekb",
                "rating": 4.9,
                "reviews_count": 40,
                "first_review_date": "2024-06-01",
                "last_review_date": "2026-11-25",
            },
            self.cfg,
            now=self.ref_now,
        )
        row = self.conn.execute("SELECT * FROM leads WHERE id = ?", (ing["lead_id"],)).fetchone()
        good_audit = evaluate_audit_signals(
            url="https://modern-good-ekb.ru",
            html="<html><head><meta name='viewport' content='width=device-width'></head><body>Каталог · Оставить заявку · © 2026</body></html>",
            http_status=200,
            has_https=True,
            ssl_valid=True,
            ttfb_ms=280,
            config=self.cfg,
            is_active_business=True,
        )
        saved = save_audit_to_db(self.conn, row, good_audit, self.cfg, now=self.ref_now)
        self.assertEqual(saved["pipeline_status"], "SKIP_GOOD_SITE")
        self.assertEqual(saved["website_status"], "GOOD_WEBSITE")

        audit_count = self.conn.execute("SELECT COUNT(*) AS c FROM site_audits WHERE lead_id = ?", (ing["lead_id"],)).fetchone()["c"]
        self.assertEqual(audit_count, 1)

        cache_row = self.conn.execute(
            "SELECT entity_status, expires_at FROM cache WHERE cache_key = 'domain:modern-good-ekb.ru'"
        ).fetchone()
        self.assertEqual(cache_row["entity_status"], "SKIP_GOOD_SITE")
        expected_90d = (self.ref_now + timedelta(days=90)).replace(microsecond=0).isoformat()
        self.assertEqual(cache_row["expires_at"], expected_90d)

    def test_freshness_detects_new_business(self) -> None:
        fresh = assess_freshness(
            first_review_date="2026-10-25",
            last_review_date="2026-11-30",
            reviews_count=7,
            config=self.cfg,
            now=self.ref_now,
        )
        self.assertTrue(fresh.is_active_business)
        self.assertTrue(fresh.is_new_business)


if __name__ == "__main__":
    unittest.main()
```


## `leadgen/tests/test_stage4_scorer.py`

```python
"""Автотесты Этапа 4: скоринг 0–20, приоритизация, компактный batch_ready.json и outreach_log."""

from __future__ import annotations

import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

from leadgen.config_loader import load_config
from leadgen.db import init_db
from leadgen.pilot_data import get_yekaterinburg_kitchens_pilot
from leadgen.pipeline.dedup import run_stage1_funnel
from leadgen.pipeline.scorer import (
    calculate_lead_score,
    export_passed_batch,
    mark_lead_sent,
    score_leads_in_db,
)


class Stage4ScorerTests(unittest.TestCase):
    def setUp(self) -> None:
        self.cfg = load_config()
        self.tmp = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp.name) / "stage4_test.db"
        self.conn = init_db(self.db_path)

    def tearDown(self) -> None:
        self.conn.close()
        self.tmp.cleanup()

    def test_score_bounds_and_tier_A_for_hot_outdated_site_with_telegram(self) -> None:
        now = datetime(2026, 12, 3, 12, 0, tzinfo=timezone.utc)
        lead = {
            "id": 1,
            "name": "Салон Кухни Идеал",
            "city": "Екатеринбург",
            "niche": "Кухни на заказ",
            "segment": "OUTDATED_SITE",
            "website_status": "OUTDATED_WEBSITE",
            "website_raw": "http://ideal-ekb.tilda.ws",
            "domain": "ideal-ekb.tilda.ws",
            "telegram": "@ideal_ekb",
            "whatsapp": None,
            "vk_url": None,
            "instagram_url": None,
            "social_handle": "tg:ideal_ekb",
            "normalized_phone": "+73432103344",
            "rating": 4.8,
            "reviews_count": 28,
            "first_review_date": "2024-01-10",
            "last_review_date": "2026-11-25",
            "branch_count": 1,
            "trigger_summary": "Старый сайт на Tilda",
        }
        bd = calculate_lead_score(lead, self.cfg, now=now)
        self.assertEqual(bd.total, 20)
        self.assertEqual(bd.tier, "A")
        self.assertEqual(bd.recommended_channel, "telegram")
        self.assertIn("ideal-ekb.tilda.ws", bd.outreach_hook)

    def test_tech_error_scores_lower_than_confirmed_outdated_and_good_site_gets_zero_trigger(self) -> None:
        now = datetime(2026, 12, 3, 12, 0, tzinfo=timezone.utc)
        base = {
            "id": 2,
            "name": "Кухни Тест",
            "city": "Екатеринбург",
            "niche": "Кухни на заказ",
            "segment": "OUTDATED_SITE",
            "website_raw": "https://test-ekb.ru",
            "domain": "test-ekb.ru",
            "telegram": "@test_ekb",
            "rating": 4.7,
            "reviews_count": 25,
            "last_review_date": "2026-11-20",
            "branch_count": 1,
        }
        bd_outdated = calculate_lead_score({**base, "website_status": "OUTDATED_WEBSITE"}, self.cfg, now=now)
        bd_tech = calculate_lead_score({**base, "website_status": "TECH_HTTP_403"}, self.cfg, now=now)
        bd_good = calculate_lead_score({**base, "website_status": "GOOD_WEBSITE"}, self.cfg, now=now)

        self.assertGreater(bd_outdated.total, bd_tech.total)
        self.assertEqual(bd_good.website_trigger, 0)
        self.assertIn("TECH_HTTP_403", bd_tech.outreach_hook)

    def test_score_export_and_mark_sent_workflow(self) -> None:
        run_stage1_funnel(
            self.conn,
            get_yekaterinburg_kitchens_pilot(),
            self.cfg,
            city="Екатеринбург",
            niche="Кухни на заказ",
        )
        score_summary = score_leads_in_db(self.conn, self.cfg, city="Екатеринбург")
        self.assertGreater(score_summary["passed_scored"], 0)
        self.assertGreater(score_summary["avg_passed_score"], 10.0)

        out_file = Path(self.tmp.name) / "batch_ready.json"
        exp = export_passed_batch(
            self.conn,
            out_file,
            limit=5,
            city="Екатеринбург",
            config=self.cfg,
            min_score=10,
        )
        self.assertGreater(exp["exported"], 0)
        doc = json.loads(out_file.read_text(encoding="utf-8"))
        self.assertEqual(doc["total_exported"], exp["exported"])
        scores = [item["score"] for item in doc["items"]]
        self.assertEqual(scores, sorted(scores, reverse=True))
        self.assertIn("outreach_hook", doc["items"][0])
        self.assertIn("recommended_channel", doc["items"][0])

        first_id = doc["items"][0]["id"]
        sent = mark_lead_sent(self.conn, first_id, "telegram", self.cfg, message_text="Первое касание")
        self.assertEqual(sent["pipeline_status"], "SENT")

        outreach_count = self.conn.execute(
            "SELECT COUNT(*) AS c FROM outreach_log WHERE lead_id = ?",
            (first_id,),
        ).fetchone()["c"]
        self.assertEqual(outreach_count, 1)

        # После SENT лид не попадает в следующий экспорт PASSED
        exp_after = export_passed_batch(self.conn, out_file, limit=20, city="Екатеринбург", config=self.cfg)
        doc_after = json.loads(out_file.read_text(encoding="utf-8"))
        exported_ids = {item["id"] for item in doc_after["items"]}
        self.assertNotIn(first_id, exported_ids)
        self.assertEqual(exp_after["exported"], score_summary["passed_scored"] - 1)


if __name__ == "__main__":
    unittest.main()
```


## `metadata.json`

```json
{
  "name": "LeadGen — Локальный лид-генератор",
  "description": "Модульный локальный лид-генератор на Python и SQLite для поиска компаний без сайта, с устаревшим сайтом и недавно открывшихся бизнесов.",
  "requestFramePermissions": [],
  "majorCapabilities": ["MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API"]
}
```


## `package.json`

```json
{
  "name": "react-example",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "scripts": {
    "dev": "tsx server.ts",
    "start": "node server.ts",
    "build": "vite build",
    "preview": "vite preview",
    "clean": "rm -rf dist server.js",
    "lint": "tsc --noEmit"
  },
  "dependencies": {
    "@google/genai": "^2.4.0",
    "@tailwindcss/vite": "^4.3.3",
    "@types/js-yaml": "^4.0.9",
    "@vitejs/plugin-react": "^6.1.1",
    "dotenv": "^17.2.3",
    "express": "^4.21.2",
    "js-yaml": "^5.5.0",
    "lucide-react": "^0.546.0",
    "motion": "^12.23.24",
    "react": "^19.0.1",
    "react-dom": "^19.0.1",
    "vite": "^8.3.0"
  },
  "devDependencies": {
    "@types/node": "^22.14.0",
    "@types/react": "^19.3.0",
    "@types/react-dom": "^19.3.0",
    "autoprefixer": "^10.4.21",
    "esbuild": "^0.25.0",
    "tailwindcss": "^4.3.3",
    "tsx": "^4.21.0",
    "typescript": "^7.0.2",
    "@types/express": "^4.17.21"
  }
}
```


## `README.md`

```markdown
<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/65b408b6-cea8-41cd-9c4c-4952ca6a14c8

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`
```


## `server.ts`

```typescript
import express from 'express';
import { execFile } from 'node:child_process';
import dns from 'node:dns/promises';
import { promisify } from 'node:util';
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import * as yaml from 'js-yaml';
import { createServer as createViteServer } from 'vite';
import {
  VALID_PIPELINE_STATUSES,
  VALID_WEBSITE_STATUSES,
  buildDedupKeys,
  classifyWebsiteUrl,
  evaluatePrefilterDecision,
  normalizeDomain,
  normalizeName,
  normalizePhone,
  normalizeSocialHandle,
} from './src/lib/leadLogic';
import {
  buildOverpassQuery,
  parseOverpassElements,
  parseTwoGisPayload,
  parseYmapsPayload,
} from './src/lib/collectors';
import {
  assessBusinessFreshness,
  evaluateOutdatedAudit,
  isPrivateIpAddress,
  isSafeHttpUrl,
} from './src/lib/siteAuditor';
import { calculateLeadScore } from './src/lib/leadScorer';
import type {
  AuditAnalyzeInput,
  AuditAnalyzeResult,
  AuditQueueItem,
  BatchExportDocument,
  CacheEntry,
  CollectionRun,
  CollectorStatusItem,
  CompactStats,
  LeadGenConfig,
  LeadInput,
  LeadRecord,
  LeadTier,
  OutreachLogRecord,
  PipelineStatus,
  ScoredBatchItem,
  SiteAuditRecord,
  WebsiteStatus,
} from './src/types/leadgen';

const execFileAsync = promisify(execFile);
const WORKSPACE_ROOT = process.cwd();
const LEADGEN_DIR = path.resolve(WORKSPACE_ROOT, 'leadgen');
const CONFIG_PATH = path.resolve(LEADGEN_DIR, 'config.yaml');
const DB_PATH = path.resolve(LEADGEN_DIR, 'leads.db');
const EXPORT_PATH = path.resolve(LEADGEN_DIR, 'batch_ready.json');

function assertInsideLeadgen(targetPath: string): void {
  const resolved = path.resolve(targetPath);
  if (!resolved.startsWith(LEADGEN_DIR + path.sep)) {
    throw new Error('Path escapes leadgen directory');
  }
}

assertInsideLeadgen(CONFIG_PATH);
assertInsideLeadgen(DB_PATH);
assertInsideLeadgen(EXPORT_PATH);

function utcNowIso(date: Date = new Date()): string {
  return date.toISOString().replace(/\.\d{3}Z$/, '+00:00');
}

function addDaysIso(date: Date, days: number): string {
  const next = new Date(date.getTime() + days * 86400_000);
  return utcNowIso(next);
}

function loadConfigFile(): { config: LeadGenConfig; rawYaml: string } {
  const rawYaml = fs.readFileSync(CONFIG_PATH, 'utf-8');
  const parsed = yaml.load(rawYaml, { schema: yaml.JSON_SCHEMA }) as LeadGenConfig;
  if (!parsed || typeof parsed !== 'object' || !parsed.thresholds || !parsed.pseudo_sites) {
    throw new Error('Invalid config.yaml structure');
  }
  return { config: parsed, rawYaml };
}

function openDatabase(): DatabaseSync {
  fs.mkdirSync(LEADGEN_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS leads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source TEXT NOT NULL DEFAULT 'manual',
      source_id TEXT,
      name TEXT NOT NULL,
      normalized_name TEXT NOT NULL,
      city TEXT NOT NULL,
      niche TEXT NOT NULL,
      address TEXT,
      raw_phone TEXT,
      normalized_phone TEXT,
      website_raw TEXT,
      domain TEXT,
      website_status TEXT NOT NULL DEFAULT 'UNKNOWN',
      social_handle TEXT,
      telegram TEXT,
      whatsapp TEXT,
      vk_url TEXT,
      instagram_url TEXT,
      rating REAL,
      reviews_count INTEGER DEFAULT 0,
      first_review_date TEXT,
      last_review_date TEXT,
      segment TEXT,
      pipeline_status TEXT NOT NULL DEFAULT 'NEW',
      skip_reason TEXT,
      score INTEGER NOT NULL DEFAULT 0,
      trigger_summary TEXT,
      branch_count INTEGER NOT NULL DEFAULT 1,
      raw_json TEXT,
      created_at TEXT NOT NULL,
      checked_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS site_audits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_id INTEGER NOT NULL,
      domain TEXT,
      http_status INTEGER,
      has_https INTEGER,
      ssl_valid INTEGER,
      has_viewport INTEGER,
      has_horizontal_scroll INTEGER,
      ttfb_ms INTEGER,
      copyright_year INTEGER,
      cms_or_builder TEXT,
      outdated_score INTEGER NOT NULL DEFAULT 0,
      website_status TEXT NOT NULL DEFAULT 'UNKNOWN',
      tech_error TEXT,
      details_json TEXT,
      audited_at TEXT NOT NULL,
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS cache (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cache_key TEXT NOT NULL UNIQUE,
      key_type TEXT NOT NULL,
      entity_status TEXT NOT NULL,
      website_status TEXT NOT NULL DEFAULT 'UNKNOWN',
      lead_id INTEGER,
      checked_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL
    );
    CREATE TABLE IF NOT EXISTS outreach_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_id INTEGER NOT NULL,
      channel TEXT NOT NULL,
      message_text TEXT,
      status TEXT NOT NULL DEFAULT 'DRAFT',
      sent_at TEXT NOT NULL,
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS collection_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source TEXT NOT NULL,
      city TEXT NOT NULL,
      niche TEXT NOT NULL,
      status TEXT NOT NULL,
      collected INTEGER NOT NULL DEFAULT 0,
      inserted INTEGER NOT NULL DEFAULT 0,
      cached INTEGER NOT NULL DEFAULT 0,
      passed INTEGER NOT NULL DEFAULT 0,
      note TEXT,
      ran_at TEXT NOT NULL
    );
  `);
  return db;
}

const OVERPASS_ENDPOINTS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass-api.de/api/interpreter',
] as const;

async function verifyPublicHostDns(rawUrl: string): Promise<{ safe: boolean; normalized: string | null; reason: string }> {
  const check = isSafeHttpUrl(rawUrl);
  if (!check.safe || !check.normalized) return check;

  const parsed = new URL(check.normalized);
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (/^[\d.]+$/.test(host) || host.includes(':')) {
    return isPrivateIpAddress(host)
      ? { safe: false, normalized: null, reason: 'blocked_private_ip' }
      : check;
  }

  try {
    const records = await dns.lookup(host, { all: true });
    for (const rec of records) {
      if (isPrivateIpAddress(rec.address)) {
        return { safe: false, normalized: null, reason: `blocked_resolved_private_ip:${rec.address}` };
      }
    }
  } catch {
    return { safe: true, normalized: check.normalized, reason: 'dns_unresolved' };
  }
  return check;
}

async function safePublicHttpFetch(
  rawUrl: string,
  timeoutMs: number
): Promise<{
  finalUrl: string;
  httpStatus: number | null;
  hasHttps: boolean;
  sslValid: boolean;
  ttfbMs: number | null;
  html: string;
  techError: string | null;
}> {
  let currentCheck = await verifyPublicHostDns(rawUrl);
  if (!currentCheck.safe || !currentCheck.normalized) {
    return {
      finalUrl: rawUrl,
      httpStatus: null,
      hasHttps: false,
      sslValid: false,
      ttfbMs: null,
      html: '',
      techError: `blocked_url:${currentCheck.reason}`,
    };
  }

  let currentUrl = currentCheck.normalized;
  const maxRedirects = 4;
  const started = Date.now();

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    try {
      const resp = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 LeadGenAudit/0.3',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'ru-RU,ru;q=0.9',
        },
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (resp.status >= 300 && resp.status < 400) {
        const loc = resp.headers.get('location');
        if (!loc || hop === maxRedirects) {
          const ttfbMs = Date.now() - started;
          return {
            finalUrl: currentUrl,
            httpStatus: resp.status,
            hasHttps: currentUrl.startsWith('https://'),
            sslValid: currentUrl.startsWith('https://'),
            ttfbMs,
            html: '',
            techError: hop === maxRedirects ? 'too_many_redirects' : null,
          };
        }
        const resolvedNext = new URL(loc, currentUrl).toString();
        currentCheck = await verifyPublicHostDns(resolvedNext);
        if (!currentCheck.safe || !currentCheck.normalized) {
          return {
            finalUrl: currentUrl,
            httpStatus: null,
            hasHttps: false,
            sslValid: false,
            ttfbMs: Date.now() - started,
            html: '',
            techError: `blocked_redirect:${currentCheck.reason}`,
          };
        }
        currentUrl = currentCheck.normalized;
        continue;
      }

      const ttfbMs = Date.now() - started;
      let text = (await resp.text()).slice(0, 160_000);
      if (text.length < 2048 && text.includes('beget=begetok')) {
        const retryResp = await fetch(currentUrl, {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'User-Agent': 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 LeadGenAudit/0.3',
            Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'ru-RU,ru;q=0.9',
            Cookie: 'beget=begetok',
          },
          signal: AbortSignal.timeout(timeoutMs),
        });
        text = (await retryResp.text()).slice(0, 160_000);
      }
      const isHttps = currentUrl.startsWith('https://');
      return {
        finalUrl: currentUrl,
        httpStatus: resp.status,
        hasHttps: isHttps,
        sslValid: isHttps,
        ttfbMs,
        html: text,
        techError: null,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const causeMsg =
        err instanceof Error && err.cause instanceof Error ? err.cause.message : '';
      const combined = [msg, causeMsg].filter(Boolean).join(': ');
      return {
        finalUrl: currentUrl,
        httpStatus: null,
        hasHttps: currentUrl.startsWith('https://'),
        sslValid: false,
        ttfbMs: null,
        html: '',
        techError: combined || 'network_error',
      };
    }
  }

  return {
    finalUrl: currentUrl,
    httpStatus: null,
    hasHttps: currentUrl.startsWith('https://'),
    sslValid: false,
    ttfbMs: null,
    html: '',
    techError: 'too_many_redirects',
  };
}

function saveSiteAuditToDb(
  db: DatabaseSync,
  lead: LeadRecord,
  audit: AuditAnalyzeResult,
  config: LeadGenConfig,
  now: Date
): void {
  const nowIso = utcNowIso(now);
  db.prepare(
    `INSERT INTO site_audits (
      lead_id, domain, http_status, has_https, ssl_valid, has_viewport,
      has_horizontal_scroll, ttfb_ms, copyright_year, cms_or_builder,
      outdated_score, website_status, tech_error, details_json, audited_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    lead.id,
    audit.domain,
    audit.http_status,
    audit.has_https ? 1 : 0,
    audit.ssl_valid ? 1 : 0,
    audit.has_viewport === null ? null : audit.has_viewport ? 1 : 0,
    audit.has_horizontal_scroll === null ? null : audit.has_horizontal_scroll ? 1 : 0,
    audit.ttfb_ms,
    audit.copyright_year,
    audit.cms_or_builder,
    audit.outdated_score,
    audit.website_status,
    audit.tech_error,
    JSON.stringify({
      reasons: audit.reasons,
      has_catalog_hints: audit.has_catalog_hints,
      has_cta_hints: audit.has_cta_hints,
    }),
    nowIso
  );

  const skipReason = audit.pipeline_status === 'SKIP_GOOD_SITE' ? 'good_website_confirmed' : null;
  const refreshedLead: LeadRecord = {
    ...lead,
    website_status: audit.website_status,
    pipeline_status: audit.pipeline_status,
    skip_reason: skipReason,
    segment: audit.segment,
    trigger_summary: audit.trigger,
  };
  const breakdown = calculateLeadScore(refreshedLead, config, null, now);
  db.prepare(
    `UPDATE leads
     SET website_status = ?, pipeline_status = ?, skip_reason = ?, segment = ?,
         trigger_summary = ?, score = ?, checked_at = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    audit.website_status,
    audit.pipeline_status,
    skipReason,
    audit.segment,
    audit.trigger,
    breakdown.total,
    nowIso,
    nowIso,
    lead.id
  );

  const expiresIso = addDaysIso(now, audit.cache_ttl_days);
  db.prepare(
    `UPDATE cache
     SET entity_status = ?, website_status = ?, checked_at = ?, expires_at = ?
     WHERE lead_id = ?`
  ).run(
    audit.pipeline_status,
    audit.website_status,
    nowIso,
    expiresIso,
    lead.id
  );
}

const ALLOWED_OUTREACH_CHANNELS = new Set([
  'telegram',
  'whatsapp',
  'vk',
  'instagram',
  'social',
  'phone',
  'email',
]);

function getLatestAuditsMap(db: DatabaseSync, leadIds: number[]): Map<number, SiteAuditRecord> {
  const result = new Map<number, SiteAuditRecord>();
  if (!leadIds.length) return result;
  const placeholders = leadIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT sa.*
       FROM site_audits sa
       INNER JOIN (
         SELECT lead_id, MAX(id) AS max_id
         FROM site_audits
         WHERE lead_id IN (${placeholders})
         GROUP BY lead_id
       ) latest ON latest.max_id = sa.id`
    )
    .all(...leadIds) as unknown as SiteAuditRecord[];
  for (const row of rows) {
    result.set(Number(row.lead_id), row);
  }
  return result;
}

function scoreLeadsInDatabase(db: DatabaseSync, config: LeadGenConfig, now: Date = new Date()) {
  const nowIso = utcNowIso(now);
  const rows = db.prepare('SELECT * FROM leads ORDER BY id ASC').all() as unknown as LeadRecord[];
  const auditsMap = getLatestAuditsMap(
    db,
    rows.map((r) => r.id)
  );
  const updateStmt = db.prepare('UPDATE leads SET score = ?, updated_at = ? WHERE id = ?');

  const tiers: Record<LeadTier, number> = { A: 0, B: 0, C: 0 };
  let passedCount = 0;
  let passedSum = 0;

  for (const row of rows) {
    const bd = calculateLeadScore(row, config, auditsMap.get(row.id) ?? null, now);
    updateStmt.run(bd.total, nowIso, row.id);
    if (row.pipeline_status === 'PASSED') {
      passedCount += 1;
      passedSum += bd.total;
      tiers[bd.tier] += 1;
    }
  }

  return {
    scored_total: rows.length,
    passed_scored: passedCount,
    avg_passed_score: passedCount > 0 ? Math.round((passedSum / passedCount) * 10) / 10 : 0,
    tiers,
  };
}

function buildScoredBatchDocument(
  db: DatabaseSync,
  config: LeadGenConfig,
  opts: {
    limit: number;
    minScore: number;
    segment?: string;
    excludeTech?: boolean;
    city?: string;
    niche?: string;
  },
  now: Date = new Date()
): BatchExportDocument {
  const clauses = ["pipeline_status = 'PASSED'", 'score >= ?'];
  const params: Array<string | number> = [opts.minScore];
  if (opts.city && opts.city !== 'ALL') {
    clauses.push('city = ?');
    params.push(opts.city);
  }
  if (opts.niche && opts.niche !== 'ALL') {
    clauses.push('niche = ?');
    params.push(opts.niche);
  }
  if (opts.segment && opts.segment !== 'ALL') {
    clauses.push('segment = ?');
    params.push(opts.segment);
  }
  if (opts.excludeTech) {
    clauses.push("website_status NOT LIKE 'TECH_%'");
  }
  params.push(opts.limit);

  const rows = db
    .prepare(
      `SELECT * FROM leads
       WHERE ${clauses.join(' AND ')}
       ORDER BY score DESC, reviews_count DESC, id ASC
       LIMIT ?`
    )
    .all(...params) as unknown as LeadRecord[];

  const auditsMap = getLatestAuditsMap(
    db,
    rows.map((r) => r.id)
  );
  const tierCounts: Record<LeadTier, number> = { A: 0, B: 0, C: 0 };
  const items: ScoredBatchItem[] = rows.map((r) => {
    const bd = calculateLeadScore(r, config, auditsMap.get(r.id) ?? null, now);
    tierCounts[bd.tier] += 1;
    return {
      id: r.id,
      score: bd.total,
      tier: bd.tier,
      score_breakdown: {
        website_trigger: bd.website_trigger,
        direct_channel: bd.direct_channel,
        reviews_freshness: bd.reviews_freshness,
        niche_city_priority: bd.niche_city_priority,
        local_scale: bd.local_scale,
      },
      name: r.name,
      city: r.city,
      niche: r.niche,
      segment: r.segment,
      website_status: r.website_status,
      recommended_channel: bd.recommended_channel,
      outreach_hook: bd.outreach_hook,
      trigger: r.trigger_summary,
      website: r.website_raw,
      contacts: {
        phone: r.normalized_phone,
        telegram: r.telegram,
        whatsapp: r.whatsapp,
        vk: r.vk_url,
        instagram: r.instagram_url,
      },
      metrics: {
        rating: r.rating,
        reviews: r.reviews_count,
      },
      source: { name: r.source, id: r.source_id },
    };
  });

  return {
    generated_at: utcNowIso(now),
    filters: {
      city: opts.city || 'ALL',
      niche: opts.niche || 'ALL',
      segment: opts.segment || 'ALL',
      min_score: opts.minScore,
      exclude_tech: Boolean(opts.excludeTech),
      limit: opts.limit,
    },
    total_exported: items.length,
    tier_counts: tierCounts,
    items,
  };
}

const GENERIC_NORM_NAMES = new Set([
  'кухни',
  'кухня',
  'мебель',
  'двери',
  'окна',
  'шторы',
  'жалюзи',
  'плитка',
  'сантехника',
  'свет',
  'освещение',
  'ремонт',
  'дизайн',
  'интерьер',
  'стройматериалы',
]);

function ingestLeadBatchItem(
  db: DatabaseSync,
  body: Partial<LeadInput>,
  config: LeadGenConfig,
  now: Date
): 'INSERTED' | 'CACHED' | 'SKIPPED' {
  const name = String(body.name ?? '').trim();
  const city = String(body.city ?? '').trim();
  const niche = String(body.niche ?? '').trim();
  if (!name || !city || !niche) return 'SKIPPED';

  const nowIso = utcNowIso(now);
  const source = String(body.source || 'manual').trim().slice(0, 40);
  const sourceId = body.source_id ? String(body.source_id).trim().slice(0, 120) : null;
  const normName = normalizeName(name);
  const normPhone = normalizePhone(body.phone);
  const websiteRaw = body.website ? String(body.website).trim() : null;
  const domain = normalizeDomain(websiteRaw);
  const classified = classifyWebsiteUrl(websiteRaw, config);
  let websiteStatus: WebsiteStatus = classified.websiteStatus;
  if (body.website_status && VALID_WEBSITE_STATUSES.includes(body.website_status)) {
    websiteStatus = body.website_status;
  }

  const telegram = body.telegram ? String(body.telegram).trim() : null;
  const whatsapp = body.whatsapp ? String(body.whatsapp).trim() : null;
  const vkUrl = body.vk_url ? String(body.vk_url).trim() : null;
  const instagramUrl = body.instagram_url ? String(body.instagram_url).trim() : null;
  const socialHandle = normalizeSocialHandle({
    telegram,
    whatsapp,
    vk_url: vkUrl,
    instagram_url: instagramUrl,
    website_raw: websiteRaw,
  });

  const keys = buildDedupKeys({
    source,
    sourceId,
    normalizedPhone: normPhone,
    domain,
    socialHandle,
    websiteStatus,
  });

  const rating =
    body.rating !== undefined && body.rating !== null && String(body.rating) !== ''
      ? Number(body.rating)
      : null;
  const reviewsCount = Number.isFinite(Number(body.reviews_count))
    ? Math.max(0, Math.floor(Number(body.reviews_count)))
    : 0;
  const firstReviewDate = body.first_review_date ? String(body.first_review_date).trim() : null;
  const lastReviewDate = body.last_review_date ? String(body.last_review_date).trim() : null;
  const address = body.address ? String(body.address).trim() : null;

  const hit = findCacheHit(db, keys, now);
  if (hit) {
    if (hit.lead_id) {
      const existing = db.prepare('SELECT * FROM leads WHERE id = ?').get(hit.lead_id) as
        | LeadRecord
        | undefined;
      if (existing) {
        db.prepare(
          `UPDATE leads
           SET telegram = COALESCE(telegram, ?),
               whatsapp = COALESCE(whatsapp, ?),
               vk_url = COALESCE(vk_url, ?),
               instagram_url = COALESCE(instagram_url, ?),
               address = COALESCE(address, ?),
               rating = COALESCE(rating, ?),
               reviews_count = CASE WHEN COALESCE(reviews_count, 0) = 0 AND ? > 0 THEN ? ELSE reviews_count END,
               first_review_date = COALESCE(first_review_date, ?),
               last_review_date = COALESCE(last_review_date, ?),
               website_raw = COALESCE(website_raw, ?),
               domain = COALESCE(domain, ?),
               updated_at = ?
           WHERE id = ?`
        ).run(
          telegram,
          whatsapp,
          vkUrl,
          instagramUrl,
          address,
          rating !== null && Number.isFinite(rating) ? rating : null,
          reviewsCount,
          reviewsCount,
          firstReviewDate,
          lastReviewDate,
          websiteRaw,
          domain,
          nowIso,
          hit.lead_id
        );
      }
    }
    return 'CACHED';
  }

  let branchCount = 1;
  if (normName && !GENERIC_NORM_NAMES.has(normName)) {
    const existingBranches = db
      .prepare('SELECT COUNT(*) AS c FROM leads WHERE normalized_name = ? AND city = ?')
      .get(normName, city) as { c: number };
    branchCount = Number(existingBranches.c) + 1;
  }

  const insertResult = db
    .prepare(
      `INSERT INTO leads (
        source, source_id, name, normalized_name, city, niche, address,
        raw_phone, normalized_phone, website_raw, domain, website_status,
        social_handle, telegram, whatsapp, vk_url, instagram_url,
        rating, reviews_count, first_review_date, last_review_date,
        pipeline_status, trigger_summary, branch_count, raw_json,
        created_at, checked_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NEW', ?, ?, ?, ?, ?, ?)`
    )
    .run(
      source,
      sourceId,
      name,
      normName,
      city,
      niche,
      address,
      body.phone ? String(body.phone).trim() : null,
      normPhone,
      websiteRaw,
      domain,
      websiteStatus,
      socialHandle,
      telegram,
      whatsapp,
      vkUrl,
      instagramUrl,
      rating !== null && Number.isFinite(rating) ? rating : null,
      reviewsCount,
      firstReviewDate,
      lastReviewDate,
      classified.signal,
      branchCount,
      JSON.stringify(body),
      nowIso,
      nowIso,
      nowIso
    );

  const leadId = Number(insertResult.lastInsertRowid);
  if (branchCount > 1) {
    db.prepare(
      'UPDATE leads SET branch_count = ?, updated_at = ? WHERE normalized_name = ? AND city = ?'
    ).run(branchCount, nowIso, normName, city);
  }

  const expiresIso = addDaysIso(now, config.thresholds.cache_ttl_days);
  const upsertCacheStmt = db.prepare(
    `INSERT INTO cache (cache_key, key_type, entity_status, website_status, lead_id, checked_at, expires_at)
     VALUES (?, ?, 'NEW', ?, ?, ?, ?)
     ON CONFLICT(cache_key) DO UPDATE SET
       entity_status = excluded.entity_status,
       website_status = excluded.website_status,
       lead_id = excluded.lead_id,
       checked_at = excluded.checked_at,
       expires_at = excluded.expires_at`
  );
  for (const k of keys) {
    upsertCacheStmt.run(k.cacheKey, k.keyType, websiteStatus, leadId, nowIso, expiresIso);
  }
  return 'INSERTED';
}

function logCollectionRun(
  db: DatabaseSync,
  params: {
    source: string;
    city: string;
    niche: string;
    status: string;
    collected: number;
    inserted: number;
    cached: number;
    passed: number;
    note: string;
  }
): void {
  db.prepare(
    `INSERT INTO collection_runs (source, city, niche, status, collected, inserted, cached, passed, note, ran_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.source,
    params.city,
    params.niche,
    params.status,
    params.collected,
    params.inserted,
    params.cached,
    params.passed,
    params.note,
    utcNowIso()
  );
}

function computeStats(db: DatabaseSync, city?: string, niche?: string): CompactStats {
  const clauses: string[] = [];
  const params: string[] = [];
  if (city) {
    clauses.push('city = ?');
    params.push(city);
  }
  if (niche) {
    clauses.push('niche = ?');
    params.push(niche);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';

  const totalRow = db.prepare(`SELECT COUNT(*) AS c FROM leads ${where}`).get(...params) as {
    c: number;
  };
  const statusRows = db
    .prepare(`SELECT pipeline_status, COUNT(*) AS c FROM leads ${where} GROUP BY pipeline_status`)
    .all(...params) as Array<{ pipeline_status: string; c: number }>;
  const wsRows = db
    .prepare(`SELECT website_status, COUNT(*) AS c FROM leads ${where} GROUP BY website_status`)
    .all(...params) as Array<{ website_status: string; c: number }>;
  const segRows = db
    .prepare(
      `SELECT COALESCE(segment, 'UNASSIGNED') AS seg, COUNT(*) AS c FROM leads ${where} GROUP BY seg`
    )
    .all(...params) as Array<{ seg: string; c: number }>;

  const nowIso = utcNowIso();
  const cacheRow = db
    .prepare('SELECT COUNT(*) AS c FROM cache WHERE expires_at > ?')
    .get(nowIso) as { c: number };

  const byStatus: Record<string, number> = {};
  for (const r of statusRows) byStatus[r.pipeline_status] = Number(r.c);

  const skippedByReason: Record<string, number> = {};
  let skippedTotal = 0;
  for (const [k, v] of Object.entries(byStatus)) {
    if (k.startsWith('SKIP_')) {
      skippedByReason[k] = v;
      skippedTotal += v;
    }
  }

  const byWebsiteStatus: Record<string, number> = {};
  for (const r of wsRows) byWebsiteStatus[r.website_status] = Number(r.c);

  const bySegment: Record<string, number> = {};
  for (const r of segRows) bySegment[r.seg] = Number(r.c);

  return {
    total: Number(totalRow.c),
    cached_keys: Number(cacheRow.c),
    passed: byStatus.PASSED ?? 0,
    new: byStatus.NEW ?? 0,
    sent: byStatus.SENT ?? 0,
    skipped_total: skippedTotal,
    skipped_by_reason: skippedByReason,
    by_website_status: byWebsiteStatus,
    by_segment: bySegment,
  };
}

function findCacheHit(
  db: DatabaseSync,
  keys: Array<{ keyType: string; cacheKey: string }>,
  now: Date
): CacheEntry | null {
  if (!keys.length) return null;
  const nowIso = utcNowIso(now);
  const placeholders = keys.map(() => '?').join(',');
  const row = db
    .prepare(
      `SELECT id, cache_key, key_type, entity_status, website_status, lead_id, checked_at, expires_at
       FROM cache
       WHERE cache_key IN (${placeholders}) AND expires_at > ?
       ORDER BY checked_at DESC
       LIMIT 1`
    )
    .get(...keys.map((k) => k.cacheKey), nowIso) as CacheEntry | undefined;
  return row ?? null;
}

function runSqlPrefilter(db: DatabaseSync, config: LeadGenConfig, city?: string, niche?: string) {
  const now = new Date();
  const nowIso = utcNowIso(now);
  const clauses = ["pipeline_status != 'SENT'"];
  const params: string[] = [];
  if (city) {
    clauses.push('city = ?');
    params.push(city);
  }
  if (niche) {
    clauses.push('niche = ?');
    params.push(niche);
  }

  const rows = db
    .prepare(`SELECT * FROM leads WHERE ${clauses.join(' AND ')} ORDER BY id ASC`)
    .all(...params) as unknown as LeadRecord[];

  const skippedByReason: Record<string, number> = {};
  let passed = 0;

  const updateLeadStmt = db.prepare(
    `UPDATE leads
     SET pipeline_status = ?, skip_reason = ?, segment = ?, trigger_summary = ?, checked_at = ?, updated_at = ?
     WHERE id = ?`
  );
  const updateCacheStmt = db.prepare(
    `UPDATE cache
     SET entity_status = ?, website_status = ?, checked_at = ?, expires_at = ?
     WHERE lead_id = ?`
  );

  for (const row of rows) {
    const decision = evaluatePrefilterDecision(row, config.thresholds, now);
    updateLeadStmt.run(
      decision.status,
      decision.skipReason,
      decision.segment,
      decision.trigger,
      nowIso,
      nowIso,
      row.id
    );
    updateCacheStmt.run(
      decision.status,
      row.website_status,
      nowIso,
      addDaysIso(now, decision.ttlDays),
      row.id
    );
    if (decision.status === 'PASSED') {
      passed += 1;
    } else {
      skippedByReason[decision.status] = (skippedByReason[decision.status] ?? 0) + 1;
    }
  }

  return {
    total: rows.length,
    passed,
    skipped_by_reason: skippedByReason,
  };
}

function validateConfigPayload(input: unknown): LeadGenConfig {
  if (!input || typeof input !== 'object') {
    throw new Error('Конфигурация должна быть JSON-объектом');
  }
  const cfg = input as LeadGenConfig;
  if (!cfg.project || !cfg.pilot || !cfg.cities || !cfg.niches || !cfg.thresholds || !cfg.pseudo_sites || !cfg.outdated_builders) {
    throw new Error('Отсутствуют обязательные секции конфигурации');
  }
  const th = cfg.thresholds;
  if (typeof th.min_rating !== 'number' || th.min_rating < 0 || th.min_rating > 5) {
    throw new Error('Порог рейтинга должен быть в диапазоне 0–5');
  }
  if (typeof th.cache_ttl_days !== 'number' || th.cache_ttl_days < 1 || th.cache_ttl_days > 365) {
    throw new Error('TTL кэша должен быть в диапазоне 1–365 дней');
  }
  if (typeof th.good_site_cache_ttl_days !== 'number' || th.good_site_cache_ttl_days < 1 || th.good_site_cache_ttl_days > 365) {
    throw new Error('TTL кэша для хороших сайтов должен быть в диапазоне 1–365 дней');
  }
  if (typeof th.max_chain_branches !== 'number' || th.max_chain_branches < 1 || th.max_chain_branches > 50) {
    throw new Error('Лимит филиалов сети должен быть в диапазоне 1–50');
  }
  return cfg;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const db = openDatabase();

  app.get('/api/overview', (req, res) => {
    try {
      const { config } = loadConfigFile();
      const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
      const segment = typeof req.query.segment === 'string' ? req.query.segment.trim() : '';
      const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
      const niche = typeof req.query.niche === 'string' ? req.query.niche.trim() : '';
      const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

      const clauses: string[] = [];
      const params: string[] = [];
      if (status && status !== 'ALL') {
        if (status === 'SKIPPED') {
          clauses.push("pipeline_status LIKE 'SKIP_%'");
        } else if (VALID_PIPELINE_STATUSES.includes(status as PipelineStatus)) {
          clauses.push('pipeline_status = ?');
          params.push(status);
        }
      }
      if (segment && segment !== 'ALL') {
        clauses.push('segment = ?');
        params.push(segment);
      }
      if (city && city !== 'ALL') {
        clauses.push('city = ?');
        params.push(city);
      }
      if (niche && niche !== 'ALL') {
        clauses.push('niche = ?');
        params.push(niche);
      }
      const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      let leads = db
        .prepare(
          `SELECT * FROM leads ${where} ORDER BY CASE pipeline_status WHEN 'PASSED' THEN 1 WHEN 'NEW' THEN 2 WHEN 'SENT' THEN 3 ELSE 4 END, score DESC, id DESC LIMIT 500`
        )
        .all(...params) as unknown as LeadRecord[];

      if (q) {
        const needle = q.replace(/ё/g, 'е');
        leads = leads
          .filter((row) => {
            const haystack = [
              row.name,
              row.normalized_name,
              row.domain,
              row.normalized_phone,
              row.social_handle,
              row.trigger_summary,
              row.city,
              row.niche,
            ]
              .filter(Boolean)
              .join(' ')
              .toLowerCase()
              .replace(/ё/g, 'е');
            return haystack.includes(needle);
          })
          .slice(0, 200);
      } else {
        leads = leads.slice(0, 200);
      }

      const cacheEntries = db
        .prepare('SELECT * FROM cache ORDER BY checked_at DESC LIMIT 60')
        .all() as unknown as CacheEntry[];

      const migrations = db
        .prepare('SELECT version, name, applied_at FROM schema_migrations ORDER BY version ASC')
        .all();

      const stats = computeStats(db, city && city !== 'ALL' ? city : undefined, niche && niche !== 'ALL' ? niche : undefined);

      res.json({
        stats,
        leads,
        cacheEntries,
        migrations,
        pilot: config.pilot,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка чтения БД' });
    }
  });

  app.get('/api/leads/:id', (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Некорректный ID лида' });
        return;
      }
      const lead = db.prepare('SELECT * FROM leads WHERE id = ?').get(id) as LeadRecord | undefined;
      if (!lead) {
        res.status(404).json({ error: 'Лид не найден' });
        return;
      }
      const cacheKeys = db
        .prepare('SELECT * FROM cache WHERE lead_id = ? ORDER BY key_type ASC')
        .all(id) as unknown as CacheEntry[];
      const audits = db
        .prepare('SELECT * FROM site_audits WHERE lead_id = ? ORDER BY audited_at DESC')
        .all(id);
      const outreach = db
        .prepare('SELECT * FROM outreach_log WHERE lead_id = ? ORDER BY sent_at DESC')
        .all(id);

      res.json({ lead, cacheKeys, audits, outreach });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка чтения карточки' });
    }
  });

  app.post('/api/leads/check-cache', (req, res) => {
    try {
      const { config } = loadConfigFile();
      const body = (req.body ?? {}) as Partial<LeadInput>;
      const normName = normalizeName(body.name);
      const normPhone = normalizePhone(body.phone);
      const domain = normalizeDomain(body.website);
      const { websiteStatus, signal } = classifyWebsiteUrl(body.website, config);
      const socialHandle = normalizeSocialHandle({
        telegram: body.telegram,
        whatsapp: body.whatsapp,
        vk_url: body.vk_url,
        instagram_url: body.instagram_url,
        website_raw: body.website,
      });
      const keys = buildDedupKeys({
        source: body.source || 'manual',
        sourceId: body.source_id,
        normalizedPhone: normPhone,
        domain,
        socialHandle,
        websiteStatus,
      });
      const hit = findCacheHit(db, keys, new Date());
      res.json({
        cached: Boolean(hit),
        normalized: {
          name: normName,
          phone: normPhone,
          domain,
          website_status: websiteStatus,
          signal,
          social_handle: socialHandle,
        },
        hit,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Ошибка проверки кэша' });
    }
  });

  app.post('/api/leads', (req, res) => {
    try {
      const { config } = loadConfigFile();
      const body = (req.body ?? {}) as Partial<LeadInput>;
      const name = String(body.name ?? '').trim();
      const city = String(body.city ?? '').trim();
      const niche = String(body.niche ?? '').trim();

      if (!name || !city || !niche) {
        res.status(400).json({ error: 'Заполните обязательные поля: название, город и ниша.' });
        return;
      }

      const now = new Date();
      const nowIso = utcNowIso(now);
      const source = String(body.source || 'manual').trim().slice(0, 40);
      const sourceId = body.source_id ? String(body.source_id).trim().slice(0, 120) : null;
      const normName = normalizeName(name);
      const normPhone = normalizePhone(body.phone);
      const websiteRaw = body.website ? String(body.website).trim() : null;
      const domain = normalizeDomain(websiteRaw);
      const classified = classifyWebsiteUrl(websiteRaw, config);
      let websiteStatus: WebsiteStatus = classified.websiteStatus;
      if (body.website_status && VALID_WEBSITE_STATUSES.includes(body.website_status)) {
        websiteStatus = body.website_status;
      }

      const telegram = body.telegram ? String(body.telegram).trim() : null;
      const whatsapp = body.whatsapp ? String(body.whatsapp).trim() : null;
      const vkUrl = body.vk_url ? String(body.vk_url).trim() : null;
      const instagramUrl = body.instagram_url ? String(body.instagram_url).trim() : null;
      const socialHandle = normalizeSocialHandle({
        telegram,
        whatsapp,
        vk_url: vkUrl,
        instagram_url: instagramUrl,
        website_raw: websiteRaw,
      });

      const keys = buildDedupKeys({
        source,
        sourceId,
        normalizedPhone: normPhone,
        domain,
        socialHandle,
        websiteStatus,
      });

      const hit = findCacheHit(db, keys, now);
      if (hit) {
        res.status(200).json({
          action: 'CACHED',
          matched_key: hit.cache_key,
          hit,
          stats: computeStats(db),
        });
        return;
      }

      const existingBranches = db
        .prepare('SELECT COUNT(*) AS c FROM leads WHERE normalized_name = ? AND city = ?')
        .get(normName, city) as { c: number };
      const branchCount = Number(existingBranches.c) + 1;

      const rating =
        body.rating !== undefined && body.rating !== null && String(body.rating) !== ''
          ? Number(body.rating)
          : null;
      const reviewsCount = Number.isFinite(Number(body.reviews_count))
        ? Math.max(0, Math.floor(Number(body.reviews_count)))
        : 0;
      const firstReviewDate = body.first_review_date ? String(body.first_review_date).trim() : null;
      const lastReviewDate = body.last_review_date ? String(body.last_review_date).trim() : null;
      const address = body.address ? String(body.address).trim() : null;

      const decision = evaluatePrefilterDecision(
        {
          website_status: websiteStatus,
          domain,
          telegram,
          whatsapp,
          vk_url: vkUrl,
          instagram_url: instagramUrl,
          social_handle: socialHandle,
          rating: rating !== null && Number.isFinite(rating) ? rating : null,
          reviews_count: reviewsCount,
          branch_count: branchCount,
          first_review_date: firstReviewDate,
          last_review_date: lastReviewDate,
        },
        config.thresholds,
        now
      );

      const insertResult = db
        .prepare(
          `INSERT INTO leads (
            source, source_id, name, normalized_name, city, niche, address,
            raw_phone, normalized_phone, website_raw, domain, website_status,
            social_handle, telegram, whatsapp, vk_url, instagram_url,
            rating, reviews_count, first_review_date, last_review_date,
            segment, pipeline_status, skip_reason, score, trigger_summary,
            branch_count, raw_json, created_at, checked_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          source,
          sourceId,
          name,
          normName,
          city,
          niche,
          address,
          body.phone ? String(body.phone).trim() : null,
          normPhone,
          websiteRaw,
          domain,
          websiteStatus,
          socialHandle,
          telegram,
          whatsapp,
          vkUrl,
          instagramUrl,
          rating !== null && Number.isFinite(rating) ? rating : null,
          reviewsCount,
          firstReviewDate,
          lastReviewDate,
          decision.segment,
          decision.status,
          decision.skipReason,
          decision.trigger,
          branchCount,
          JSON.stringify(body),
          nowIso,
          nowIso,
          nowIso
        );

      const leadId = Number(insertResult.lastInsertRowid);

      if (branchCount > 1) {
        db.prepare(
          'UPDATE leads SET branch_count = ?, updated_at = ? WHERE normalized_name = ? AND city = ?'
        ).run(branchCount, nowIso, normName, city);
        if (branchCount > config.thresholds.max_chain_branches) {
          db.prepare(
            `UPDATE leads SET pipeline_status = 'SKIP_CHAIN', skip_reason = ?, segment = NULL, updated_at = ?
             WHERE normalized_name = ? AND city = ? AND pipeline_status != 'SENT'`
          ).run(
            `chain_branches:${branchCount}>${config.thresholds.max_chain_branches}`,
            nowIso,
            normName,
            city
          );
        }
      }

      const expiresIso = addDaysIso(now, decision.ttlDays);
      const upsertCacheStmt = db.prepare(
        `INSERT INTO cache (cache_key, key_type, entity_status, website_status, lead_id, checked_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(cache_key) DO UPDATE SET
           entity_status = excluded.entity_status,
           website_status = excluded.website_status,
           lead_id = excluded.lead_id,
           checked_at = excluded.checked_at,
           expires_at = excluded.expires_at`
      );
      for (const k of keys) {
        upsertCacheStmt.run(
          k.cacheKey,
          k.keyType,
          decision.status,
          websiteStatus,
          leadId,
          nowIso,
          expiresIso
        );
      }

      const createdLead = db.prepare('SELECT * FROM leads WHERE id = ?').get(leadId) as unknown as LeadRecord;
      res.status(201).json({
        action: 'INSERTED',
        lead: createdLead,
        decision,
        stats: computeStats(db),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Ошибка добавления лида' });
    }
  });

  app.patch('/api/leads/:id/status', (req, res) => {
    try {
      const { config } = loadConfigFile();
      const id = Number(req.params.id);
      const nextStatus = String(req.body?.pipeline_status ?? '').trim() as PipelineStatus;
      if (!Number.isInteger(id) || id <= 0 || !VALID_PIPELINE_STATUSES.includes(nextStatus)) {
        res.status(400).json({ error: 'Некорректный ID или статус' });
        return;
      }
      const existing = db.prepare('SELECT * FROM leads WHERE id = ?').get(id) as LeadRecord | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Лид не найден' });
        return;
      }
      const now = new Date();
      const nowIso = utcNowIso(now);
      const ttl =
        nextStatus === 'SKIP_GOOD_SITE'
          ? config.thresholds.good_site_cache_ttl_days
          : config.thresholds.cache_ttl_days;
      db.prepare(
        'UPDATE leads SET pipeline_status = ?, checked_at = ?, updated_at = ? WHERE id = ?'
      ).run(nextStatus, nowIso, nowIso, id);
      db.prepare(
        'UPDATE cache SET entity_status = ?, checked_at = ?, expires_at = ? WHERE lead_id = ?'
      ).run(nextStatus, nowIso, addDaysIso(now, ttl), id);

      const updated = db.prepare('SELECT * FROM leads WHERE id = ?').get(id) as unknown as LeadRecord;
      res.json({ lead: updated, stats: computeStats(db) });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка обновления статуса' });
    }
  });

  app.post('/api/prefilter', (req, res) => {
    try {
      const { config } = loadConfigFile();
      const city = typeof req.body?.city === 'string' && req.body.city !== 'ALL' ? req.body.city : undefined;
      const niche = typeof req.body?.niche === 'string' && req.body.niche !== 'ALL' ? req.body.niche : undefined;
      const summary = runSqlPrefilter(db, config, city, niche);
      res.json({
        summary,
        stats: computeStats(db),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка префильтра' });
    }
  });

  app.get('/api/score/summary', (req, res) => {
    try {
      const { config } = loadConfigFile();
      const rawMin = Number(req.query.min_score ?? 0);
      const minScore = Math.min(20, Math.max(0, Number.isFinite(rawMin) ? Math.floor(rawMin) : 0));
      const rawLimit = Number(req.query.limit ?? config.thresholds.export_default_limit ?? 20);
      const limit = Math.min(100, Math.max(1, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 20));
      const segment = typeof req.query.segment === 'string' ? req.query.segment.trim() : 'ALL';
      const excludeTech = req.query.exclude_tech === 'true' || req.query.exclude_tech === '1';

      const now = new Date();
      const scoreStats = scoreLeadsInDatabase(db, config, now);
      const doc = buildScoredBatchDocument(
        db,
        config,
        { limit, minScore, segment, excludeTech },
        now
      );
      const sentRow = db
        .prepare("SELECT COUNT(*) AS c FROM leads WHERE pipeline_status = 'SENT'")
        .get() as { c: number };

      res.json({
        ...scoreStats,
        sent_total: Number(sentRow.c ?? 0),
        items: doc.items,
        document: doc,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка расчёта скоринга' });
    }
  });

  app.post('/api/score/run', (_req, res) => {
    try {
      const { config } = loadConfigFile();
      const summary = scoreLeadsInDatabase(db, config, new Date());
      res.json({
        summary,
        stats: computeStats(db),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка пересчёта скоринга' });
    }
  });

  app.post('/api/export', (req, res) => {
    try {
      const { config } = loadConfigFile();
      const rawLimit = Number(req.body?.limit ?? config.thresholds.export_default_limit ?? 20);
      const limit = Math.min(100, Math.max(1, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 20));
      const rawMin = Number(req.body?.min_score ?? 0);
      const minScore = Math.min(20, Math.max(0, Number.isFinite(rawMin) ? Math.floor(rawMin) : 0));
      const segment = typeof req.body?.segment === 'string' ? req.body.segment.trim() : 'ALL';
      const excludeTech = Boolean(req.body?.exclude_tech);
      const city = typeof req.body?.city === 'string' ? req.body.city.trim() : undefined;
      const niche = typeof req.body?.niche === 'string' ? req.body.niche.trim() : undefined;

      const now = new Date();
      scoreLeadsInDatabase(db, config, now);
      const doc = buildScoredBatchDocument(
        db,
        config,
        { limit, minScore, segment, excludeTech, city, niche },
        now
      );

      fs.writeFileSync(EXPORT_PATH, JSON.stringify(doc, null, 2), 'utf-8');
      res.json({
        exported: doc.total_exported,
        tiers: doc.tier_counts,
        out_path: 'leadgen/batch_ready.json',
        document: doc,
        items: doc.items,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка экспорта' });
    }
  });

  app.post('/api/outreach/mark-sent', (req, res) => {
    try {
      const { config } = loadConfigFile();
      const leadId = Number(req.body?.lead_id);
      const channel = String(req.body?.channel ?? '').trim().toLowerCase();
      const messageText = req.body?.message_text ? String(req.body.message_text).trim().slice(0, 1000) : null;

      if (!Number.isInteger(leadId) || leadId <= 0) {
        res.status(400).json({ error: 'Некорректный ID лида.' });
        return;
      }
      if (!ALLOWED_OUTREACH_CHANNELS.has(channel)) {
        res.status(400).json({ error: 'Укажите допустимый канал: telegram, whatsapp, vk, instagram, social, phone.' });
        return;
      }
      const existing = db.prepare('SELECT id, name FROM leads WHERE id = ?').get(leadId) as
        | { id: number; name: string }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Лид не найден.' });
        return;
      }

      const now = new Date();
      const nowIso = utcNowIso(now);
      const expiresIso = addDaysIso(now, config.thresholds.cache_ttl_days);

      db.prepare(
        `INSERT INTO outreach_log (lead_id, channel, message_text, status, sent_at)
         VALUES (?, ?, ?, 'SENT', ?)`
      ).run(leadId, channel, messageText, nowIso);

      db.prepare(
        "UPDATE leads SET pipeline_status = 'SENT', checked_at = ?, updated_at = ? WHERE id = ?"
      ).run(nowIso, nowIso, leadId);

      db.prepare(
        "UPDATE cache SET entity_status = 'SENT', checked_at = ?, expires_at = ? WHERE lead_id = ?"
      ).run(nowIso, expiresIso, leadId);

      const logRow = db
        .prepare('SELECT * FROM outreach_log WHERE lead_id = ? ORDER BY id DESC LIMIT 1')
        .get(leadId) as unknown as OutreachLogRecord;

      res.json({
        sent: {
          lead_id: leadId,
          name: existing.name,
          channel,
          pipeline_status: 'SENT',
          cache_expires_at: expiresIso,
          log: logRow,
        },
        stats: computeStats(db),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка фиксации отправки' });
    }
  });

  app.get('/api/config', (_req, res) => {
    try {
      const { config, rawYaml } = loadConfigFile();
      res.json({ config, rawYaml });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка чтения config.yaml' });
    }
  });

  app.put('/api/config', (req, res) => {
    try {
      const validated = validateConfigPayload(req.body?.config);
      const serialized = yaml.dump(validated, {
        indent: 2,
        lineWidth: 100,
        noRefs: true,
        sortKeys: false,
      });
      fs.writeFileSync(CONFIG_PATH, serialized, 'utf-8');
      res.json({ config: validated, rawYaml: serialized });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Ошибка сохранения config.yaml' });
    }
  });

  app.get('/api/collectors/status', (_req, res) => {
    try {
      const collectors: CollectorStatusItem[] = [
        {
          id: 'osm',
          title: 'OpenStreetMap (Overpass API)',
          mode: 'Живой сбор без API-ключей',
          ready: true,
          detail: 'maps.mail.ru + overpass.private.coffee + overpass-api.de',
        },
        {
          id: 'twogis',
          title: '2ГИС (parser-2gis-new / CSV / JSON)',
          mode: 'CLI-обёртка + импорт выгрузок с дедупом франшиз',
          ready: true,
          detail: 'Поддерживает CSV (; или ,) и JSON в UI и Python CLI',
        },
        {
          id: 'ymaps',
          title: 'Яндекс Карты (Playwright XHR/JSON)',
          mode: 'Перехват сетевых JSON-ответов + импорт XHR',
          ready: true,
          detail: 'Извлекает даты отзывов, соцсети и плашку «Новое место»',
        },
        {
          id: 'vk',
          title: 'ВКонтакте (бесплатный VK API)',
          mode: 'Поиск локальных сообществ и свежести стены',
          ready: Boolean(process.env.VK_TOKEN?.trim()),
          detail: process.env.VK_TOKEN?.trim()
            ? 'VK_TOKEN задан в окружении сервера'
            : 'Задайте VK_TOKEN в .env для запуска через Python CLI',
        },
        {
          id: 'searxng',
          title: 'SearXNG (дорки и перепроверка сайта)',
          mode: 'Поиск site:*.tilda.ws / blizko.ru / открытий',
          ready: Boolean(process.env.SEARXNG_URL?.trim()),
          detail: process.env.SEARXNG_URL?.trim()
            ? `URL задан: ${process.env.SEARXNG_URL}`
            : 'Задайте локальный SEARXNG_URL в .env (например http://localhost:8888)',
        },
      ];

      const runs = db
        .prepare('SELECT * FROM collection_runs ORDER BY id DESC LIMIT 20')
        .all() as unknown as CollectionRun[];

      res.json({ collectors, runs });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка чтения статуса коллекторов' });
    }
  });

  app.post('/api/collect/osm', async (req, res) => {
    try {
      const { config } = loadConfigFile();
      const city = String(req.body?.city ?? config.pilot.city).trim() || config.pilot.city;
      const niche = String(req.body?.niche ?? config.pilot.niche).trim() || config.pilot.niche;
      const rawLimit = Number(req.body?.limit ?? 25);
      const limit = Math.min(100, Math.max(5, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 25));

      const query = buildOverpassQuery(city, niche, limit);
      const bodyParams = new URLSearchParams({ data: query }).toString();
      let elements: Array<{ type?: string; id?: number | string; tags?: Record<string, string> }> | null = null;
      let lastError = '';

      for (const endpoint of OVERPASS_ENDPOINTS) {
        try {
          const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8',
              'User-Agent': 'LeadGen-Local-Stage2/0.2 (+https://openstreetmap.org)',
            },
            body: bodyParams,
            signal: AbortSignal.timeout(16_000),
          });
          if (!response.ok) {
            lastError = `HTTP ${response.status}`;
            continue;
          }
          const data = (await response.json()) as { elements?: unknown };
          if (Array.isArray(data.elements)) {
            elements = data.elements as Array<{
              type?: string;
              id?: number | string;
              tags?: Record<string, string>;
            }>;
            break;
          }
        } catch (err) {
          lastError = err instanceof Error ? err.message : 'Network error';
        }
      }

      if (!elements) {
        const note = `Overpass API временно недоступен (${lastError})`;
        logCollectionRun(db, {
          source: 'osm_overture',
          city,
          niche,
          status: 'NETWORK_ERROR',
          collected: 0,
          inserted: 0,
          cached: 0,
          passed: 0,
          note,
        });
        res.status(502).json({ error: note });
        return;
      }

      const items = parseOverpassElements(elements, city, niche, limit);
      const now = new Date();
      let inserted = 0;
      let cached = 0;
      for (const item of items) {
        const action = ingestLeadBatchItem(db, item, config, now);
        if (action === 'INSERTED') inserted += 1;
        else if (action === 'CACHED') cached += 1;
      }

      const prefilter = runSqlPrefilter(db, config, city, niche);
      const note = `Получено ${items.length} организаций из OpenStreetMap (${city} · ${niche})`;
      logCollectionRun(db, {
        source: 'osm_overture',
        city,
        niche,
        status: 'OK',
        collected: items.length,
        inserted,
        cached,
        passed: prefilter.passed,
        note,
      });

      res.json({
        source: 'osm_overture',
        status: 'OK',
        city,
        niche,
        collected: items.length,
        inserted,
        cached,
        passed: prefilter.passed,
        skipped_by_reason: prefilter.skipped_by_reason,
        note,
        stats: computeStats(db),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка сбора из OSM' });
    }
  });

  app.post('/api/collect/import', (req, res) => {
    try {
      const { config } = loadConfigFile();
      const source = String(req.body?.source ?? '').trim();
      const city = String(req.body?.city ?? config.pilot.city).trim();
      const niche = String(req.body?.niche ?? config.pilot.niche).trim();
      const rawText = String(req.body?.payload ?? '').trim();

      if (source !== 'twogis' && source !== 'ymaps') {
        res.status(400).json({ error: 'Поддерживается импорт только для источников twogis или ymaps.' });
        return;
      }
      if (!rawText) {
        res.status(400).json({ error: 'Вставьте CSV или JSON выгрузку для импорта.' });
        return;
      }
      if (rawText.length > 500_000) {
        res.status(400).json({ error: 'Размер выгрузки превышает 500 КБ — используйте Python CLI.' });
        return;
      }

      let items: LeadInput[];
      try {
        items =
          source === 'twogis'
            ? parseTwoGisPayload(rawText, city, niche, 200)
            : parseYmapsPayload(rawText, city, niche, 200);
      } catch {
        res.status(400).json({
          error:
            source === 'ymaps'
              ? 'Некорректный JSON Яндекс Карт. Проверьте синтаксис XHR-ответа.'
              : 'Не удалось разобрать выгрузку 2ГИС (ожидается CSV с заголовками или JSON).',
        });
        return;
      }

      if (items.length === 0) {
        res.status(400).json({ error: 'В переданной выгрузке не найдено карточек с названием компании.' });
        return;
      }

      const now = new Date();
      let inserted = 0;
      let cached = 0;
      for (const item of items) {
        const action = ingestLeadBatchItem(db, item, config, now);
        if (action === 'INSERTED') inserted += 1;
        else if (action === 'CACHED') cached += 1;
      }

      const prefilter = runSqlPrefilter(db, config, city, niche);
      const note = `Импорт ${source}: разобрано ${items.length}, новых ${inserted}, из кэша ${cached}`;
      logCollectionRun(db, {
        source,
        city,
        niche,
        status: 'OK',
        collected: items.length,
        inserted,
        cached,
        passed: prefilter.passed,
        note,
      });

      res.json({
        source,
        status: 'OK',
        city,
        niche,
        collected: items.length,
        inserted,
        cached,
        passed: prefilter.passed,
        skipped_by_reason: prefilter.skipped_by_reason,
        note,
        stats: computeStats(db),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка импорта выгрузки' });
    }
  });

  app.get('/api/audits', (_req, res) => {
    try {
      const audits = db
        .prepare(
          `SELECT sa.*, l.name AS lead_name, l.city AS lead_city, l.niche AS lead_niche
           FROM site_audits sa
           LEFT JOIN leads l ON l.id = sa.lead_id
           ORDER BY sa.id DESC
           LIMIT 60`
        )
        .all() as unknown as SiteAuditRecord[];

      const queue = db
        .prepare(
          `SELECT id, name, city, niche, website_raw, domain, website_status, pipeline_status, reviews_count, rating
           FROM leads
           WHERE website_raw IS NOT NULL AND TRIM(website_raw) != ''
             AND website_status NOT IN ('SOCIAL_ONLY', 'LINK_AGGREGATOR_ONLY', 'MARKETPLACE_ONLY', 'GOOD_WEBSITE')
           ORDER BY
             CASE WHEN website_status = 'UNKNOWN' THEN 0 ELSE 1 END,
             CASE WHEN pipeline_status IN ('PASSED', 'NEW') THEN 0 ELSE 1 END,
             id DESC
           LIMIT 30`
        )
        .all() as unknown as AuditQueueItem[];

      const totals = db
        .prepare(
          `SELECT
             COUNT(*) AS audited,
             SUM(CASE WHEN website_status = 'OUTDATED_WEBSITE' THEN 1 ELSE 0 END) AS outdated,
             SUM(CASE WHEN website_status = 'BROKEN_WEBSITE' THEN 1 ELSE 0 END) AS broken,
             SUM(CASE WHEN website_status = 'GOOD_WEBSITE' THEN 1 ELSE 0 END) AS good_site,
             SUM(CASE WHEN website_status LIKE 'TECH_%' THEN 1 ELSE 0 END) AS tech_errors
           FROM site_audits`
        )
        .get() as {
        audited: number;
        outdated: number | null;
        broken: number | null;
        good_site: number | null;
        tech_errors: number | null;
      };

      const pendingRow = db
        .prepare(
          `SELECT COUNT(*) AS c
           FROM leads
           WHERE website_raw IS NOT NULL AND TRIM(website_raw) != ''
             AND website_status NOT IN ('SOCIAL_ONLY', 'LINK_AGGREGATOR_ONLY', 'MARKETPLACE_ONLY', 'GOOD_WEBSITE')
             AND id NOT IN (SELECT DISTINCT lead_id FROM site_audits)`
        )
        .get() as { c: number };

      res.json({
        audits,
        queue,
        summary: {
          audited: Number(totals.audited ?? 0),
          outdated: Number(totals.outdated ?? 0),
          broken: Number(totals.broken ?? 0),
          good_site: Number(totals.good_site ?? 0),
          tech_errors: Number(totals.tech_errors ?? 0),
          pending: Number(pendingRow.c ?? 0),
        },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка чтения аудитов' });
    }
  });

  app.post('/api/audit/run', async (req, res) => {
    try {
      const { config } = loadConfigFile();
      const leadId = req.body?.lead_id !== undefined ? Number(req.body.lead_id) : null;
      const rawLimit = Number(req.body?.limit ?? 10);
      const limit = Math.min(20, Math.max(1, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 10));
      const timeoutMs = Math.max(2000, Math.min(12000, Math.round((config.thresholds.httpx_timeout_sec || 6) * 1000)));

      let targets: LeadRecord[] = [];
      if (leadId !== null && Number.isInteger(leadId) && leadId > 0) {
        const single = db.prepare('SELECT * FROM leads WHERE id = ?').get(leadId) as LeadRecord | undefined;
        if (!single) {
          res.status(404).json({ error: 'Лид для аудита не найден.' });
          return;
        }
        if (!single.website_raw || !single.website_raw.trim()) {
          res.status(400).json({ error: 'У выбранного лида не указан сайт для проверки.' });
          return;
        }
        targets = [single];
      } else {
        targets = db
          .prepare(
            `SELECT * FROM leads
             WHERE website_raw IS NOT NULL AND TRIM(website_raw) != ''
               AND website_status NOT IN ('SOCIAL_ONLY', 'LINK_AGGREGATOR_ONLY', 'MARKETPLACE_ONLY', 'GOOD_WEBSITE')
             ORDER BY
               CASE WHEN id NOT IN (SELECT DISTINCT lead_id FROM site_audits) THEN 0 ELSE 1 END,
               CASE WHEN pipeline_status IN ('PASSED', 'NEW') THEN 0 ELSE 1 END,
               id DESC
             LIMIT ?`
          )
          .all(limit) as unknown as LeadRecord[];
      }

      const summary = {
        audited: 0,
        outdated: 0,
        broken: 0,
        good_site_cached_90d: 0,
        tech_errors: 0,
      };

      const now = new Date();
      const results = await Promise.all(
        targets.map(async (lead) => {
          const fetched = await safePublicHttpFetch(lead.website_raw || '', timeoutMs);
          const freshness = assessBusinessFreshness(lead, config.thresholds, now);
          const analyzed = evaluateOutdatedAudit(
            {
              url: fetched.finalUrl || lead.website_raw || '',
              html: fetched.html,
              http_status: fetched.httpStatus,
              has_https: fetched.hasHttps,
              ssl_valid: fetched.sslValid,
              ttfb_ms: fetched.ttfbMs,
              is_active_business: freshness.isActiveBusiness || lead.reviews_count > 0,
              tech_error: fetched.techError,
            },
            config,
            { isNewBusiness: freshness.isNewBusiness }
          );
          return { lead, analyzed };
        })
      );

      for (const { lead, analyzed } of results) {
        saveSiteAuditToDb(db, lead, analyzed, config, now);
        summary.audited += 1;
        if (analyzed.website_status === 'OUTDATED_WEBSITE') summary.outdated += 1;
        else if (analyzed.website_status === 'BROKEN_WEBSITE') summary.broken += 1;
        else if (analyzed.website_status === 'GOOD_WEBSITE') summary.good_site_cached_90d += 1;
        else if (analyzed.website_status.startsWith('TECH_')) summary.tech_errors += 1;
      }

      res.json({
        summary,
        stats: computeStats(db),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка выполнения аудита сайтов' });
    }
  });

  app.post('/api/audit/discover', async (req, res) => {
    try {
      const args = ['-m', 'leadgen.cli', 'discover-sites'];
      if (req.body?.lead_id !== undefined) {
        const lid = Number(req.body.lead_id);
        if (Number.isInteger(lid) && lid > 0) args.push('--lead-id', String(lid));
      }
      if (req.body?.city) args.push('--city', String(req.body.city));
      if (req.body?.niche) args.push('--niche', String(req.body.niche));
      const rawLimit = Number(req.body?.limit ?? 15);
      const limit = Math.min(40, Math.max(1, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 15));
      args.push('--limit', String(limit));

      const pythonBin = process.env.PYTHON_BIN || 'python';
      const { stdout } = await execFileAsync(pythonBin, args, {
        cwd: WORKSPACE_ROOT,
        timeout: 90_000,
      });
      const parsed = JSON.parse(stdout.trim()) as Record<string, unknown>;
      res.json({
        summary: parsed,
        stats: computeStats(db),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Ошибка поиска других сайтов компаний',
      });
    }
  });

  app.post('/api/audit/analyze', (req, res) => {
    try {
      const { config } = loadConfigFile();
      const body = (req.body ?? {}) as Partial<AuditAnalyzeInput>;
      const url = String(body.url ?? '').trim();
      if (!url) {
        res.status(400).json({ error: 'Укажите URL сайта для симуляции аудита.' });
        return;
      }
      const result = evaluateOutdatedAudit(
        {
          url,
          html: String(body.html ?? ''),
          http_status:
            body.http_status === null || body.http_status === undefined
              ? 200
              : Number(body.http_status),
          has_https: Boolean(body.has_https),
          ssl_valid: Boolean(body.ssl_valid),
          ttfb_ms:
            body.ttfb_ms === null || body.ttfb_ms === undefined
              ? null
              : Number(body.ttfb_ms),
          is_active_business: body.is_active_business !== false,
          has_horizontal_scroll:
            body.has_horizontal_scroll === undefined ? null : Boolean(body.has_horizontal_scroll),
          tech_error: body.tech_error ? String(body.tech_error) : null,
        },
        config
      );
      res.json({ result });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Ошибка анализа сигналов' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(WORKSPACE_ROOT, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LeadGen console listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
```


## `src/App.tsx`

```tsx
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
```


## `src/components/ArchitectureView.tsx`

```tsx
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
```


## `src/components/AuditView.tsx`

```tsx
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
```


## `src/components/CollectorsView.tsx`

```tsx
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
```


## `src/components/ConfigEditorView.tsx`

```tsx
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
```


## `src/components/DedupTesterView.tsx`

```tsx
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
```


## `src/components/LeadDetailDrawer.tsx`

```tsx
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
```


## `src/components/LeadsTableView.tsx`

```tsx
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
```


## `src/components/ScoringExportView.tsx`

```tsx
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
```


## `src/components/Sidebar.tsx`

```tsx
import {
  Database,
  DownloadCloud,
  FileOutput,
  Filter,
  Layers,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { CompactStats } from '../types/leadgen';

export type NavSection = 'leads' | 'collectors' | 'audits' | 'export' | 'tester' | 'config' | 'architecture';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  pilot: { city: string; niche: string } | null;
  stats: CompactStats | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof Database;
}> = [
  { id: 'leads', label: 'База и кэш', icon: Database },
  { id: 'collectors', label: 'Коллекторы', icon: DownloadCloud },
  { id: 'audits', label: 'Аудит сайтов', icon: ShieldCheck },
  { id: 'export', label: 'Скоринг и экспорт', icon: FileOutput },
  { id: 'tester', label: 'Проверка и ввод', icon: Filter },
  { id: 'config', label: 'Конфигурация', icon: SlidersHorizontal },
  { id: 'architecture', label: 'Каркас и CLI', icon: Layers },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  pilot,
  stats,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navContent = (
    <div className="flex h-full flex-col justify-between bg-slate-100/80 border-r border-slate-200 px-4 py-5">
      <div>
        <div className="flex items-center justify-between px-2 pb-6">
          <span
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            LeadGen
          </span>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Закрыть навигацию"
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav aria-label="Основная навигация" className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSection(item.id);
                  onCloseMobile();
                }}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                  active
                    ? 'bg-white text-blue-700 border border-slate-200/90'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50 border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-200 pt-4 px-2 space-y-2 text-xs text-slate-500">
        <div className="font-medium text-slate-700">Пилот · Этапы 1–4</div>
        <div>
          {pilot ? `${pilot.city} · ${pilot.niche}` : 'Екатеринбург · Кухни на заказ'}
        </div>
        <div className="font-mono tabular-nums text-slate-600">
          {stats ? `${stats.total} записей · ${stats.cached_keys} ключей кэша` : 'Загрузка БД...'}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-60 shrink-0 h-screen sticky top-0">{navContent}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-64 max-w-[82vw] h-full bg-slate-50">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
```


## `src/index.css`

```css
@import "tailwindcss";

@theme {
  --font-display: "Manrope", system-ui, -apple-system, sans-serif;
  --font-sans: "IBM Plex Sans", system-ui, -apple-system, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, monospace;
}

@layer base {
  html {
    font-family: var(--font-sans);
    color: #0f172a;
    background-color: #f8fafc;
  }

  h1,
  h2,
  h3 {
    font-family: var(--font-display);
    text-wrap: balance;
  }
}

.tabular-nums {
  font-variant-numeric: tabular-nums;
}
```


## `src/lib/collectors.test.ts`

```typescript
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOverpassQuery,
  parseOverpassElements,
  parseTwoGisPayload,
  parseYmapsPayload,
} from './collectors';

test('builds fast nw Overpass query and parses OSM kitchen businesses', () => {
  const query = buildOverpassQuery('Екатеринбург', 'Кухни на заказ', 25);
  assert.ok(query.includes('nw["shop"="kitchen"]'));
  assert.ok(query.includes('56.71,60.41,56.95,60.81'));

  const parsed = parseOverpassElements(
    [
      {
        type: 'node',
        id: 101,
        tags: {
          name: 'Глянец Кухни',
          shop: 'kitchen',
          'addr:street': 'ул. Малышева',
          'addr:housenumber': '19',
          'contact:phone': '+7 343 200-11-22; +7 343 200-11-23',
          'contact:vk': 'https://vk.com/glyanec_ekb',
        },
      },
      {
        type: 'way',
        id: 202,
        tags: { name: 'Диваны и кресла', shop: 'furniture' },
      },
    ],
    'Екатеринбург',
    'Кухни на заказ'
  );
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].source_id, 'osm:node/101');
  assert.equal(parsed[0].phone, '+7 343 200-11-22');
});

test('parses 2GIS semicolon CSV dump and extracts contacts and rating', () => {
  const csv = [
    'Наименование;Адрес;Телефон;Веб-сайт;Telegram;Рейтинг;Количество отзывов;last_review_date',
    'Кухни Урал-Лофт;ул. Ленина, 40;8 (343) 209-11-22;https://taplink.cc/ural_loft;@ural_loft_ekb;4,8;24;2026-11-25',
  ].join('\n');
  const items = parseTwoGisPayload(csv, 'Екатеринбург', 'Кухни на заказ');
  assert.equal(items.length, 1);
  assert.equal(items[0].rating, 4.8);
  assert.equal(items[0].reviews_count, 24);
  assert.equal(items[0].telegram, '@ural_loft_ekb');
});

test('parses Yandex Maps XHR JSON payload including review dates and social links', () => {
  const xhr = JSON.stringify({
    data: {
      items: [
        {
          id: '551122',
          title: 'Норд Студия Кухонь',
          phones: [{ formatted: '+7 (922) 111-22-33' }],
          urls: ['https://t.me/nord_studio_ekb', 'https://vk.com/nord_studio'],
          ratingData: { ratingValue: 4.9, reviewCount: 7 },
          reviews: [
            { updatedTime: '2026-11-29T12:00:00Z' },
            { updatedTime: '2026-10-18T08:00:00Z' },
          ],
        },
      ],
    },
  });
  const items = parseYmapsPayload(xhr, 'Екатеринбург', 'Кухни на заказ');
  assert.equal(items.length, 1);
  assert.equal(items[0].telegram, 'https://t.me/nord_studio_ekb');
  assert.equal(items[0].first_review_date, '2026-10-18');
  assert.equal(items[0].last_review_date, '2026-11-29');
});
```


## `src/lib/collectors.ts`

```typescript
import type { LeadInput } from '../types/leadgen';

export const CITY_BBOXES: Record<string, [number, number, number, number]> = {
  Екатеринбург: [56.71, 60.41, 56.95, 60.81],
  Челябинск: [55.05, 61.22, 55.28, 61.55],
  Казань: [55.69, 48.94, 55.89, 49.30],
  Уфа: [54.65, 55.85, 54.86, 56.15],
  Пермь: [57.93, 56.08, 58.10, 56.40],
  Самара: [53.15, 50.05, 53.30, 50.32],
  Новосибирск: [54.88, 82.75, 55.12, 83.12],
  'Нижний Новгород': [56.22, 43.80, 56.38, 44.12],
  Краснодар: [44.98, 38.88, 45.14, 39.12],
  'Ростов-на-Дону': [47.18, 39.58, 47.32, 39.85],
  Москва: [55.55, 37.35, 55.92, 37.86],
  'Санкт-Петербург': [59.78, 30.10, 60.08, 30.55],
};

interface OsmNicheRule {
  tags: Array<[string, string]>;
  nameRegex: string;
}

export const NICHE_OSM_RULES: Record<string, OsmNicheRule> = {
  'Кухни на заказ': {
    tags: [
      ['shop', 'kitchen'],
      ['shop', 'furniture'],
    ],
    nameRegex: 'кухн|kitchen',
  },
  'Мебельные производства': {
    tags: [
      ['shop', 'furniture'],
      ['craft', 'carpenter'],
    ],
    nameRegex: 'мебел|фабрик|производств|столяр',
  },
  'Шкафы-купе и гардеробные': {
    tags: [['shop', 'furniture']],
    nameRegex: 'шкаф|купе|гардероб',
  },
  'Дизайнеры интерьеров': {
    tags: [
      ['shop', 'interior_decoration'],
      ['office', 'architect'],
    ],
    nameRegex: 'дизайн|интерьер|студи',
  },
  'Двери и окна': {
    tags: [
      ['shop', 'doors'],
      ['shop', 'window_blind'],
    ],
    nameRegex: 'двер|окн|окон',
  },
  'Плитка и сантехника': {
    tags: [
      ['shop', 'tiles'],
      ['shop', 'bathroom_furnishing'],
    ],
    nameRegex: 'плитк|сантех|керамо|ванн',
  },
  Освещение: {
    tags: [['shop', 'lighting']],
    nameRegex: 'свет|люстр|освещ',
  },
  'Жалюзи и шторы': {
    tags: [
      ['shop', 'curtain'],
      ['shop', 'window_blind'],
    ],
    nameRegex: 'штор|жалюз|карниз',
  },
  'Напольные покрытия': {
    tags: [
      ['shop', 'flooring'],
      ['shop', 'carpet'],
    ],
    nameRegex: 'пол|ламинат|паркет|покрыт',
  },
  Стройматериалы: {
    tags: [
      ['shop', 'doityourself'],
      ['shop', 'hardware'],
    ],
    nameRegex: 'строй|материал|кровл',
  },
};

export function buildOverpassQuery(city: string, niche: string, limit = 40): string {
  const bbox = CITY_BBOXES[city] ?? CITY_BBOXES['Екатеринбург'];
  const bboxStr = bbox.join(',');
  const rule = NICHE_OSM_RULES[niche] ?? {
    tags: [['shop', 'kitchen']],
    nameRegex: '',
  };
  const clauses = rule.tags.slice(0, 2).map(([k, v], idx) => {
    if (idx === 0 || !rule.nameRegex) {
      return `  nw["${k}"="${v}"]["name"](${bboxStr});`;
    }
    return `  nw["${k}"="${v}"]["name"~"${rule.nameRegex}",i](${bboxStr});`;
  });
  const capped = Math.max(10, Math.min(limit * 2, 200));
  return `[out:json][timeout:15];\n(\n${clauses.join('\n')}\n);\nout tags center ${capped};`;
}

export function parseOverpassElements(
  elements: Array<{ type?: string; id?: number | string; tags?: Record<string, string> }>,
  city: string,
  niche: string,
  limit = 100
): LeadInput[] {
  const rule = NICHE_OSM_RULES[niche];
  const regex = rule?.nameRegex ? new RegExp(rule.nameRegex, 'i') : null;
  const items: LeadInput[] = [];

  for (const el of elements) {
    if (items.length >= limit) break;
    const tags = el.tags;
    if (!tags) continue;
    const name = (tags.name ?? '').trim();
    if (!name) continue;

    const exactTag =
      (niche === 'Кухни на заказ' && tags.shop === 'kitchen') ||
      (niche === 'Освещение' && tags.shop === 'lighting') ||
      (niche === 'Двери и окна' && (tags.shop === 'doors' || tags.shop === 'window_blind'));
    if (regex && !exactTag && !regex.test(name)) continue;

    const address = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(', ') || undefined;
    const rawPhone = tags['contact:phone'] || tags.phone;
    const phone = rawPhone ? rawPhone.split(';')[0].trim() : undefined;

    items.push({
      source: 'osm_overture',
      source_id: `osm:${el.type ?? 'node'}/${el.id ?? items.length}`,
      name,
      city,
      niche,
      address,
      phone,
      website: tags['contact:website'] || tags.website || tags.url,
      telegram: tags['contact:telegram'],
      whatsapp: tags['contact:whatsapp'],
      vk_url: tags['contact:vk'],
      instagram_url: tags['contact:instagram'],
      rating: null,
      reviews_count: 0,
    });
  }
  return items;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function pickField(record: Record<string, unknown>, keys: string[]): string | undefined {
  const map = new Map<string, unknown>();
  for (const [k, v] of Object.entries(record)) {
    map.set(k.trim().toLowerCase(), v);
  }
  for (const key of keys) {
    const v = map.get(key.toLowerCase());
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      return String(v).trim();
    }
  }
  return undefined;
}

function extractContactsFromUrl(raw?: string): {
  website?: string;
  telegram?: string;
  whatsapp?: string;
  vk_url?: string;
  instagram_url?: string;
} {
  if (!raw) return {};
  const parts = raw.replace(/;/g, ',').split(',').map((s) => s.trim()).filter(Boolean);
  const out: {
    website?: string;
    telegram?: string;
    whatsapp?: string;
    vk_url?: string;
    instagram_url?: string;
  } = {};
  for (const p of parts) {
    const low = p.toLowerCase();
    if (low.includes('t.me/') || low.includes('telegram.me/') || p.startsWith('@')) {
      out.telegram ??= p;
    } else if (low.includes('wa.me/') || low.includes('whatsapp.com')) {
      out.whatsapp ??= p;
    } else if (low.includes('vk.com/') || low.includes('vk.ru/')) {
      out.vk_url ??= p;
    } else if (low.includes('instagram.com/')) {
      out.instagram_url ??= p;
    } else {
      out.website ??= p;
    }
  }
  return out;
}

export function parseTwoGisPayload(rawText: string, city: string, niche: string, limit = 200): LeadInput[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];
  let records: Array<Record<string, unknown>> = [];

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed) as unknown;
    if (Array.isArray(parsed)) {
      records = parsed.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      const arr = obj.items ?? obj.results;
      if (Array.isArray(arr)) {
        records = arr.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
      }
    }
  } else {
    const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return [];
    const headerLine = lines[0];
    const delimiter =
      (headerLine.match(/;/g)?.length ?? 0) >= (headerLine.match(/,/g)?.length ?? 0) ? ';' : ',';
    const headers = splitCsvLine(headerLine, delimiter);
    for (const line of lines.slice(1)) {
      const cols = splitCsvLine(line, delimiter);
      const row: Record<string, unknown> = {};
      headers.forEach((h, idx) => {
        row[h] = cols[idx] ?? '';
      });
      records.push(row);
    }
  }

  const out: LeadInput[] = [];
  records.forEach((rec, idx) => {
    if (out.length >= limit) return;
    const name = pickField(rec, ['наименование', 'название', 'name', 'title', 'company']);
    if (!name) return;
    const rawWebsite = pickField(rec, ['веб-сайт', 'сайт', 'website', 'site']);
    const inferred = extractContactsFromUrl(rawWebsite);
    const website =
      inferred.website ??
      (rawWebsite && (rawWebsite.includes(',') || rawWebsite.includes(';'))
        ? inferred.vk_url ?? inferred.telegram ?? inferred.whatsapp ?? inferred.instagram_url
        : rawWebsite);
    const rawRating = pickField(rec, ['рейтинг', 'rating']);
    const ratingNum = rawRating ? Number(rawRating.replace(',', '.')) : null;
    const rawReviews = pickField(rec, ['количество отзывов', 'отзывы', 'reviews', 'reviews_count']);
    const reviewsNum = rawReviews ? Number(rawReviews.replace(/\D+/g, '')) || 0 : 0;

    out.push({
      source: 'twogis',
      source_id: pickField(rec, ['id', 'source_id', '2gis_id', 'url']) ?? `2gis_${city}_${idx}`,
      name,
      city: pickField(rec, ['город', 'city']) ?? city,
      niche,
      address: pickField(rec, ['адрес', 'address']),
      phone: pickField(rec, ['телефон', 'телефоны', 'phone'])?.split(',')[0]?.trim(),
      website,
      telegram: pickField(rec, ['telegram', 'телеграм', 'tg']) ?? inferred.telegram,
      whatsapp: pickField(rec, ['whatsapp', 'ватсап', 'wa']) ?? inferred.whatsapp,
      vk_url: pickField(rec, ['vkontakte', 'вконтакте', 'vk', 'vk_url']) ?? inferred.vk_url,
      instagram_url: pickField(rec, ['instagram', 'инстаграм', 'ig', 'instagram_url']) ?? inferred.instagram_url,
      rating: ratingNum !== null && Number.isFinite(ratingNum) ? ratingNum : null,
      reviews_count: reviewsNum,
      first_review_date: pickField(rec, ['first_review_date', 'дата первого отзыва']),
      last_review_date: pickField(rec, ['last_review_date', 'дата последнего отзыва']),
    });
  });

  return out;
}

export function parseYmapsPayload(rawText: string, city: string, niche: string, limit = 200): LeadInput[] {
  const parsed = JSON.parse(rawText.trim()) as unknown;
  let rawItems: Array<Record<string, unknown>> = [];

  if (Array.isArray(parsed)) {
    rawItems = parsed.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const data = obj.data as Record<string, unknown> | undefined;
    if (data && Array.isArray(data.items)) {
      rawItems = data.items as Array<Record<string, unknown>>;
    } else if (Array.isArray(obj.items)) {
      rawItems = obj.items as Array<Record<string, unknown>>;
    } else if (Array.isArray(obj.features)) {
      for (const feat of obj.features as Array<Record<string, unknown>>) {
        const props = (feat.properties ?? {}) as Record<string, unknown>;
        const meta = (props.CompanyMetaData ?? props) as Record<string, unknown>;
        rawItems.push(meta);
      }
    }
  }

  const out: LeadInput[] = [];
  rawItems.forEach((item, idx) => {
    if (out.length >= limit) return;
    const name = String(item.title ?? item.name ?? '').trim();
    if (!name) return;

    const urls: string[] = [];
    for (const key of ['url', 'urls', 'website', 'links', 'socialLinks']) {
      const val = item[key];
      if (typeof val === 'string') urls.push(val);
      else if (Array.isArray(val)) {
        for (const entry of val) {
          if (typeof entry === 'string') urls.push(entry);
          else if (entry && typeof entry === 'object') {
            const href = (entry as Record<string, unknown>).href ?? (entry as Record<string, unknown>).url;
            if (typeof href === 'string') urls.push(href);
          }
        }
      }
    }

    let website: string | undefined;
    let telegram: string | undefined;
    let whatsapp: string | undefined;
    let vk_url: string | undefined;
    let instagram_url: string | undefined;

    for (const u of urls) {
      const low = u.toLowerCase();
      if (low.includes('t.me/') || low.includes('telegram.me/')) telegram ??= u;
      else if (low.includes('wa.me/') || low.includes('whatsapp.com')) whatsapp ??= u;
      else if (low.includes('vk.com/') || low.includes('vk.ru/')) vk_url ??= u;
      else if (low.includes('instagram.com/')) instagram_url ??= u;
      else if (!low.includes('yandex.ru')) website ??= u;
    }
    website ??= vk_url ?? telegram ?? whatsapp ?? instagram_url;

    let phone: string | undefined;
    if (typeof item.phone === 'string') phone = item.phone;
    else if (Array.isArray(item.phones) && item.phones.length > 0) {
      const first = item.phones[0] as Record<string, unknown> | string;
      phone =
        typeof first === 'string'
          ? first
          : String(first.formatted ?? first.number ?? '');
    }

    const ratingData = (item.ratingData ?? {}) as Record<string, unknown>;
    const rawRating = ratingData.ratingValue ?? item.rating;
    const rating = rawRating !== undefined && rawRating !== null ? Number(rawRating) : null;
    const reviewsCount = Number(ratingData.reviewCount ?? item.reviewsCount ?? item.reviews_count ?? 0) || 0;

    const reviewDates: string[] = [];
    if (Array.isArray(item.reviews)) {
      for (const rev of item.reviews as Array<Record<string, unknown>>) {
        const dt = String(rev.updatedTime ?? rev.createdAt ?? rev.date ?? '').slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(dt)) reviewDates.push(dt);
      }
      reviewDates.sort();
    }

    out.push({
      source: 'ymaps',
      source_id: String(item.id ?? item.oid ?? `ym_${city}_${idx}`),
      name,
      city,
      niche,
      address: typeof item.address === 'string' ? item.address : undefined,
      phone: phone || undefined,
      website,
      telegram,
      whatsapp,
      vk_url,
      instagram_url,
      rating: rating !== null && Number.isFinite(rating) ? rating : null,
      reviews_count: reviewsCount,
      first_review_date:
        typeof item.first_review_date === 'string' ? item.first_review_date : reviewDates[0],
      last_review_date:
        typeof item.last_review_date === 'string'
          ? item.last_review_date
          : reviewDates[reviewDates.length - 1],
    });
  });

  return out;
}
```


## `src/lib/leadLogic.test.ts`

```typescript
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDedupKeys,
  classifyWebsiteUrl,
  evaluatePrefilterDecision,
  isSafeExternalUrl,
  normalizeDomain,
  normalizeName,
  normalizePhone,
  normalizeSocialHandle,
} from './leadLogic';

const sampleConfig = {
  pseudo_sites: {
    social: ['vk.com', 't.me', 'wa.me', 'instagram.com'],
    link_aggregator: ['taplink.cc', 'mssg.me'],
    marketplace_or_booking: ['avito.ru', 'yclients.com', 'yandex.ru/maps'],
  },
  outdated_builders: {
    domains: ['tilda.ws', 'ucoz.ru', 'blizko.ru', 'wixsite.com'],
    html_signatures: ['tilda.ws', 'ucoz'],
  },
};

const sampleThresholds = {
  min_rating: 4.2,
  min_reviews: 5,
  max_reviews: 150,
  new_business_min_reviews: 1,
  new_business_max_reviews: 15,
  new_business_first_review_max_days: 90,
  active_last_review_max_days: 60,
  max_chain_branches: 2,
  outdated_score_threshold: 5,
  cache_ttl_days: 60,
  good_site_cache_ttl_days: 90,
  httpx_concurrency: 25,
  httpx_timeout_sec: 6,
  ttfb_slow_ms: 2500,
  export_default_limit: 20,
};

test('normalizes Russian phones, legal prefixes, domains, and social handles', () => {
  assert.equal(normalizePhone('8 (343) 201-44-11'), '+73432014411');
  assert.equal(normalizePhone('912-602-88-19'), '+79126028819');
  assert.equal(normalizeName('ООО "Студия Кухни Мария"'), 'кухни мария');
  assert.equal(normalizeDomain('https://www.Taplink.cc/kuhni?utm=1'), 'taplink.cc');
  assert.equal(normalizeDomain('https://yandex.ru/maps/org/123'), 'yandex.ru/maps');
  assert.equal(normalizeSocialHandle({ telegram: 'https://t.me/Nord_Kuhni/' }), 'tg:nord_kuhni');
});

test('classifies pseudo-sites, legacy builders, and unknown empty sites without network calls', () => {
  assert.equal(classifyWebsiteUrl('', sampleConfig).websiteStatus, 'UNKNOWN');
  assert.equal(classifyWebsiteUrl('https://vk.com/ural_kuhni', sampleConfig).websiteStatus, 'SOCIAL_ONLY');
  assert.equal(classifyWebsiteUrl('https://taplink.cc/kuhni', sampleConfig).websiteStatus, 'LINK_AGGREGATOR_ONLY');
  assert.equal(classifyWebsiteUrl('https://avito.ru/ekb/mebel', sampleConfig).websiteStatus, 'MARKETPLACE_ONLY');
  assert.equal(classifyWebsiteUrl('http://vektor.tilda.ws', sampleConfig).websiteStatus, 'OUTDATED_WEBSITE');
  assert.equal(classifyWebsiteUrl('https://berezka-ekb.ru', sampleConfig).websiteStatus, 'UNKNOWN');
});

test('dedup keys exclude shared pseudo-site domains so different businesses do not collide', () => {
  const keys = buildDedupKeys({
    source: 'twogis',
    sourceId: '123',
    normalizedPhone: '+73432014411',
    domain: 'vk.com',
    socialHandle: 'vk:studio1',
    websiteStatus: 'SOCIAL_ONLY',
  });
  assert.equal(keys.some((k) => k.keyType === 'domain'), false);
  assert.equal(keys.some((k) => k.keyType === 'social_handle'), true);
});

test('prefilter rejects chains (>2 branches) and assigns 90-day TTL for GOOD_WEBSITE', () => {
  const refNow = new Date('2026-12-03T12:00:00Z');
  const chainDecision = evaluatePrefilterDecision(
    {
      website_status: 'SOCIAL_ONLY',
      domain: 'vk.com',
      telegram: '@chain',
      whatsapp: null,
      vk_url: null,
      instagram_url: null,
      social_handle: 'tg:chain',
      rating: 4.8,
      reviews_count: 45,
      branch_count: 3,
      first_review_date: '2025-05-01',
      last_review_date: '2026-11-28',
    },
    sampleThresholds,
    refNow
  );
  assert.equal(chainDecision.status, 'SKIP_CHAIN');

  const goodSiteDecision = evaluatePrefilterDecision(
    {
      website_status: 'GOOD_WEBSITE',
      domain: 'premium-ekb.ru',
      telegram: '@prem',
      whatsapp: null,
      vk_url: null,
      instagram_url: null,
      social_handle: 'tg:prem',
      rating: 4.9,
      reviews_count: 80,
      branch_count: 1,
      first_review_date: '2025-01-01',
      last_review_date: '2026-11-29',
    },
    sampleThresholds,
    refNow
  );
  assert.equal(goodSiteDecision.status, 'SKIP_GOOD_SITE');
  assert.equal(goodSiteDecision.ttlDays, 90);

  const newBizDecision = evaluatePrefilterDecision(
    {
      website_status: 'UNKNOWN',
      domain: null,
      telegram: '@nord_ekb',
      whatsapp: null,
      vk_url: null,
      instagram_url: null,
      social_handle: 'tg:nord_ekb',
      rating: 5.0,
      reviews_count: 8,
      branch_count: 1,
      first_review_date: '2026-11-01',
      last_review_date: '2026-11-30',
    },
    sampleThresholds,
    refNow
  );
  assert.equal(newBizDecision.status, 'PASSED');
  assert.equal(newBizDecision.segment, 'NEW_BUSINESS');
});

test('blocks unsafe URL schemes for external link rendering', () => {
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), null);
  assert.equal(isSafeExternalUrl('data:text/html,<b>x</b>'), null);
  assert.equal(isSafeExternalUrl('https://taplink.cc/kuhni'), 'https://taplink.cc/kuhni');
});
```


## `src/lib/leadLogic.ts`

```typescript
import type {
  LeadGenConfig,
  PipelineStatus,
  SegmentType,
  WebsiteStatus,
} from '../types/leadgen';

const LEGAL_PREFIX_RE =
  /(?:^|\s)(ооо|ип|ао|зао|пао|оао|тд|торговый дом|студия|салон|фабрика|компания|магазин|мастерская)(?=\s|$)/gi;
const NON_ALNUM_RE = /[^a-zа-яё0-9]+/gi;

export const VALID_PIPELINE_STATUSES: readonly PipelineStatus[] = [
  'NEW',
  'PASSED',
  'SKIP_GOOD_SITE',
  'SKIP_DEAD',
  'SKIP_CHAIN',
  'SKIP_NO_CONTACT',
  'SENT',
];

export const VALID_WEBSITE_STATUSES: readonly WebsiteStatus[] = [
  'NO_WEBSITE_CONFIRMED',
  'SOCIAL_ONLY',
  'LINK_AGGREGATOR_ONLY',
  'MARKETPLACE_ONLY',
  'BROKEN_WEBSITE',
  'OUTDATED_WEBSITE',
  'GOOD_WEBSITE',
  'UNKNOWN',
  'TECH_HTTP_403',
  'TECH_CAPTCHA',
  'TECH_TIMEOUT',
  'TECH_ACCESS_ERROR',
];

export function normalizePhone(raw?: string | null): string | null {
  if (!raw) return null;
  let digits = raw.replace(/\D+/g, '');
  if (!digits) return null;
  if (digits.length === 11 && digits.startsWith('8')) {
    digits = '7' + digits.slice(1);
  } else if (digits.length === 10 && ['3', '4', '8', '9'].includes(digits[0])) {
    digits = '7' + digits;
  }
  if (digits.length === 11 && digits.startsWith('7')) {
    return `+${digits}`;
  }
  if (digits.length >= 7 && digits.length <= 15) {
    return `+${digits}`;
  }
  return null;
}

export function normalizeName(raw?: string | null): string {
  if (!raw) return '';
  let cleaned = raw.toLowerCase().replace(/ё/g, 'е');
  cleaned = cleaned.replace(NON_ALNUM_RE, ' ');
  cleaned = cleaned.replace(LEGAL_PREFIX_RE, ' ');
  return cleaned.replace(/\s+/g, ' ').trim();
}

export function normalizeDomain(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  let val = rawUrl.trim();
  if (!val) return null;
  if (!val.includes('://')) {
    val = `https://${val}`;
  }
  try {
    const parsed = new URL(val);
    let host = (parsed.hostname || '').toLowerCase().replace(/^\.+|\.+$/g, '');
    if (!host || !host.includes('.')) return null;
    if (host.startsWith('www.')) host = host.slice(4);
    const pathClean = parsed.pathname.replace(/^\/+|\/+$/g, '');
    if (host === 'yandex.ru' && pathClean.startsWith('maps')) {
      return 'yandex.ru/maps';
    }
    return host;
  } catch {
    return null;
  }
}

export function normalizeSocialHandle(input: {
  telegram?: string | null;
  whatsapp?: string | null;
  vk_url?: string | null;
  instagram_url?: string | null;
  website_raw?: string | null;
}): string | null {
  if (input.telegram?.trim()) {
    const handle = input.telegram
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\/(www\.)?(t\.me|telegram\.me)\//, '')
      .replace(/^[@/]+|\/+$/g, '')
      .split('?')[0]
      .split('/')[0];
    if (handle) return `tg:${handle}`;
  }

  if (input.whatsapp?.trim()) {
    const phone = normalizePhone(input.whatsapp);
    if (phone) return `wa:${phone}`;
    const handle = input.whatsapp
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\/(www\.)?(wa\.me|api\.whatsapp\.com)\//, '')
      .replace(/^\/+|\/+$/g, '')
      .split('?')[0];
    if (handle) return `wa:${handle}`;
  }

  if (input.vk_url?.trim()) {
    const handle = input.vk_url
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\/(www\.)?(vk\.com|vk\.ru)\//, '')
      .replace(/^\/+|\/+$/g, '')
      .split('?')[0]
      .split('/')[0];
    if (handle) return `vk:${handle}`;
  }

  if (input.instagram_url?.trim()) {
    const handle = input.instagram_url
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\/(www\.)?instagram\.com\//, '')
      .replace(/^[@/]+|\/+$/g, '')
      .split('?')[0]
      .split('/')[0];
    if (handle) return `ig:${handle}`;
  }

  if (input.website_raw?.trim()) {
    const dom = normalizeDomain(input.website_raw);
    if (dom === 'vk.com' || dom === 'vk.ru') {
      return normalizeSocialHandle({ vk_url: input.website_raw });
    }
    if (dom === 't.me' || dom === 'telegram.me') {
      return normalizeSocialHandle({ telegram: input.website_raw });
    }
    if (dom === 'wa.me' || dom === 'api.whatsapp.com') {
      return normalizeSocialHandle({ whatsapp: input.website_raw });
    }
    if (dom === 'instagram.com') {
      return normalizeSocialHandle({ instagram_url: input.website_raw });
    }
  }

  return null;
}

function matchesDomainList(domain: string, patterns: string[] = []): boolean {
  for (const rawPattern of patterns) {
    const p = rawPattern.toLowerCase().trim();
    if (!p) continue;
    if (p.includes('/')) {
      if (domain === p || domain.startsWith(`${p}/`)) return true;
    } else if (domain === p || domain.endsWith(`.${p}`)) {
      return true;
    }
  }
  return false;
}

export function classifyWebsiteUrl(
  rawUrl: string | null | undefined,
  config: Pick<LeadGenConfig, 'pseudo_sites' | 'outdated_builders'>
): { websiteStatus: WebsiteStatus; signal: string | null } {
  const domain = normalizeDomain(rawUrl);
  if (!domain) {
    return { websiteStatus: 'UNKNOWN', signal: null };
  }

  if (matchesDomainList(domain, config.pseudo_sites.social)) {
    return { websiteStatus: 'SOCIAL_ONLY', signal: `social:${domain}` };
  }
  if (matchesDomainList(domain, config.pseudo_sites.link_aggregator)) {
    return { websiteStatus: 'LINK_AGGREGATOR_ONLY', signal: `aggregator:${domain}` };
  }
  if (matchesDomainList(domain, config.pseudo_sites.marketplace_or_booking)) {
    return { websiteStatus: 'MARKETPLACE_ONLY', signal: `marketplace:${domain}` };
  }
  if (matchesDomainList(domain, config.outdated_builders.domains)) {
    return { websiteStatus: 'OUTDATED_WEBSITE', signal: `builder_subdomain:${domain}` };
  }
  return { websiteStatus: 'UNKNOWN', signal: `own_domain:${domain}` };
}

export function buildDedupKeys(params: {
  source: string;
  sourceId?: string | null;
  normalizedPhone?: string | null;
  domain?: string | null;
  socialHandle?: string | null;
  websiteStatus: WebsiteStatus;
}): Array<{ keyType: string; cacheKey: string }> {
  const keys: Array<{ keyType: string; cacheKey: string }> = [];
  if (params.sourceId?.trim()) {
    keys.push({
      keyType: 'source_id',
      cacheKey: `src:${params.source.toLowerCase()}:${params.sourceId.trim()}`,
    });
  }
  if (params.normalizedPhone) {
    keys.push({
      keyType: 'phone',
      cacheKey: `phone:${params.normalizedPhone}`,
    });
  }
  if (
    params.domain &&
    !['SOCIAL_ONLY', 'LINK_AGGREGATOR_ONLY', 'MARKETPLACE_ONLY'].includes(params.websiteStatus)
  ) {
    keys.push({
      keyType: 'domain',
      cacheKey: `domain:${params.domain}`,
    });
  }
  if (params.socialHandle) {
    keys.push({
      keyType: 'social_handle',
      cacheKey: `social:${params.socialHandle}`,
    });
  }
  return keys;
}

export function parseDateDaysAgo(dateStr: string | null | undefined, now: Date): number | null {
  if (!dateStr?.trim()) return null;
  const normalized = dateStr.trim().length === 10 ? `${dateStr.trim()}T00:00:00Z` : dateStr.trim();
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return null;
  return Math.floor((now.getTime() - parsed.getTime()) / (1000 * 60 * 60 * 24));
}

export function evaluatePrefilterDecision(
  lead: {
    website_status: WebsiteStatus;
    domain: string | null;
    telegram: string | null;
    whatsapp: string | null;
    vk_url: string | null;
    instagram_url: string | null;
    social_handle: string | null;
    rating: number | null;
    reviews_count: number;
    branch_count: number;
    first_review_date: string | null;
    last_review_date: string | null;
  },
  thresholds: LeadGenConfig['thresholds'],
  now: Date = new Date()
): {
  status: PipelineStatus;
  skipReason: string | null;
  segment: SegmentType;
  trigger: string;
  ttlDays: number;
} {
  const hasContact = Boolean(
    lead.telegram || lead.whatsapp || lead.vk_url || lead.instagram_url || lead.social_handle
  );
  const daysSinceFirst = parseDateDaysAgo(lead.first_review_date, now);
  const daysSinceLast = parseDateDaysAgo(lead.last_review_date, now);

  const isNewBusiness =
    lead.reviews_count >= thresholds.new_business_min_reviews &&
    lead.reviews_count <= thresholds.new_business_max_reviews &&
    daysSinceFirst !== null &&
    daysSinceFirst <= thresholds.new_business_first_review_max_days;

  if (lead.branch_count > thresholds.max_chain_branches) {
    return {
      status: 'SKIP_CHAIN',
      skipReason: `chain_branches:${lead.branch_count}>${thresholds.max_chain_branches}`,
      segment: null,
      trigger: `Сеть (${lead.branch_count} филиала в городе)`,
      ttlDays: thresholds.cache_ttl_days,
    };
  }
  if (lead.website_status === 'GOOD_WEBSITE') {
    return {
      status: 'SKIP_GOOD_SITE',
      skipReason: 'good_website_confirmed',
      segment: null,
      trigger: 'Полноценный сайт подтверждён (кэш-игнор 90 дн.)',
      ttlDays: thresholds.good_site_cache_ttl_days,
    };
  }
  if (!hasContact) {
    return {
      status: 'SKIP_NO_CONTACT',
      skipReason: 'no_direct_messenger_or_social',
      segment: null,
      trigger: 'Нет прямого мессенджера или соцсети',
      ttlDays: thresholds.cache_ttl_days,
    };
  }
  if (lead.rating !== null && lead.rating < thresholds.min_rating) {
    return {
      status: 'SKIP_DEAD',
      skipReason: `low_rating:${lead.rating}<${thresholds.min_rating}`,
      segment: null,
      trigger: `Низкий рейтинг (${lead.rating})`,
      ttlDays: thresholds.cache_ttl_days,
    };
  }
  if (lead.reviews_count > thresholds.max_reviews) {
    return {
      status: 'SKIP_CHAIN',
      skipReason: `too_many_reviews:${lead.reviews_count}>${thresholds.max_reviews}`,
      segment: null,
      trigger: `Слишком крупный бизнес (${lead.reviews_count} отз.)`,
      ttlDays: thresholds.cache_ttl_days,
    };
  }
  if (daysSinceLast !== null && daysSinceLast > thresholds.active_last_review_max_days) {
    return {
      status: 'SKIP_DEAD',
      skipReason: `stale_reviews:${daysSinceLast}d>${thresholds.active_last_review_max_days}d`,
      segment: null,
      trigger: `Нет свежих отзывов (${daysSinceLast} дн.)`,
      ttlDays: thresholds.cache_ttl_days,
    };
  }
  if (!isNewBusiness && lead.reviews_count < thresholds.min_reviews) {
    return {
      status: 'SKIP_DEAD',
      skipReason: `too_few_reviews:${lead.reviews_count}<${thresholds.min_reviews}`,
      segment: null,
      trigger: `Мало отзывов (${lead.reviews_count})`,
      ttlDays: thresholds.cache_ttl_days,
    };
  }

  if (
    isNewBusiness &&
    ['UNKNOWN', 'NO_WEBSITE_CONFIRMED', 'SOCIAL_ONLY', 'LINK_AGGREGATOR_ONLY', 'MARKETPLACE_ONLY'].includes(
      lead.website_status
    )
  ) {
    return {
      status: 'PASSED',
      skipReason: null,
      segment: 'NEW_BUSINESS',
      trigger: `Новый бизнес (${lead.reviews_count} отз., первый ${daysSinceFirst} дн. назад), сайт: ${lead.website_status}`,
      ttlDays: thresholds.cache_ttl_days,
    };
  }
  if (lead.website_status === 'OUTDATED_WEBSITE' || lead.website_status === 'BROKEN_WEBSITE') {
    return {
      status: 'PASSED',
      skipReason: null,
      segment: 'OUTDATED_SITE',
      trigger: `Признак устаревшего/битого сайта (${lead.domain ?? lead.website_status})`,
      ttlDays: thresholds.cache_ttl_days,
    };
  }
  if (
    ['NO_WEBSITE_CONFIRMED', 'SOCIAL_ONLY', 'LINK_AGGREGATOR_ONLY', 'MARKETPLACE_ONLY'].includes(
      lead.website_status
    )
  ) {
    return {
      status: 'PASSED',
      skipReason: null,
      segment: 'NO_SITE_SOCIALS',
      trigger: `Без собственного сайта (${lead.website_status}), активные отзывы и прямой контакт`,
      ttlDays: thresholds.cache_ttl_days,
    };
  }
  return {
    status: 'PASSED',
    skipReason: null,
    segment: 'OUTDATED_SITE',
    trigger: `Собственный домен ${lead.domain ?? 'не указан'} — очередь на аудит (Этап 3)`,
    ttlDays: thresholds.cache_ttl_days,
  };
}

export function isSafeExternalUrl(raw?: string | null): string | null {
  if (!raw?.trim()) return null;
  let candidate = raw.trim();
  if (!candidate.includes('://')) {
    candidate = `https://${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export const PIPELINE_STATUS_LABELS: Record<PipelineStatus, string> = {
  NEW: 'Новый',
  PASSED: 'Прошёл отбор',
  SKIP_GOOD_SITE: 'Отсев: хороший сайт',
  SKIP_DEAD: 'Отсев: неактивен',
  SKIP_CHAIN: 'Отсев: сеть',
  SKIP_NO_CONTACT: 'Отсев: нет контакта',
  SENT: 'Отправлен',
};

export const WEBSITE_STATUS_LABELS: Record<WebsiteStatus, string> = {
  NO_WEBSITE_CONFIRMED: 'Нет сайта (подтв.)',
  SOCIAL_ONLY: 'Только соцсети',
  LINK_AGGREGATOR_ONLY: 'Только Taplink/агрегатор',
  MARKETPLACE_ONLY: 'Только маркетплейс',
  BROKEN_WEBSITE: 'Сайт не работает',
  OUTDATED_WEBSITE: 'Устаревший сайт',
  GOOD_WEBSITE: 'Хороший сайт',
  UNKNOWN: 'Требует проверки',
  TECH_HTTP_403: 'Тех. ошибка 403',
  TECH_CAPTCHA: 'Тех. капча',
  TECH_TIMEOUT: 'Тех. таймаут',
  TECH_ACCESS_ERROR: 'Тех. ограничение',
};

export const SEGMENT_LABELS: Record<string, string> = {
  NO_SITE_SOCIALS: 'Сценарий A · Без сайта',
  OUTDATED_SITE: 'Сценарий B · Устаревший сайт',
  NEW_BUSINESS: 'Сценарий C · Новый бизнес',
  UNASSIGNED: 'Не сегментирован',
};
```


## `src/lib/leadScorer.test.ts`

```typescript
import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateLeadScore } from './leadScorer';
import type { LeadGenConfig } from '../types/leadgen';

const CFG: LeadGenConfig = {
  project: { name: 'test', db_path: 'leadgen/leads.db', default_export_path: 'leadgen/batch_ready.json' },
  pilot: { city: 'Екатеринбург', niche: 'Кухни на заказ' },
  cities: { wave_1: ['Екатеринбург', 'Челябинск'], wave_2: ['Уфа'] },
  niches: { priority_1: ['Кухни на заказ'], priority_2: ['Строительные компании'] },
  thresholds: {
    min_rating: 4.2,
    min_reviews: 5,
    max_reviews: 150,
    new_business_min_reviews: 1,
    new_business_max_reviews: 15,
    new_business_first_review_max_days: 90,
    active_last_review_max_days: 60,
    max_chain_branches: 2,
    outdated_score_threshold: 5,
    cache_ttl_days: 60,
    good_site_cache_ttl_days: 90,
    httpx_concurrency: 25,
    httpx_timeout_sec: 6,
    ttfb_slow_ms: 2500,
    export_default_limit: 20,
  },
  limits: {
    per_city_niche_collect: 200,
    playwright_verify_top_n: 40,
    web_recheck_top_n: 40,
  },
  pseudo_sites: {
    social: ['vk.com', 't.me'],
    link_aggregator: ['taplink.cc'],
    marketplace_or_booking: ['avito.ru'],
  },
  outdated_builders: {
    domains: ['tilda.ws', 'ucoz.ru'],
    html_signatures: ['tilda.ws', 'ucoz'],
  },
};

test('scores hot outdated-site lead with Telegram at 20/20 Tier A', () => {
  const now = new Date('2026-12-03T12:00:00Z');
  const res = calculateLeadScore(
    {
      name: 'Салон Кухни Идеал',
      city: 'Екатеринбург',
      niche: 'Кухни на заказ',
      segment: 'OUTDATED_SITE',
      website_status: 'BROKEN_WEBSITE',
      domain: 'ideal-ekb.tilda.ws',
      telegram: '@ideal_ekb',
      rating: 4.7,
      reviews_count: 19,
      last_review_date: '2026-11-20',
      branch_count: 1,
    },
    CFG,
    { http_status: 404 },
    now
  );

  assert.equal(res.total, 20);
  assert.equal(res.tier, 'A');
  assert.equal(res.recommended_channel, 'telegram');
  assert.ok(res.outreach_hook.includes('HTTP 404'));
});

test('ranks confirmed outdated/no-site leads above TECH_* errors and keeps score within 0..20', () => {
  const now = new Date('2026-12-03T12:00:00Z');
  const base = {
    city: 'Екатеринбург',
    niche: 'Кухни на заказ',
    whatsapp: '+79221107730',
    rating: 4.5,
    reviews_count: 47,
    last_review_date: '2026-11-18',
    branch_count: 1,
  };
  const outdated = calculateLeadScore(
    { ...base, website_status: 'OUTDATED_WEBSITE', segment: 'OUTDATED_SITE' },
    CFG,
    null,
    now
  );
  const tech403 = calculateLeadScore(
    { ...base, website_status: 'TECH_HTTP_403', segment: 'OUTDATED_SITE', domain: 'skandi.blizko.ru' },
    CFG,
    null,
    now
  );
  const good = calculateLeadScore(
    { ...base, website_status: 'GOOD_WEBSITE', segment: null },
    CFG,
    null,
    now
  );

  assert.ok(outdated.total > tech403.total);
  assert.equal(good.website_trigger, 0);
  assert.ok(outdated.total <= 20 && good.total >= 0);
  assert.ok(tech403.outreach_hook.includes('TECH_HTTP_403'));
});
```


## `src/lib/leadScorer.ts`

```typescript
import { assessBusinessFreshness } from './siteAuditor';
import type {
  LeadGenConfig,
  LeadRecord,
  LeadTier,
  ScoreBreakdown,
  SiteAuditRecord,
} from '../types/leadgen';

function pickRecommendedChannel(lead: Partial<LeadRecord>): {
  channel: string;
  points: number;
  reason: string;
} {
  if (lead.telegram) return { channel: 'telegram', points: 5, reason: 'прямой Telegram (+5)' };
  if (lead.whatsapp) return { channel: 'whatsapp', points: 4, reason: 'прямой WhatsApp (+4)' };
  if (lead.vk_url) return { channel: 'vk', points: 3, reason: 'открытая группа VK (+3)' };
  if (lead.instagram_url || lead.social_handle) {
    return { channel: 'social', points: 3, reason: 'прямая соцсеть (+3)' };
  }
  if (lead.normalized_phone) return { channel: 'phone', points: 1, reason: 'только телефон (+1)' };
  return { channel: 'none', points: 0, reason: 'нет прямого контакта (0)' };
}

function getNicheCityPoints(
  city: string,
  niche: string,
  config: LeadGenConfig
): { points: number; reasons: string[] } {
  let points = 0;
  const reasons: string[] = [];

  const p1 = new Set((config.niches.priority_1 ?? []).map((x) => x.toLowerCase().trim()));
  const p2 = new Set((config.niches.priority_2 ?? []).map((x) => x.toLowerCase().trim()));
  const nLow = (niche || '').toLowerCase().trim();
  if (p1.has(nLow)) {
    points += 2;
    reasons.push('ниша приоритет 1 (+2)');
  } else if (p2.has(nLow)) {
    points += 1;
    reasons.push('ниша приоритет 2 (+1)');
  }

  const waveCities = new Set(
    [...(config.cities.wave_1 ?? []), ...(config.cities.wave_2 ?? [])].map((x) =>
      x.toLowerCase().trim()
    )
  );
  if (waveCities.has((city || '').toLowerCase().trim())) {
    points += 1;
    reasons.push('город волны 1–2 (+1)');
  }

  return { points, reasons };
}

function buildOutreachHook(
  lead: Partial<LeadRecord>,
  audit?: Partial<SiteAuditRecord> | null
): string {
  const ws = String(lead.website_status || 'UNKNOWN');
  const domain = lead.domain || lead.website_raw || '';
  const reviews = Number(lead.reviews_count ?? 0);
  const ratingStr =
    lead.rating !== null && lead.rating !== undefined
      ? `${Number(lead.rating).toFixed(1)}★`
      : 'активная карточка';

  if (ws === 'BROKEN_WEBSITE') {
    const codeHint = audit?.http_status
      ? `отдаёт HTTP ${audit.http_status}`
      : 'не открывается корректно';
    return `Сайт ${domain || 'компании'} ${codeHint} — при рейтинге ${ratingStr} (${reviews} отз.) часть обращений теряется до заявки.`;
  }
  if (ws === 'OUTDATED_WEBSITE') {
    const cmsHint = audit?.cms_or_builder ? ` на ${audit.cms_or_builder}` : '';
    return `Текущий сайт ${domain}${cmsHint} устарел и теряет мобильный трафик при живом спросе (${ratingStr}, ${reviews} отз.).`;
  }
  if (lead.segment === 'NEW_BUSINESS') {
    return `Недавно открылись (${reviews} отз., ${ratingStr}) и пока без полноценного сайта — можно быстро забрать локальный поиск.`;
  }
  if (
    ws === 'NO_WEBSITE_CONFIRMED' ||
    ws === 'SOCIAL_ONLY' ||
    ws === 'LINK_AGGREGATOR_ONLY' ||
    ws === 'MARKETPLACE_ONLY'
  ) {
    return `Высокий рейтинг ${ratingStr} (${reviews} отз.), но заявки идут только через соцсети/карты без собственного сайта с каталогом и расчётом.`;
  }
  if (ws.startsWith('TECH_')) {
    return `Сайт ${domain} ограничил автопроверку (${ws}) — проверить вручную перед отправкой.`;
  }
  return (
    lead.trigger_summary ||
    `Локальный бизнес (${ratingStr}, ${reviews} отз.) — проверить актуальность сайта.`
  );
}

export function calculateLeadScore(
  lead: Partial<LeadRecord>,
  config: LeadGenConfig,
  latestAudit?: Partial<SiteAuditRecord> | null,
  now: Date = new Date()
): ScoreBreakdown {
  const reasons: string[] = [];
  const ws = String(lead.website_status || 'UNKNOWN');
  const segment = lead.segment ?? null;
  const freshness = assessBusinessFreshness(
    {
      first_review_date: lead.first_review_date,
      last_review_date: lead.last_review_date,
      reviews_count: lead.reviews_count,
    },
    config.thresholds,
    now
  );

  // 1. Сила триггера сайта / сегмента (0–6)
  let websiteTrigger = 0;
  if (ws === 'OUTDATED_WEBSITE' || ws === 'BROKEN_WEBSITE') {
    websiteTrigger = 6;
    reasons.push(`подтверждённый устаревший/битый сайт (${ws}, +6)`);
  } else if (
    ws === 'NO_WEBSITE_CONFIRMED' ||
    ws === 'SOCIAL_ONLY' ||
    ws === 'LINK_AGGREGATOR_ONLY' ||
    ws === 'MARKETPLACE_ONLY'
  ) {
    if (segment === 'NEW_BUSINESS' || freshness.isNewBusiness) {
      websiteTrigger = 5;
      reasons.push(`новый бизнес без сайта (${ws}, +5)`);
    } else {
      websiteTrigger = 4;
      reasons.push(`активный бизнес без сайта (${ws}, +4)`);
    }
  } else if (ws === 'GOOD_WEBSITE') {
    websiteTrigger = 0;
    reasons.push('современный сайт (0)');
  } else if (ws.startsWith('TECH_')) {
    websiteTrigger = 2;
    reasons.push(`тех. ограничение проверки (${ws}, +2)`);
  } else {
    websiteTrigger = segment === 'NEW_BUSINESS' || freshness.isNewBusiness ? 3 : 2;
    reasons.push(`статус сайта ${ws} (+${websiteTrigger})`);
  }

  // 2. Прямой канал связи (0–5)
  const chan = pickRecommendedChannel(lead);
  reasons.push(chan.reason);

  // 3. Платёжеспособность и свежесть отзывов (0–4)
  let reviewsFreshness = 0;
  if (lead.rating !== null && lead.rating !== undefined) {
    const rVal = Number(lead.rating);
    if (rVal >= 4.6) {
      reviewsFreshness += 2;
      reasons.push(`высокий рейтинг ${rVal.toFixed(1)} (+2)`);
    } else if (rVal >= config.thresholds.min_rating) {
      reviewsFreshness += 1;
      reasons.push(`рейтинг ${rVal.toFixed(1)} (+1)`);
    }
  }

  let daysSinceLast: number | null = null;
  if (lead.last_review_date) {
    const raw = lead.last_review_date;
    const t = Date.parse(raw.length === 10 ? `${raw}T00:00:00Z` : raw);
    if (!Number.isNaN(t)) {
      daysSinceLast = Math.max(0, Math.floor((now.getTime() - t) / 86400_000));
    }
  }
  if (daysSinceLast !== null && daysSinceLast <= 30) {
    reviewsFreshness += 2;
    reasons.push(`свежий отзыв ${daysSinceLast} дн. назад (+2)`);
  } else if (freshness.isActiveBusiness || freshness.isNewBusiness) {
    reviewsFreshness += 1;
    reasons.push('активные отзывы за 60–90 дн. (+1)');
  }

  // 4. Приоритет ниши и волны города (0–3)
  const nc = getNicheCityPoints(lead.city || '', lead.niche || '', config);
  reasons.push(...nc.reasons);

  // 5. Оптимальный размер локального бизнеса (0–2)
  let localScale = 0;
  const branches = Number(lead.branch_count ?? 1);
  const reviewsCount = Number(lead.reviews_count ?? 0);
  if (branches === 1) {
    localScale += 1;
    reasons.push('1 точка / прямой ЛПР (+1)');
  }
  if (
    (reviewsCount >= 10 && reviewsCount <= 100) ||
    ((segment === 'NEW_BUSINESS' || freshness.isNewBusiness) &&
      reviewsCount >= 3 &&
      reviewsCount <= 15)
  ) {
    localScale += 1;
    reasons.push(`оптимальный объём отзывов (${reviewsCount}, +1)`);
  }

  const total = Math.max(
    0,
    Math.min(20, websiteTrigger + chan.points + reviewsFreshness + nc.points + localScale)
  );
  const tier: LeadTier = total >= 15 ? 'A' : total >= 11 ? 'B' : 'C';

  return {
    website_trigger: websiteTrigger,
    direct_channel: chan.points,
    reviews_freshness: reviewsFreshness,
    niche_city_priority: nc.points,
    local_scale: localScale,
    total,
    tier,
    recommended_channel: chan.channel,
    outreach_hook: buildOutreachHook(lead, latestAudit),
    reasons,
  };
}

export const CHANNEL_LABELS: Record<string, string> = {
  telegram: 'Telegram',
  whatsapp: 'WhatsApp',
  vk: 'ВКонтакте',
  instagram: 'Instagram',
  social: 'Соцсеть',
  phone: 'Телефон',
  none: 'Нет канала',
};
```


## `src/lib/siteAuditor.test.ts`

```typescript
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assessBusinessFreshness,
  evaluateOutdatedAudit,
  isPrivateIpAddress,
  isSafeHttpUrl,
} from './siteAuditor';
import type { LeadGenConfig } from '../types/leadgen';

const TEST_CONFIG: LeadGenConfig = {
  project: { name: 'test', db_path: 'leadgen/leads.db', default_export_path: 'leadgen/batch_ready.json' },
  pilot: { city: 'Екатеринбург', niche: 'Кухни на заказ' },
  cities: { wave_1_pilot: ['Екатеринбург'] },
  niches: { priority_1: ['Кухни на заказ'] },
  thresholds: {
    min_rating: 4.2,
    min_reviews: 5,
    max_reviews: 150,
    new_business_min_reviews: 1,
    new_business_max_reviews: 15,
    new_business_first_review_max_days: 180,
    active_last_review_max_days: 60,
    max_chain_branches: 2,
    outdated_score_threshold: 5,
    cache_ttl_days: 60,
    good_site_cache_ttl_days: 90,
    httpx_concurrency: 25,
    httpx_timeout_sec: 6,
    ttfb_slow_ms: 2500,
    export_default_limit: 20,
  },
  limits: {
    per_city_niche_collect: 200,
    playwright_verify_top_n: 30,
    web_recheck_top_n: 20,
  },
  pseudo_sites: {
    social: ['vk.com', 't.me'],
    link_aggregator: ['taplink.cc'],
    marketplace_or_booking: ['avito.ru'],
  },
  outdated_builders: {
    domains: ['tilda.ws', 'ucoz.ru', 'wixsite.com', 'blizko.ru'],
    html_signatures: ['ucoz', 'nethouse', 'wixsite.com', 'tilda.ws'],
  },
};

test('SSRF guard blocks localhost, metadata IP, private RFC1918 and non-http schemes', () => {
  assert.equal(isPrivateIpAddress('127.0.0.1'), true);
  assert.equal(isPrivateIpAddress('169.254.169.254'), true);
  assert.equal(isPrivateIpAddress('10.0.0.12'), true);
  assert.equal(isPrivateIpAddress('192.168.1.5'), true);
  assert.equal(isPrivateIpAddress('::1'), true);
  assert.equal(isPrivateIpAddress('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateIpAddress('77.88.55.88'), false);

  assert.equal(isSafeHttpUrl('http://localhost:3000/api').safe, false);
  assert.equal(isSafeHttpUrl('http://169.254.169.254/latest/meta-data/').safe, false);
  assert.equal(isSafeHttpUrl('file:///etc/passwd').safe, false);
  assert.equal(isSafeHttpUrl('javascript:alert(1)').safe, false);
  assert.equal(isSafeHttpUrl('https://kuhni-ekb.ru').safe, true);
});

test('weak single signal does not trigger OUTDATED_WEBSITE while multi-signal >= 5 does', () => {
  const singleWeak = evaluateOutdatedAudit(
    {
      url: 'https://good-kitchen.ru',
      html: '<html><head><meta name="viewport" content="width=device-width"></head><body><footer>© 2022</footer></body></html>',
      http_status: 200,
      has_https: true,
      ssl_valid: true,
      ttfb_ms: 420,
      is_active_business: true,
    },
    TEST_CONFIG
  );
  assert.equal(singleWeak.outdated_score, 2);
  assert.equal(singleWeak.website_status, 'GOOD_WEBSITE');
  assert.equal(singleWeak.pipeline_status, 'SKIP_GOOD_SITE');
  assert.equal(singleWeak.cache_ttl_days, 90);

  const multiSignal = evaluateOutdatedAudit(
    {
      url: 'http://studio-ekb.tilda.ws',
      html: '<html><head><title>Кухни</title></head><body><footer>© 2020</footer></body></html>',
      http_status: 200,
      has_https: false,
      ssl_valid: false,
      ttfb_ms: 3100,
      is_active_business: true,
    },
    TEST_CONFIG
  );
  assert.equal(multiSignal.outdated_score, 14);
  assert.equal(multiSignal.website_status, 'OUTDATED_WEBSITE');
  assert.equal(multiSignal.pipeline_status, 'PASSED');
  assert.equal(multiSignal.segment, 'OUTDATED_SITE');
});

test('separates TECH_HTTP_403, TECH_CAPTCHA and TECH_TIMEOUT from BROKEN_WEBSITE', () => {
  const forbidden = evaluateOutdatedAudit(
    {
      url: 'https://protected.ru',
      html: 'Access Denied',
      http_status: 403,
      has_https: true,
      ssl_valid: true,
      ttfb_ms: 180,
      is_active_business: true,
    },
    TEST_CONFIG
  );
  assert.equal(forbidden.website_status, 'TECH_HTTP_403');
  assert.equal(forbidden.pipeline_status, 'NEW');

  const captcha = evaluateOutdatedAudit(
    {
      url: 'https://captcha-site.ru',
      html: '<html><body>Yandex SmartCaptcha — подтвердите, что вы не робот</body></html>',
      http_status: 200,
      has_https: true,
      ssl_valid: true,
      ttfb_ms: 300,
      is_active_business: true,
    },
    TEST_CONFIG
  );
  assert.equal(captcha.website_status, 'TECH_CAPTCHA');
  assert.equal(captcha.pipeline_status, 'NEW');

  const broken404 = evaluateOutdatedAudit(
    {
      url: 'https://dead-site.ru',
      html: '<h1>404 Not Found</h1>',
      http_status: 404,
      has_https: true,
      ssl_valid: true,
      ttfb_ms: 210,
      is_active_business: true,
    },
    TEST_CONFIG
  );
  assert.equal(broken404.website_status, 'BROKEN_WEBSITE');
  assert.equal(broken404.pipeline_status, 'PASSED');
  assert.equal(broken404.segment, 'OUTDATED_SITE');
});

test('freshness detects NEW_BUSINESS when first review is within 180 days and count 1..15', () => {
  const now = new Date('2026-12-03T12:00:00Z');
  const fresh = assessBusinessFreshness(
    {
      first_review_date: '2026-10-01',
      last_review_date: '2026-11-28',
      reviews_count: 7,
    },
    TEST_CONFIG.thresholds,
    now
  );
  assert.equal(fresh.isNewBusiness, true);
  assert.equal(fresh.isActiveBusiness, true);
});
```


## `src/lib/siteAuditor.ts`

```typescript
import { normalizeDomain } from './leadLogic';
import type {
  AuditAnalyzeInput,
  AuditAnalyzeResult,
  LeadGenConfig,
  PipelineStatus,
  SegmentType,
  WebsiteStatus,
} from '../types/leadgen';

const VIEWPORT_RE = /<meta[^>]+name\s*=\s*['"]?viewport['"]?/i;
const COPYRIGHT_RE = /(?:©|&copy;|copyright)\s*(?:20\d{2}\s*[-–—]\s*)?(20\d{2})/gi;
const YEAR_FOOTER_RE = /<footer[\s\S]{0,4000}?(20[0-2]\d)/gi;

const CAPTCHA_WALL_MARKERS = [
  'yandex.ru/showcaptcha',
  'cf-browser-verification',
  'just a moment',
  'ddos-guard',
  'подтвердите, что вы не робот',
  'вы не робот',
];

const CAPTCHA_FORM_MARKERS = [
  'smartcaptcha',
  'recaptcha',
  'g-recaptcha',
  'hcaptcha',
];

function isCaptchaWall(html: string): boolean {
  if (!html) return false;
  const low = html.slice(0, 60000).toLowerCase();
  if (CAPTCHA_WALL_MARKERS.some((m) => low.includes(m))) return true;
  if (CAPTCHA_FORM_MARKERS.some((m) => low.includes(m))) {
    if (html.length < 25000) return true;
    if (
      html.length < 40000 &&
      !['<main', 'каталог', 'товар', 'цена', 'услуг'].some((tok) => low.includes(tok))
    ) {
      return true;
    }
  }
  return false;
}

const PARKED_MARKERS = [
  'срок регистрации домена истёк',
  'срок регистрации домена истек',
  'домен не продлён',
  'домен не продлен',
  'domain has expired',
  'domain is expired',
  'buy this domain',
  'парковочная страница',
  'reg.ru/domain/expired',
];

const CMS_SIGNATURES: Array<[string, string[]]> = [
  ['uCoz', ['ucoz', 'u-site']],
  ['Nethouse', ['nethouse']],
  ['Wix', ['wixsite.com', 'wix-warmup-data', 'x-wix-']],
  ['Tilda', ['tilda.ws', 'tildacdn', 't-records']],
  ['Blizko', ['blizko.ru']],
  ['Pulscen', ['pulscen.ru']],
  ['Tiu', ['tiu.ru']],
  ['Setup.ru', ['setup.ru']],
  ['Jimdo', ['jimdo']],
  ['Joomla (legacy)', ['joomla! 1.', 'joomla! 2.', 'joomla! 3.']],
  ['1C-Битрикс', ['bitrix/js', 'bitrix/templates', 'bx-core']],
  ['WordPress', ['wp-content', 'wp-includes']],
];

export function isPrivateIpAddress(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  if (!ip) return true;

  // IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1
  if (ip.startsWith('::ffff:')) {
    return isPrivateIpAddress(ip.slice(7));
  }

  // IPv6 private / loopback / link-local / unspecified
  if (ip.includes(':')) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // ULA fc00::/7
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
      return true; // fe80::/10 link-local
    }
    if (ip.startsWith('ff')) return true; // multicast
    return false;
  }

  const parts = ip.split('.');
  if (parts.length !== 4) return true;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;

  const [a, b] = nums;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

export function isSafeHttpUrl(rawUrl: string): { safe: boolean; normalized: string | null; reason: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { safe: false, normalized: null, reason: 'empty_url' };
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    const scheme = trimmed.split(':', 1)[0].toLowerCase();
    return { safe: false, normalized: null, reason: `unsupported_scheme:${scheme}` };
  }
  const candidate = trimmed.includes('://') ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { safe: false, normalized: null, reason: 'invalid_url' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { safe: false, normalized: null, reason: `unsupported_scheme:${parsed.protocol}` };
  }
  const host = parsed.hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host === 'localhost.localdomain' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return { safe: false, normalized: null, reason: 'blocked_local_host' };
  }

  const isIpLiteral = /^[\d.]+$/.test(host) || host.includes(':');
  if (isIpLiteral && isPrivateIpAddress(host)) {
    return { safe: false, normalized: null, reason: 'blocked_private_ip' };
  }

  return { safe: true, normalized: parsed.toString(), reason: 'ok' };
}

export function detectCmsOrBuilder(url: string, html: string): string | null {
  const haystack = `${url}\n${html.slice(0, 40000)}`.toLowerCase();
  for (const [label, markers] of CMS_SIGNATURES) {
    if (markers.some((m) => haystack.includes(m))) {
      return label;
    }
  }
  return null;
}

export function extractCopyrightYear(html: string): number | null {
  const tail = html.length > 30000 ? html.slice(-30000) : html;
  const years: number[] = [];

  for (const match of tail.matchAll(COPYRIGHT_RE)) {
    const yr = Number(match[1]);
    if (yr >= 2005 && yr <= 2030) years.push(yr);
  }
  if (!years.length) {
    for (const match of tail.matchAll(YEAR_FOOTER_RE)) {
      const yr = Number(match[1]);
      if (yr >= 2005 && yr <= 2030) years.push(yr);
    }
  }
  return years.length ? Math.max(...years) : null;
}

export function assessBusinessFreshness(
  input: {
    first_review_date?: string | null;
    last_review_date?: string | null;
    reviews_count?: number | null;
  },
  thresholds: LeadGenConfig['thresholds'],
  now: Date = new Date()
): { isNewBusiness: boolean; isActiveBusiness: boolean } {
  const reviewsCount = Math.max(0, Number(input.reviews_count ?? 0));
  const parseDays = (raw?: string | null): number | null => {
    if (!raw) return null;
    const t = Date.parse(raw.length === 10 ? `${raw}T00:00:00Z` : raw);
    if (Number.isNaN(t)) return null;
    return Math.max(0, Math.floor((now.getTime() - t) / 86400_000));
  };
  const firstDays = parseDays(input.first_review_date);
  const lastDays = parseDays(input.last_review_date);
  const isNewBusiness =
    reviewsCount >= thresholds.new_business_min_reviews &&
    reviewsCount <= thresholds.new_business_max_reviews &&
    firstDays !== null &&
    firstDays <= thresholds.new_business_first_review_max_days;
  const isActiveBusiness =
    lastDays !== null && lastDays <= thresholds.active_last_review_max_days;

  return { isNewBusiness, isActiveBusiness };
}

export function evaluateOutdatedAudit(
  input: AuditAnalyzeInput,
  config: LeadGenConfig,
  options?: { isNewBusiness?: boolean }
): AuditAnalyzeResult {
  const domain = normalizeDomain(input.url) || input.url.trim();
  const th = config.thresholds;
  const threshold = th.outdated_score_threshold ?? 5;
  const ttfbSlowMs = th.ttfb_slow_ms ?? 2500;
  const cacheTtl = th.cache_ttl_days ?? 60;
  const goodTtl = th.good_site_cache_ttl_days ?? 90;
  const html = input.html ?? '';
  const htmlLow = html.slice(0, 60000).toLowerCase();
  const isNewBusiness = Boolean(options?.isNewBusiness);

  const buildResult = (params: {
    website_status: WebsiteStatus;
    outdated_score: number;
    has_https: boolean;
    ssl_valid: boolean;
    has_viewport: boolean | null;
    copyright_year: number | null;
    cms_or_builder: string | null;
    has_catalog_hints: boolean;
    has_cta_hints: boolean;
    tech_error: string | null;
    reasons: string[];
  }): AuditAnalyzeResult => {
    let pipeline_status: PipelineStatus = 'PASSED';
    let segment: SegmentType = null;
    let trigger = '';
    let cache_ttl_days = cacheTtl;

    if (params.website_status === 'GOOD_WEBSITE') {
      pipeline_status = 'SKIP_GOOD_SITE';
      cache_ttl_days = goodTtl;
      trigger = `Хороший сайт (${domain}), кэш на ${goodTtl} дней`;
    } else if (params.website_status.startsWith('TECH_')) {
      pipeline_status = 'NEW';
      trigger = `Техническая ошибка проверки (${params.website_status}) — не считать отсутствием сайта`;
    } else if (
      params.website_status === 'OUTDATED_WEBSITE' ||
      params.website_status === 'BROKEN_WEBSITE'
    ) {
      pipeline_status = 'PASSED';
      segment = isNewBusiness ? 'NEW_BUSINESS' : 'OUTDATED_SITE';
      trigger =
        params.reasons.length > 0
          ? `Сайт ${domain}: ${params.reasons.slice(0, 3).join('; ')}`
          : `Устаревший/битый сайт ${domain} (score=${params.outdated_score}/${threshold})`;
    } else {
      pipeline_status = 'PASSED';
      segment = isNewBusiness ? 'NEW_BUSINESS' : 'NO_SITE_SOCIALS';
      trigger = `Подтверждено отсутствие сайта (${domain})`;
    }

    return {
      domain,
      website_status: params.website_status,
      pipeline_status,
      segment,
      outdated_score: params.outdated_score,
      http_status: input.http_status,
      has_https: params.has_https,
      ssl_valid: params.ssl_valid,
      has_viewport: params.has_viewport,
      has_horizontal_scroll: input.has_horizontal_scroll ?? null,
      ttfb_ms: input.ttfb_ms,
      copyright_year: params.copyright_year,
      cms_or_builder: params.cms_or_builder,
      has_catalog_hints: params.has_catalog_hints,
      has_cta_hints: params.has_cta_hints,
      tech_error: params.tech_error,
      reasons: params.reasons,
      cache_ttl_days,
      trigger,
    };
  };

  // 1. Технические ошибки доступа — строго отделяем от NO_WEBSITE_CONFIRMED
  if (input.tech_error) {
    const errLow = input.tech_error.toLowerCase();
    if (errLow.includes('timeout') || errLow.includes('timed out') || errLow.includes('abort')) {
      return buildResult({
        website_status: 'TECH_TIMEOUT',
        outdated_score: 0,
        has_https: input.has_https,
        ssl_valid: input.ssl_valid,
        has_viewport: null,
        copyright_year: null,
        cms_or_builder: null,
        has_catalog_hints: false,
        has_cta_hints: false,
        tech_error: input.tech_error,
        reasons: ['таймаут ответа сервера'],
      });
    }
    if (errLow.includes('ssl') || errLow.includes('certificate') || errLow.includes('cert_')) {
      return buildResult({
        website_status: 'BROKEN_WEBSITE',
        outdated_score: 3,
        has_https: false,
        ssl_valid: false,
        has_viewport: null,
        copyright_year: null,
        cms_or_builder: null,
        has_catalog_hints: false,
        has_cta_hints: false,
        tech_error: input.tech_error,
        reasons: ['просроченный или невалидный SSL (+3)'],
      });
    }
    return buildResult({
      website_status: 'TECH_ACCESS_ERROR',
      outdated_score: 0,
      has_https: input.has_https,
      ssl_valid: input.ssl_valid,
      has_viewport: null,
      copyright_year: null,
      cms_or_builder: null,
      has_catalog_hints: false,
      has_cta_hints: false,
      tech_error: input.tech_error,
      reasons: [`ошибка доступа: ${input.tech_error}`],
    });
  }

  if (input.http_status === 403) {
    return buildResult({
      website_status: 'TECH_HTTP_403',
      outdated_score: 0,
      has_https: input.has_https,
      ssl_valid: input.ssl_valid,
      has_viewport: null,
      copyright_year: null,
      cms_or_builder: null,
      has_catalog_hints: false,
      has_cta_hints: false,
      tech_error: 'HTTP 403 Forbidden',
      reasons: ['сервер вернул HTTP 403 (ограничение доступа)'],
    });
  }

  if (input.http_status === 429) {
    return buildResult({
      website_status: 'TECH_ACCESS_ERROR',
      outdated_score: 0,
      has_https: input.has_https,
      ssl_valid: input.ssl_valid,
      has_viewport: null,
      copyright_year: null,
      cms_or_builder: null,
      has_catalog_hints: false,
      has_cta_hints: false,
      tech_error: 'HTTP 429 Too Many Requests',
      reasons: ['ограничение частоты запросов (HTTP 429)'],
    });
  }

  if (isCaptchaWall(html)) {
    return buildResult({
      website_status: 'TECH_CAPTCHA',
      outdated_score: 0,
      has_https: input.has_https,
      ssl_valid: input.ssl_valid,
      has_viewport: null,
      copyright_year: null,
      cms_or_builder: null,
      has_catalog_hints: false,
      has_cta_hints: false,
      tech_error: 'CAPTCHA / anti-bot wall',
      reasons: ['страница закрыта капчей / защитой от ботов'],
    });
  }

  let score = 0;
  const reasons: string[] = [];
  let isBroken = false;

  // 2. HTTP 404 / 5xx, истёкший домен или нет HTTPS (+3)
  if (input.http_status !== null && (input.http_status === 404 || input.http_status >= 500)) {
    score += 3;
    isBroken = true;
    reasons.push(`ошибка HTTP ${input.http_status} (+3)`);
  } else if (PARKED_MARKERS.some((marker) => htmlLow.includes(marker))) {
    score += 3;
    isBroken = true;
    reasons.push('домен истёк или припаркован (+3)');
  } else if (!input.has_https || !input.ssl_valid) {
    score += 3;
    reasons.push('нет HTTPS или проблема с SSL (+3)');
  }

  // 3. Старые конструкторы / бесплатные поддомены (+4)
  let matchedBuilder: string | null = null;
  for (const bdom of config.outdated_builders.domains) {
    const b = bdom.toLowerCase().trim();
    if (b && (domain === b || domain.endsWith(`.${b}`))) {
      matchedBuilder = b;
      break;
    }
  }
  if (!matchedBuilder) {
    for (const sig of config.outdated_builders.html_signatures) {
      const s = sig.toLowerCase().trim();
      if (s && htmlLow.includes(s)) {
        matchedBuilder = s;
        break;
      }
    }
  }
  if (matchedBuilder) {
    score += 4;
    reasons.push(`старый конструктор/поддомен ${matchedBuilder} (+4)`);
  }

  // 4. Неадаптивность под мобильный (+3)
  const hasViewport = html ? VIEWPORT_RE.test(html.slice(0, 25000)) : null;
  if (hasViewport === false) {
    score += 3;
    reasons.push("нет <meta name='viewport'> (+3)");
  } else if (input.has_horizontal_scroll === true) {
    score += 3;
    reasons.push('горизонтальный скролл на 390×844 (+3)');
  }

  // 5. Копирайт <= 2023 при живом бизнесе (+2)
  const copyrightYear = html ? extractCopyrightYear(html) : null;
  if (copyrightYear !== null && copyrightYear <= 2023 && input.is_active_business) {
    score += 2;
    reasons.push(`копирайт ${copyrightYear} при живых отзывах (+2)`);
  }

  // 6. Медленный TTFB (+2)
  if (input.ttfb_ms !== null && input.ttfb_ms > ttfbSlowMs) {
    score += 2;
    reasons.push(`медленный TTFB ${input.ttfb_ms} мс (+2)`);
  }

  const cmsOrBuilder = detectCmsOrBuilder(input.url, html) || matchedBuilder;
  const hasCatalogHints = ['каталог', 'фильтр', 'характеристик', 'цена', 'товар'].some((tok) =>
    htmlLow.includes(tok)
  );
  const hasCtaHints = ['заявк', 'рассчит', 'заказ', 'wa.me', 't.me', 'tel:'].some((tok) =>
    htmlLow.includes(tok)
  );

  let websiteStatus: WebsiteStatus = 'GOOD_WEBSITE';
  if (isBroken) {
    websiteStatus = 'BROKEN_WEBSITE';
  } else if (score >= threshold) {
    websiteStatus = 'OUTDATED_WEBSITE';
  }

  return buildResult({
    website_status: websiteStatus,
    outdated_score: score,
    has_https: input.has_https,
    ssl_valid: input.ssl_valid,
    has_viewport: hasViewport,
    copyright_year: copyrightYear,
    cms_or_builder: cmsOrBuilder,
    has_catalog_hints: hasCatalogHints,
    has_cta_hints: hasCtaHints,
    tech_error: null,
    reasons,
  });
}
```


## `src/main.tsx`

```tsx
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);
```


## `src/types/leadgen.ts`

```typescript
export type PipelineStatus =
  | 'NEW'
  | 'PASSED'
  | 'SKIP_GOOD_SITE'
  | 'SKIP_DEAD'
  | 'SKIP_CHAIN'
  | 'SKIP_NO_CONTACT'
  | 'SENT';

export type WebsiteStatus =
  | 'NO_WEBSITE_CONFIRMED'
  | 'SOCIAL_ONLY'
  | 'LINK_AGGREGATOR_ONLY'
  | 'MARKETPLACE_ONLY'
  | 'BROKEN_WEBSITE'
  | 'OUTDATED_WEBSITE'
  | 'GOOD_WEBSITE'
  | 'UNKNOWN'
  | 'TECH_HTTP_403'
  | 'TECH_CAPTCHA'
  | 'TECH_TIMEOUT'
  | 'TECH_ACCESS_ERROR';

export type SegmentType = 'NO_SITE_SOCIALS' | 'OUTDATED_SITE' | 'NEW_BUSINESS' | null;

export interface LeadRecord {
  id: number;
  source: string;
  source_id: string | null;
  name: string;
  normalized_name: string;
  city: string;
  niche: string;
  address: string | null;
  raw_phone: string | null;
  normalized_phone: string | null;
  website_raw: string | null;
  domain: string | null;
  website_status: WebsiteStatus;
  social_handle: string | null;
  telegram: string | null;
  whatsapp: string | null;
  vk_url: string | null;
  instagram_url: string | null;
  rating: number | null;
  reviews_count: number;
  first_review_date: string | null;
  last_review_date: string | null;
  segment: SegmentType;
  pipeline_status: PipelineStatus;
  skip_reason: string | null;
  score: number;
  trigger_summary: string | null;
  branch_count: number;
  created_at: string;
  checked_at: string;
  updated_at: string;
}

export interface CacheEntry {
  id: number;
  cache_key: string;
  key_type: string;
  entity_status: string;
  website_status: string;
  lead_id: number | null;
  checked_at: string;
  expires_at: string;
}

export interface LeadGenConfig {
  project: {
    name: string;
    db_path: string;
    default_export_path: string;
  };
  pilot: {
    city: string;
    niche: string;
  };
  cities: Record<string, string[]>;
  niches: Record<string, string[]>;
  thresholds: {
    min_rating: number;
    min_reviews: number;
    max_reviews: number;
    new_business_min_reviews: number;
    new_business_max_reviews: number;
    new_business_first_review_max_days: number;
    active_last_review_max_days: number;
    max_chain_branches: number;
    outdated_score_threshold: number;
    cache_ttl_days: number;
    good_site_cache_ttl_days: number;
    httpx_concurrency: number;
    httpx_timeout_sec: number;
    ttfb_slow_ms: number;
    export_default_limit: number;
  };
  limits: {
    per_city_niche_collect: number;
    playwright_verify_top_n: number;
    web_recheck_top_n: number;
  };
  pseudo_sites: {
    social: string[];
    link_aggregator: string[];
    marketplace_or_booking: string[];
  };
  outdated_builders: {
    domains: string[];
    html_signatures: string[];
  };
}

export interface CompactStats {
  total: number;
  cached_keys: number;
  passed: number;
  new: number;
  sent: number;
  skipped_total: number;
  skipped_by_reason: Record<string, number>;
  by_website_status: Record<string, number>;
  by_segment: Record<string, number>;
}

export interface LeadInput {
  source?: string;
  source_id?: string;
  name: string;
  city: string;
  niche: string;
  address?: string;
  phone?: string;
  website?: string;
  website_status?: WebsiteStatus;
  telegram?: string;
  whatsapp?: string;
  vk_url?: string;
  instagram_url?: string;
  rating?: number | null;
  reviews_count?: number;
  first_review_date?: string;
  last_review_date?: string;
}

export interface PrefilterSummary {
  total: number;
  passed: number;
  skipped_by_reason: Record<string, number>;
}

export interface CacheCheckResponse {
  cached: boolean;
  normalized: {
    name: string;
    phone: string | null;
    domain: string | null;
    website_status: WebsiteStatus;
    signal: string | null;
    social_handle: string | null;
  };
  hit: CacheEntry | null;
}

export interface CollectionRun {
  id: number;
  source: string;
  city: string;
  niche: string;
  status: string;
  collected: number;
  inserted: number;
  cached: number;
  passed: number;
  note: string | null;
  ran_at: string;
}

export interface CollectorStatusItem {
  id: 'osm' | 'twogis' | 'ymaps' | 'vk' | 'searxng';
  title: string;
  mode: string;
  ready: boolean;
  detail: string;
}

export interface CollectActionResponse {
  source: string;
  status: string;
  city: string;
  niche: string;
  collected: number;
  inserted: number;
  cached: number;
  passed: number;
  skipped_by_reason: Record<string, number>;
  note: string;
}

export interface SiteAuditRecord {
  id: number;
  lead_id: number;
  lead_name?: string;
  lead_city?: string;
  lead_niche?: string;
  domain: string | null;
  http_status: number | null;
  has_https: number | null;
  ssl_valid: number | null;
  has_viewport: number | null;
  has_horizontal_scroll: number | null;
  ttfb_ms: number | null;
  copyright_year: number | null;
  cms_or_builder: string | null;
  outdated_score: number;
  website_status: WebsiteStatus;
  tech_error: string | null;
  details_json: string | null;
  audited_at: string;
}

export interface AuditQueueItem {
  id: number;
  name: string;
  city: string;
  niche: string;
  website_raw: string;
  domain: string | null;
  website_status: WebsiteStatus;
  pipeline_status: PipelineStatus;
  reviews_count: number;
  rating: number | null;
}

export interface AuditSummaryCounts {
  audited: number;
  outdated: number;
  broken: number;
  good_site: number;
  tech_errors: number;
  pending: number;
}

export interface AuditBatchSummary {
  audited: number;
  outdated: number;
  broken: number;
  good_site_cached_90d: number;
  tech_errors: number;
}

export interface AuditAnalyzeInput {
  url: string;
  html: string;
  http_status: number | null;
  has_https: boolean;
  ssl_valid: boolean;
  ttfb_ms: number | null;
  is_active_business: boolean;
  has_horizontal_scroll?: boolean | null;
  tech_error?: string | null;
}

export interface AuditAnalyzeResult {
  domain: string;
  website_status: WebsiteStatus;
  pipeline_status: PipelineStatus;
  segment: SegmentType;
  outdated_score: number;
  http_status: number | null;
  has_https: boolean;
  ssl_valid: boolean;
  has_viewport: boolean | null;
  has_horizontal_scroll: boolean | null;
  ttfb_ms: number | null;
  copyright_year: number | null;
  cms_or_builder: string | null;
  has_catalog_hints: boolean;
  has_cta_hints: boolean;
  tech_error: string | null;
  reasons: string[];
  cache_ttl_days: number;
  trigger: string;
}

export type LeadTier = 'A' | 'B' | 'C';

export interface OutreachLogRecord {
  id: number;
  lead_id: number;
  channel: string;
  message_text: string | null;
  status: string;
  sent_at: string;
}

export interface ScoreBreakdown {
  website_trigger: number;
  direct_channel: number;
  reviews_freshness: number;
  niche_city_priority: number;
  local_scale: number;
  total: number;
  tier: LeadTier;
  recommended_channel: string;
  outreach_hook: string;
  reasons: string[];
}

export interface ScoredBatchItem {
  id: number;
  score: number;
  tier: LeadTier;
  score_breakdown: {
    website_trigger: number;
    direct_channel: number;
    reviews_freshness: number;
    niche_city_priority: number;
    local_scale: number;
  };
  name: string;
  city: string;
  niche: string;
  segment: SegmentType;
  website_status: WebsiteStatus;
  recommended_channel: string;
  outreach_hook: string;
  trigger: string | null;
  website: string | null;
  contacts: {
    phone: string | null;
    telegram: string | null;
    whatsapp: string | null;
    vk: string | null;
    instagram: string | null;
  };
  metrics: {
    rating: number | null;
    reviews: number;
  };
  source: {
    name: string;
    id: string | null;
  };
}

export interface BatchExportDocument {
  generated_at: string;
  filters: {
    city: string;
    niche: string;
    segment: string;
    min_score: number;
    exclude_tech: boolean;
    limit: number;
  };
  total_exported: number;
  tier_counts: Record<LeadTier, number>;
  items: ScoredBatchItem[];
}

export interface ScoreSummaryResponse {
  scored_total: number;
  passed_scored: number;
  avg_passed_score: number;
  tiers: Record<LeadTier, number>;
  sent_total: number;
  items: ScoredBatchItem[];
}
```


## `tsconfig.json`

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "experimentalDecorators": true,
    "useDefineForClassFields": false,
    "module": "ESNext",
    "types": ["vite/client"],
    "lib": [
      "ES2022",
      "DOM",
      "DOM.Iterable"
    ],
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "isolatedModules": true,
    "moduleDetection": "force",
    "allowJs": true,
    "jsx": "react-jsx",
    "paths": {
      "@/*": [
        "./*"
      ]
    },
    "allowImportingTsExtensions": true,
    "noEmit": true
  },
  "exclude": ["dist"]
}
```


## `vite.config.ts`

```typescript
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
```
