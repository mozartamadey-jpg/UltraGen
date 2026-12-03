"""Коллектор 2ГИС (Этап 2): CLI-обёртка над parser-2gis-new + импорт CSV/JSON выгрузок в SQLite."""

from __future__ import annotations

import csv
import io
import json
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any
from urllib.parse import quote

from leadgen.collectors import CollectionOutcome


def _first_non_empty(row: dict[str, Any], keys: tuple[str, ...]) -> str | None:
    lower_map = {str(k).strip().lower(): v for k, v in row.items()}
    for key in keys:
        val = lower_map.get(key.lower())
        if val is not None and str(val).strip():
            return str(val).strip()
    return None


def _parse_float(raw: str | None) -> float | None:
    if not raw:
        return None
    try:
        return float(raw.replace(",", ".").strip())
    except ValueError:
        return None


def _parse_int(raw: str | None) -> int:
    if not raw:
        return 0
    digits = "".join(ch for ch in str(raw) if ch.isdigit())
    return int(digits) if digits else 0


def _split_contacts_from_links(raw_links: str | None) -> dict[str, str | None]:
    result: dict[str, str | None] = {
        "telegram": None,
        "whatsapp": None,
        "vk_url": None,
        "instagram_url": None,
        "website": None,
    }
    if not raw_links:
        return result
    parts = [p.strip() for p in raw_links.replace(";", ",").split(",") if p.strip()]
    for part in parts:
        low = part.lower()
        if "t.me/" in low or "telegram.me/" in low or part.startswith("@"):
            result["telegram"] = result["telegram"] or part
        elif "wa.me/" in low or "whatsapp.com" in low:
            result["whatsapp"] = result["whatsapp"] or part
        elif "vk.com/" in low or "vk.ru/" in low:
            result["vk_url"] = result["vk_url"] or part
        elif "instagram.com/" in low:
            result["instagram_url"] = result["instagram_url"] or part
        elif not result["website"]:
            result["website"] = part
    return result


def normalize_twogis_record(
    raw: dict[str, Any], city: str, niche: str, index: int = 0
) -> dict[str, Any] | None:
    """Преобразует строку CSV/JSON из parser-2gis-new в унифицированную карточку LeadGen."""
    name = _first_non_empty(
        raw,
        ("наименование", "название", "name", "title", "company", "organization"),
    )
    if not name:
        return None

    source_id = _first_non_empty(raw, ("id", "source_id", "2gis_id", "url", "ссылка")) or f"2gis_{city}_{index}"
    address = _first_non_empty(raw, ("адрес", "address", "full_address"))
    phone = _first_non_empty(raw, ("телефон", "телефоны", "phone", "phones"))
    if phone and "," in phone:
        phone = phone.split(",")[0].strip()

    website = _first_non_empty(raw, ("веб-сайт", "сайт", "website", "site", "url_site"))
    telegram = _first_non_empty(raw, ("telegram", "телеграм", "tg"))
    whatsapp = _first_non_empty(raw, ("whatsapp", "ватсап", "wa"))
    vk_url = _first_non_empty(raw, ("vkontakte", "вконтакте", "vk", "vk_url"))
    instagram_url = _first_non_empty(raw, ("instagram", "инстаграм", "ig", "instagram_url"))

    # Если все ссылки свалены в одну колонку website / socials
    extra_links = _split_contacts_from_links(website)
    telegram = telegram or extra_links["telegram"]
    whatsapp = whatsapp or extra_links["whatsapp"]
    vk_url = vk_url or extra_links["vk_url"]
    instagram_url = instagram_url or extra_links["instagram_url"]
    if extra_links["website"]:
        website = extra_links["website"]
    elif website and ("," in website or ";" in website):
        website = vk_url or telegram or whatsapp or instagram_url or None

    rating = _parse_float(_first_non_empty(raw, ("рейтинг", "rating")))
    reviews_count = _parse_int(_first_non_empty(raw, ("количество отзывов", "отзывы", "reviews", "reviews_count")))
    first_review_date = _first_non_empty(raw, ("first_review_date", "дата первого отзыва"))
    last_review_date = _first_non_empty(raw, ("last_review_date", "дата последнего отзыва"))
    parsed_city = _first_non_empty(raw, ("город", "city")) or city

    return {
        "source": "twogis",
        "source_id": source_id,
        "name": name,
        "city": parsed_city,
        "niche": niche,
        "address": address,
        "phone": phone,
        "website": website,
        "telegram": telegram,
        "whatsapp": whatsapp,
        "vk_url": vk_url,
        "instagram_url": instagram_url,
        "rating": rating,
        "reviews_count": reviews_count,
        "first_review_date": first_review_date,
        "last_review_date": last_review_date,
    }


