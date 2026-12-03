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
