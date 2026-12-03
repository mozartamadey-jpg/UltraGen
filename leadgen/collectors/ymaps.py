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