def parse_twogis_csv(csv_text: str, city: str, niche: str, limit: int = 200) -> list[dict[str, Any]]:
    """Парсит CSV-выгрузку parser-2gis-new (поддерживает разделители ';' и ',')."""
    sample = csv_text[:2048]
    delimiter = ";" if sample.count(";") >= sample.count(",") else ","
    reader = csv.DictReader(io.StringIO(csv_text), delimiter=delimiter)
    items: list[dict[str, Any]] = []
    for idx, row in enumerate(reader):
        if len(items) >= limit:
            break
        normalized = normalize_twogis_record(row, city=city, niche=niche, index=idx)
        if normalized:
            items.append(normalized)
    return items


def parse_twogis_json(json_text: str, city: str, niche: str, limit: int = 200) -> list[dict[str, Any]]:
    """Парсит JSON-выгрузку parser-2gis-new."""
    payload = json.loads(json_text)
    rows = payload if isinstance(payload, list) else payload.get("items") or payload.get("results") or []
    items: list[dict[str, Any]] = []
    for idx, row in enumerate(rows):
        if len(items) >= limit:
            break
        if not isinstance(row, dict):
            continue
        normalized = normalize_twogis_record(row, city=city, niche=niche, index=idx)
        if normalized:
            items.append(normalized)
    return items


class TwoGisCollector:
    """Интеграция с опенсорсным parser-2gis / parser-2gis-new (CLI или файл выгрузки)."""

    source_name = "twogis"

    CITY_SLUGS = {
        "Екатеринбург": "ekaterinburg",
        "Челябинск": "chelyabinsk",
        "Казань": "kazan",
        "Уфа": "ufa",
        "Пермь": "perm",
        "Самара": "samara",
        "Новосибирск": "novosibirsk",
        "Нижний Новгород": "n_novgorod",
        "Краснодар": "krasnodar",
        "Ростов-на-Дону": "rostov",
        "Москва": "moscow",
        "Санкт-Петербург": "spb",
    }

    @staticmethod
    def find_cli_binary() -> str | None:
        return shutil.which("parser-2gis") or shutil.which("parser-2gis-new")

    def build_search_url(self, city: str, niche: str) -> str:
        slug = self.CITY_SLUGS.get(city, "ekaterinburg")
        return f"https://2gis.ru/{slug}/search/{quote(niche)}"

    def collect_from_file(
        self, file_path: str | Path, city: str, niche: str, limit: int = 200
    ) -> CollectionOutcome:
        path = Path(file_path)
        if not path.exists():
            return CollectionOutcome(
                source=self.source_name,
                status="INPUT_REQUIRED",
                note=f"Файл выгрузки 2ГИС не найден: {path}",
            )
        text = path.read_text(encoding="utf-8-sig")
        if path.suffix.lower() == ".json":
            items = parse_twogis_json(text, city=city, niche=niche, limit=limit)
        else:
            items = parse_twogis_csv(text, city=city, niche=niche, limit=limit)
        return CollectionOutcome(
            source=self.source_name,
            status="OK",
            items=items,
            note=f"Импортировано {len(items)} карточек из {path.name}",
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

        binary = self.find_cli_binary()
        if not binary:
            return CollectionOutcome(
                source=self.source_name,
                status="DEPENDENCY_MISSING",
                note=(
                    "Установите parser-2gis в .venv (pip install parser-2gis) или передайте "
                    "--input-file path/to/2gis_export.csv|json"
                ),
            )

        url = self.build_search_url(city, niche)
        with tempfile.TemporaryDirectory() as tmpdir:
            out_json = Path(tmpdir) / "twogis_out.json"
            cmd = [
                binary,
                "-i",
                url,
                "-o",
                str(out_json),
                "-f",
                "json",
                "--parser.max-records",
                str(limit),
            ]
            try:
                proc = subprocess.run(
                    cmd,
                    shell=False,
                    capture_output=True,
                    text=True,
                    timeout=180,
                    check=False,
                )
            except subprocess.TimeoutExpired:
                return CollectionOutcome(
                    source=self.source_name,
                    status="NETWORK_ERROR",
                    note="Таймаут выполнения CLI parser-2gis (180s)",
                )

            if proc.returncode != 0 or not out_json.exists():
                return CollectionOutcome(
                    source=self.source_name,
                    status="NETWORK_ERROR",
                    note=f"parser-2gis завершился с кодом {proc.returncode}",
                )

            return self.collect_from_file(out_json, city=city, niche=niche, limit=limit)
