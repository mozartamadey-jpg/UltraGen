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
