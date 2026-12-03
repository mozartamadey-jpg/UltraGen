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
