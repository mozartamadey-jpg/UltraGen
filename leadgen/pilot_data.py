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
