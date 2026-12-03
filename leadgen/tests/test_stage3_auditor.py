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
