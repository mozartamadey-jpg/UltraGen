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
