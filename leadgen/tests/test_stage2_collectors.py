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
