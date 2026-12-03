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
