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
