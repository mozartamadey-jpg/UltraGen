"""Нормализация телефонов, доменов, названий и первичная классификация URL."""

from __future__ import annotations

import re
from typing import Any
from urllib.parse import urlparse

LEGAL_PREFIX_RE = re.compile(
    r"\b(ооо|ип|ао|зао|пао|оао|тд|торговый дом|студия|салон|фабрика|компания|магазин|мастерская)\b",
    re.IGNORECASE,
)
NON_ALNUM_RE = re.compile(r"[^a-zа-яё0-9]+", re.IGNORECASE)
PHONE_DIGITS_RE = re.compile(r"\D+")


def normalize_phone(raw: str | None) -> str | None:
    if not raw:
        return None
    digits = PHONE_DIGITS_RE.sub("", raw)
    if not digits:
        return None
    if len(digits) == 11 and digits.startswith("8"):
        digits = "7" + digits[1:]
    elif len(digits) == 10 and digits.startswith("9"):
        digits = "7" + digits
    elif len(digits) == 10 and digits[0] in ("3", "4", "8"):
        digits = "7" + digits
    if len(digits) == 11 and digits.startswith("7"):
        return f"+{digits}"
    if 7 <= len(digits) <= 15:
        return f"+{digits}"
    return None


def normalize_name(raw: str | None) -> str:
    if not raw:
        return ""
    cleaned = raw.lower().replace("ё", "е")
    cleaned = LEGAL_PREFIX_RE.sub(" ", cleaned)
    cleaned = NON_ALNUM_RE.sub(" ", cleaned).strip()
    return re.sub(r"\s+", " ", cleaned)


def normalize_domain(raw_url: str | None) -> str | None:
    if not raw_url:
        return None
    val = raw_url.strip()
    if not val:
        return None
    if "://" not in val:
        val = "https://" + val
    parsed = urlparse(val)
    host = (parsed.hostname or "").lower().strip(".")
    if not host or "." not in host:
        return None
    if host.startswith("www."):
        host = host[4:]
    path = (parsed.path or "").strip("/")
    if host == "yandex.ru" and path.startswith("maps"):
        return "yandex.ru/maps"
    return host


def normalize_social_handle(
    telegram: str | None = None,
    whatsapp: str | None = None,
    vk_url: str | None = None,
    instagram_url: str | None = None,
    website_raw: str | None = None,
) -> str | None:
    """Возвращает канонический ключ соцсети/мессенджера для дедупликации."""
    if telegram:
        handle = telegram.strip().lower()
        handle = re.sub(r"^https?://(www\.)?(t\.me|telegram\.me)/", "", handle)
        handle = handle.strip("/@").split("?")[0].split("/")[0]
        if handle:
            return f"tg:{handle}"

    if whatsapp:
        wa_phone = normalize_phone(whatsapp)
        if wa_phone:
            return f"wa:{wa_phone}"
        handle = whatsapp.strip().lower()
        handle = re.sub(r"^https?://(www\.)?(wa\.me|api\.whatsapp\.com)/", "", handle)
        handle = handle.strip("/").split("?")[0]
        if handle:
            return f"wa:{handle}"

    if vk_url:
        handle = vk_url.strip().lower()
        handle = re.sub(r"^https?://(www\.)?(vk\.com|vk\.ru)/", "", handle)
        handle = handle.strip("/").split("?")[0].split("/")[0]
        if handle:
            return f"vk:{handle}"

    if instagram_url:
        handle = instagram_url.strip().lower()
        handle = re.sub(r"^https?://(www\.)?instagram\.com/", "", handle)
        handle = handle.strip("/@").split("?")[0].split("/")[0]
        if handle:
            return f"ig:{handle}"

    if website_raw:
        dom = normalize_domain(website_raw)
        if dom in ("vk.com", "vk.ru"):
            return normalize_social_handle(vk_url=website_raw)
        if dom in ("t.me", "telegram.me"):
            return normalize_social_handle(telegram=website_raw)
        if dom in ("wa.me", "api.whatsapp.com"):
            return normalize_social_handle(whatsapp=website_raw)
        if dom == "instagram.com":
            return normalize_social_handle(instagram_url=website_raw)
    return None


def _matches_domain_list(domain: str, patterns: list[str]) -> bool:
    for pattern in patterns:
        p = pattern.lower().strip()
        if not p:
            continue
        if "/" in p:
            if domain == p or domain.startswith(p + "/"):
                return True
        elif domain == p or domain.endswith("." + p):
            return True
    return False


def classify_website_url(
    raw_url: str | None, config: dict[str, Any]
) -> tuple[str, str | None]:
    """Быстрая (бессетевая) классификация URL на Этапе 1.

    Возвращает (website_status, matched_signal).
    Пустой URL получает статус UNKNOWN (подтверждается в NO_WEBSITE_CONFIRMED на этапе веб-проверки).
    """
    domain = normalize_domain(raw_url)
    if not domain:
        return "UNKNOWN", None

    pseudo = config.get("pseudo_sites", {})
    if _matches_domain_list(domain, pseudo.get("social", [])):
        return "SOCIAL_ONLY", f"social:{domain}"
    if _matches_domain_list(domain, pseudo.get("link_aggregator", [])):
        return "LINK_AGGREGATOR_ONLY", f"aggregator:{domain}"
    if _matches_domain_list(domain, pseudo.get("marketplace_or_booking", [])):
        return "MARKETPLACE_ONLY", f"marketplace:{domain}"

    builders = config.get("outdated_builders", {}).get("domains", [])
    if _matches_domain_list(domain, builders):
        return "OUTDATED_WEBSITE", f"builder_subdomain:{domain}"

    return "UNKNOWN", f"own_domain:{domain}"


_NOISE_TG = {"share", "iv", "s", "joinchat", "proxy", "addstickers", "socks"}
_NOISE_VK = {"share.php", "dev", "widget", "widgets", "away.php", "images", "js", "css", "login.php"}


def extract_social_contacts_from_html(html: str) -> dict[str, str]:
    """Извлекает прямые контакты (telegram / whatsapp / vk_url / instagram_url) из HTML."""
    out: dict[str, str] = {}
    if not html:
        return out
    chunk = html[:200_000]

    for m in re.finditer(r"https?://(?:www\.)?(?:t\.me|telegram\.me)/([A-Za-z0-9_]{3,})", chunk, re.I):
        handle = m.group(1).lower()
        if handle not in _NOISE_TG:
            out["telegram"] = f"https://t.me/{m.group(1)}"
            break

    for m in re.finditer(
        r"https?://(?:www\.)?(?:wa\.me/(\d{7,15})|api\.whatsapp\.com/send\?[^\"'\s<>]*phone=(\d{7,15}))",
        chunk,
        re.I,
    ):
        num = m.group(1) or m.group(2)
        if num:
            out["whatsapp"] = f"https://wa.me/{num}"
            break

    for m in re.finditer(r"https?://(?:www\.)?(?:vk\.com|vk\.ru)/([A-Za-z0-9_.]{3,})", chunk, re.I):
        handle = m.group(1).lower()
        if handle not in _NOISE_VK and not handle.endswith((".js", ".css", ".png", ".jpg")):
            out["vk_url"] = f"https://vk.com/{m.group(1)}"
            break

    for m in re.finditer(r"https?://(?:www\.)?instagram\.com/([A-Za-z0-9_.]{3,})", chunk, re.I):
        handle = m.group(1).lower()
        if handle not in ("p", "reel", "stories", "explore"):
            out["instagram_url"] = f"https://instagram.com/{m.group(1)}"
            break

    return out
