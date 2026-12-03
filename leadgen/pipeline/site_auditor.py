"""Асинхронный аудитор сайтов (Этап 3): 1-й фильтр (async HTTP) + 2-й фильтр (Playwright 390x844).

Принципы:
- Разделяет технические ошибки доступа (TECH_HTTP_403, TECH_CAPTCHA, TECH_TIMEOUT, TECH_ACCESS_ERROR)
  от подтверждённого отсутствия сайта (NO_WEBSITE_CONFIRMED) и битого сайта (BROKEN_WEBSITE).
- Защита от SSRF: проверяет схему http/https и блокирует loopback/private/link-local адреса.
- Многофакторный скоринг outdated_score (порог >= 5 из config.yaml).
"""

from __future__ import annotations

import asyncio
import importlib.util
import ipaddress
import json
import re
import socket
import sqlite3
import ssl
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

from leadgen.db import enrich_lead_missing_fields, utc_now, utc_now_iso
from leadgen.normalize import extract_social_contacts_from_html, normalize_domain
from leadgen.pipeline.freshness import assess_freshness, determine_segment_after_audit

VIEWPORT_RE = re.compile(r"<meta[^>]+name\s*=\s*['\"]?viewport['\"]?", re.IGNORECASE)
COPYRIGHT_RE = re.compile(r"(?:©|&copy;|copyright)\s*(?:20\d{2}\s*[-–—]\s*)?(20\d{2})", re.IGNORECASE)
YEAR_FOOTER_RE = re.compile(r"<footer[\s\S]{0,4000}?(20[0-2]\d)", re.IGNORECASE)

CAPTCHA_WALL_MARKERS = (
    "yandex.ru/showcaptcha",
    "cf-browser-verification",
    "just a moment",
    "ddos-guard",
    "подтвердите, что вы не робот",
    "вы не робот",
)
CAPTCHA_FORM_MARKERS = (
    "smartcaptcha",
    "recaptcha",
    "g-recaptcha",
    "hcaptcha",
)


def is_captcha_wall(html: str) -> bool:
    """Отличает реальную антибот-заглушку от обычного сайта с reCAPTCHA в форме заказа."""
    if not html:
        return False
    low = html[:60000].lower()
    if any(m in low for m in CAPTCHA_WALL_MARKERS):
        return True
    if any(m in low for m in CAPTCHA_FORM_MARKERS):
        # На полноценных сайтах (>25 КБ с каталогом/контентом) капча стоит только в форме обратной связи
        if len(html) < 25000:
            return True
        if len(html) < 40000 and not any(tok in low for tok in ("<main", "каталог", "товар", "цена", "услуг")):
            return True
    return False


def _is_beget_cookie_wall(html: str) -> bool:
    return bool(html) and len(html) < 2048 and "beget=begetok" in html

PARKED_MARKERS = (
    "срок регистрации домена истёк",
    "срок регистрации домена истек",
    "домен не продлён",
    "домен не продлен",
    "domain has expired",
    "domain is expired",
    "buy this domain",
    "парковочная страница",
    "reg.ru/domain/expired",
)

CMS_SIGNATURES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("uCoz", ("ucoz", "u-site")),
    ("Nethouse", ("nethouse",)),
    ("Wix", ("wixsite.com", "wix-warmup-data", "x-wix-")),
    ("Tilda", ("tilda.ws", "tildacdn", "t-records")),
    ("Blizko", ("blizko.ru",)),
    ("Pulscen", ("pulscen.ru",)),
    ("Tiu", ("tiu.ru",)),
    ("Setup.ru", ("setup.ru",)),
    ("Jimdo", ("jimdo",)),
    ("Joomla (legacy)", ("joomla! 1.", "joomla! 2.", "joomla! 3.")),
    ("1C-Битрикс", ("bitrix/js", "bitrix/templates", "bx-core")),
    ("WordPress", ("wp-content", "wp-includes")),
)


@dataclass
class AuditResult:
    domain: str
    website_status: str
    outdated_score: int
    http_status: int | None = None
    has_https: bool | None = None
    ssl_valid: bool | None = None
    has_viewport: bool | None = None
    has_horizontal_scroll: bool | None = None
    ttfb_ms: int | None = None
    copyright_year: int | None = None
    cms_or_builder: str | None = None
    has_catalog_hints: bool = False
    has_cta_hints: bool = False
    tech_error: str | None = None
    reasons: list[str] = field(default_factory=list)


def is_safe_public_url(raw_url: str) -> tuple[bool, str | None, str]:
    """Проверяет URL на допустимую схему http/https и отсутствие приватных/loopback IP (анти-SSRF)."""
    candidate = raw_url.strip()
    if not candidate:
        return False, None, "empty_url"
    if re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*:", candidate) and not re.match(
        r"^https?://", candidate, re.IGNORECASE
    ):
        scheme = candidate.split(":", 1)[0].lower()
        return False, None, f"unsupported_scheme:{scheme}"
    if "://" not in candidate:
        candidate = "https://" + candidate
    parsed = urlparse(candidate)
    if parsed.scheme not in ("http", "https"):
        return False, None, f"unsupported_scheme:{parsed.scheme}"
    try:
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
    except ValueError:
        return False, None, "invalid_port"
    host = (parsed.hostname or "").strip().lower()
    if not host or host in ("localhost", "localhost.localdomain") or host.endswith(".local"):
        return False, None, "blocked_local_host"

    try:
        ip_obj = ipaddress.ip_address(host)
        if _is_restricted_ip(ip_obj):
            return False, None, "blocked_private_ip"
        return True, candidate, "ok"
    except ValueError:
        pass

    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
        for info in infos:
            addr = info[4][0]
            ip_obj = ipaddress.ip_address(addr)
            if _is_restricted_ip(ip_obj):
                return False, None, f"blocked_resolved_private_ip:{addr}"
    except socket.gaierror:
        return True, candidate, "dns_unresolved"
    except OSError:
        return False, None, "dns_error"

    return True, candidate, "ok"


def _is_restricted_ip(ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    return (
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
    )


def detect_cms_or_builder(url: str, html: str) -> str | None:
    haystack = f"{url}\n{html[:40000]}".lower()
    for label, markers in CMS_SIGNATURES:
        if any(m in haystack for m in markers):
            return label
    return None


def extract_copyright_year(html: str) -> int | None:
    tail = html[-30000:] if len(html) > 30000 else html
    matches = [int(y) for y in COPYRIGHT_RE.findall(tail)]
    if not matches:
        matches = [int(y) for y in YEAR_FOOTER_RE.findall(tail)]
    valid = [y for y in matches if 2005 <= y <= 2030]
    return max(valid) if valid else None


def evaluate_audit_signals(
    *,
    url: str,
    html: str,
    http_status: int | None,
    has_https: bool,
    ssl_valid: bool,
    ttfb_ms: int | None,
    config: dict[str, Any],
    is_active_business: bool = True,
    has_horizontal_scroll: bool | None = None,
    tech_error: str | None = None,
) -> AuditResult:
    """Чистый детерминированный расчёт outdated_score и website_status по сигналам HTML/HTTP."""
    domain = normalize_domain(url) or url
    th = config.get("thresholds", {})
    outdated_threshold = int(th.get("outdated_score_threshold", 5))
    ttfb_slow_ms = int(th.get("ttfb_slow_ms", 2500))
    html_low = html[:60000].lower()

    # 1. Технические ограничения доступа (НИКОГДА не превращаются в NO_WEBSITE_CONFIRMED)
    if tech_error:
        err_low = tech_error.lower()
        if "timeout" in err_low or "timed out" in err_low:
            return AuditResult(
                domain=domain,
                website_status="TECH_TIMEOUT",
                outdated_score=0,
                http_status=http_status,
                has_https=has_https,
                ssl_valid=ssl_valid,
                ttfb_ms=ttfb_ms,
                tech_error=tech_error,
                reasons=["таймаут ответа сервера"],
            )
        if "ssl" in err_low or "certificate" in err_low:
            return AuditResult(
                domain=domain,
                website_status="BROKEN_WEBSITE",
                outdated_score=3,
                http_status=http_status,
                has_https=False,
                ssl_valid=False,
                ttfb_ms=ttfb_ms,
                tech_error=tech_error,
                reasons=["просроченный или невалидный SSL (+3)"],
            )
        return AuditResult(
            domain=domain,
            website_status="TECH_ACCESS_ERROR",
            outdated_score=0,
            http_status=http_status,
            has_https=has_https,
            ssl_valid=ssl_valid,
            ttfb_ms=ttfb_ms,
            tech_error=tech_error,
            reasons=[f"ошибка доступа: {tech_error}"],
        )

    if http_status == 403:
        return AuditResult(
            domain=domain,
            website_status="TECH_HTTP_403",
            outdated_score=0,
            http_status=403,
            has_https=has_https,
            ssl_valid=ssl_valid,
            ttfb_ms=ttfb_ms,
            tech_error="HTTP 403 Forbidden",
            reasons=["сервер вернул HTTP 403 (ограничение доступа)"],
        )

    if http_status == 429:
        return AuditResult(
            domain=domain,
            website_status="TECH_ACCESS_ERROR",
            outdated_score=0,
            http_status=429,
            has_https=has_https,
            ssl_valid=ssl_valid,
            ttfb_ms=ttfb_ms,
            tech_error="HTTP 429 Too Many Requests",
            reasons=["ограничение частоты запросов (HTTP 429)"],
        )

    if is_captcha_wall(html):
        return AuditResult(
            domain=domain,
            website_status="TECH_CAPTCHA",
            outdated_score=0,
            http_status=http_status,
            has_https=has_https,
            ssl_valid=ssl_valid,
            ttfb_ms=ttfb_ms,
            tech_error="CAPTCHA / anti-bot wall",
            reasons=["страница закрыта капчей / защитой от ботов"],
        )

    score = 0
    reasons: list[str] = []
    is_broken = False

    # 2. Битые коды 404 / 5xx или припаркованный/истёкший домен (+3)
    if http_status is not None and (http_status == 404 or http_status >= 500):
        score += 3
        is_broken = True
        reasons.append(f"ошибка HTTP {http_status} (+3)")
    elif any(marker in html_low for marker in PARKED_MARKERS):
        score += 3
        is_broken = True
        reasons.append("домен истёк или припаркован (+3)")
    elif not has_https or not ssl_valid:
        score += 3
        reasons.append("нет HTTPS или проблема с SSL (+3)")

    # 3. Старые конструкторы и бесплатные поддомены (+4)
    builder_domains = config.get("outdated_builders", {}).get("domains", [])
    builder_sigs = config.get("outdated_builders", {}).get("html_signatures", [])
    matched_builder = None
    for bdom in builder_domains:
        b = bdom.lower().strip()
        if b and (domain == b or domain.endswith("." + b)):
            matched_builder = b
            break
    if not matched_builder:
        for sig in builder_sigs:
            s = sig.lower().strip()
            if s and s in html_low:
                matched_builder = s
                break
    if matched_builder:
        score += 4
        reasons.append(f"старый конструктор/поддомен {matched_builder} (+4)")

    # 4. Неадаптивность под телефон (+3)
    has_viewport = bool(VIEWPORT_RE.search(html[:25000])) if html else None
    if has_viewport is False:
        score += 3
        reasons.append("нет <meta name='viewport'> (+3)")
    elif has_horizontal_scroll is True:
        score += 3
        reasons.append("горизонтальный скролл на 390×844 (+3)")

    # 5. Старый копирайт при живом бизнесе (+2)
    copyright_year = extract_copyright_year(html) if html else None
    if copyright_year is not None and copyright_year <= 2023 and is_active_business:
        score += 2
        reasons.append(f"копирайт {copyright_year} при живых отзывах (+2)")

    # 6. Медленная загрузка TTFB > 2.5с (+2)
    if ttfb_ms is not None and ttfb_ms > ttfb_slow_ms:
        score += 2
        reasons.append(f"медленный TTFB {ttfb_ms} мс (+2)")

    cms_or_builder = detect_cms_or_builder(url, html) or matched_builder
    has_catalog_hints = any(tok in html_low for tok in ("каталог", "фильтр", "характеристик", "цена", "товар"))
    has_cta_hints = any(tok in html_low for tok in ("заявк", "рассчит", "заказ", "wa.me", "t.me", "tel:"))

    if is_broken:
        ws = "BROKEN_WEBSITE"
    elif score >= outdated_threshold:
        ws = "OUTDATED_WEBSITE"
    else:
        ws = "GOOD_WEBSITE"

    return AuditResult(
        domain=domain,
        website_status=ws,
        outdated_score=score,
        http_status=http_status,
        has_https=has_https,
        ssl_valid=ssl_valid,
        has_viewport=has_viewport,
        has_horizontal_scroll=has_horizontal_scroll,
        ttfb_ms=ttfb_ms,
        copyright_year=copyright_year,
        cms_or_builder=cms_or_builder,
        has_catalog_hints=has_catalog_hints,
        has_cta_hints=has_cta_hints,
        reasons=reasons,
    )


def _fetch_sync_stdlib(
    url: str, timeout_sec: float, cookie_header: str | None = None
) -> dict[str, Any]:
    """Безопасный HTTP-запрос через стандартную библиотеку Python (фолбэк, если httpx не установлен)."""
    safe, normalized_url, safety_reason = is_safe_public_url(url)
    if not safe or not normalized_url:
        return {"tech_error": f"blocked_url:{safety_reason}", "has_https": False, "ssl_valid": False}

    parsed = urlparse(normalized_url)
    has_https = parsed.scheme == "https"
    ssl_valid = has_https
    headers = {
        "User-Agent": "Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 LeadGenAudit/0.3",
        "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "ru-RU,ru;q=0.9",
    }
    if cookie_header:
        headers["Cookie"] = cookie_header
    req = Request(normalized_url, headers=headers)
    t0 = time.perf_counter()
    try:
        with urlopen(req, timeout=timeout_sec) as resp:
            ttfb_ms = int((time.perf_counter() - t0) * 1000)
            final_url = resp.geturl()
            final_safe, _, _ = is_safe_public_url(final_url)
            if not final_safe:
                return {"tech_error": "blocked_redirect_private_ip", "has_https": False, "ssl_valid": False}
            final_parsed = urlparse(final_url)
            raw_bytes = resp.read(160_000)
            html = raw_bytes.decode("utf-8", errors="replace")
            if not cookie_header and _is_beget_cookie_wall(html):
                return _fetch_sync_stdlib(final_url, timeout_sec, cookie_header="beget=begetok")
            return {
                "final_url": final_url,
                "http_status": int(resp.status),
                "has_https": final_parsed.scheme == "https",
                "ssl_valid": final_parsed.scheme == "https",
                "ttfb_ms": ttfb_ms,
                "html": html,
                "tech_error": None,
            }
    except HTTPError as err:
        ttfb_ms = int((time.perf_counter() - t0) * 1000)
        body = ""
        try:
            body = err.read(40_000).decode("utf-8", errors="replace")
        except Exception:
            pass
        return {
            "final_url": normalized_url,
            "http_status": int(err.code),
            "has_https": has_https,
            "ssl_valid": ssl_valid,
            "ttfb_ms": ttfb_ms,
            "html": body,
            "tech_error": None,
        }
    except ssl.SSLError as err:
        return {"final_url": normalized_url, "http_status": None, "has_https": False, "ssl_valid": False, "ttfb_ms": None, "html": "", "tech_error": f"ssl_error:{err}"}
    except URLError as err:
        reason_str = str(err.reason)
        if "CERTIFICATE_VERIFY_FAILED" in reason_str or "SSL" in reason_str.upper():
            return {"final_url": normalized_url, "http_status": None, "has_https": False, "ssl_valid": False, "ttfb_ms": None, "html": "", "tech_error": f"ssl_error:{reason_str}"}
        return {"final_url": normalized_url, "http_status": None, "has_https": has_https, "ssl_valid": False, "ttfb_ms": None, "html": "", "tech_error": f"url_error:{reason_str}"}
    except TimeoutError:
        return {"final_url": normalized_url, "http_status": None, "has_https": has_https, "ssl_valid": False, "ttfb_ms": None, "html": "", "tech_error": "timeout"}
    except Exception as exc:
        return {"final_url": normalized_url, "http_status": None, "has_https": has_https, "ssl_valid": False, "ttfb_ms": None, "html": "", "tech_error": str(exc)}


def fetch_public_url_sync(url: str, timeout_sec: float = 8.0) -> dict[str, Any]:
    """Синхронный SSRF-безопасный fetch с пошаговой проверкой редиректов и Beget-куки."""
    if importlib.util.find_spec("httpx"):
        import httpx  # type: ignore
        from urllib.parse import urljoin

        safe, current_url, safety_reason = is_safe_public_url(url)
        if not safe or not current_url:
            return {"tech_error": f"blocked_url:{safety_reason}", "has_https": False, "ssl_valid": False}

        headers = {
            "User-Agent": "Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 LeadGenAudit/0.3",
            "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "ru-RU,ru;q=0.9",
        }
        t0 = time.perf_counter()
        try:
            with httpx.Client(timeout=timeout_sec, follow_redirects=False, headers=headers) as client:
                for _hop in range(5):
                    with client.stream("GET", current_url) as resp:
                        if resp.status_code in (301, 302, 303, 307, 308):
                            loc = resp.headers.get("location")
                            if not loc:
                                break
                            next_url = urljoin(current_url, loc)
                            next_safe, norm_next, next_reason = is_safe_public_url(next_url)
                            if not next_safe or not norm_next:
                                return {"tech_error": f"blocked_redirect:{next_reason}", "has_https": False, "ssl_valid": False}
                            current_url = norm_next
                            continue
                        ttfb_ms = int((time.perf_counter() - t0) * 1000)
                        buf = bytearray()
                        for chunk in resp.iter_bytes():
                            buf.extend(chunk)
                            if len(buf) >= 160_000:
                                break
                        html = bytes(buf[:160_000]).decode(resp.encoding or "utf-8", errors="replace")
                        status_code = resp.status_code
                    if _is_beget_cookie_wall(html):
                        resp2 = client.get(current_url, cookies={"beget": "begetok"})
                        html = resp2.text[:160_000]
                        status_code = resp2.status_code
                    is_https = current_url.startswith("https://")
                    return {
                        "final_url": current_url,
                        "http_status": status_code,
                        "has_https": is_https,
                        "ssl_valid": is_https,
                        "ttfb_ms": ttfb_ms,
                        "html": html,
                        "tech_error": None,
                    }
                return {"final_url": current_url, "http_status": None, "has_https": current_url.startswith("https://"), "ssl_valid": False, "ttfb_ms": None, "html": "", "tech_error": "too_many_redirects"}
        except Exception as exc:
            return {"final_url": current_url, "http_status": None, "has_https": current_url.startswith("https://"), "ssl_valid": False, "ttfb_ms": None, "html": "", "tech_error": str(exc)}
    return _fetch_sync_stdlib(url, timeout_sec)


async def _fetch_one_async(
    url: str,
    timeout_sec: float,
    sem: asyncio.Semaphore,
    executor: ThreadPoolExecutor,
) -> dict[str, Any]:
    async with sem:
        if importlib.util.find_spec("httpx"):
            import httpx  # type: ignore
            from urllib.parse import urljoin

            safe, current_url, safety_reason = is_safe_public_url(url)
            if not safe or not current_url:
                return {"tech_error": f"blocked_url:{safety_reason}", "has_https": False, "ssl_valid": False}
            t0 = time.perf_counter()
            try:
                async with httpx.AsyncClient(
                    timeout=timeout_sec,
                    follow_redirects=False,
                    headers={
                        "User-Agent": "Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 LeadGenAudit/0.3",
                        "Accept-Language": "ru-RU,ru;q=0.9",
                    },
                ) as client:
                    for _hop in range(5):
                        resp = await client.get(current_url)
                        if resp.status_code in (301, 302, 303, 307, 308):
                            loc = resp.headers.get("location")
                            if not loc:
                                break
                            next_url = urljoin(current_url, loc)
                            next_safe, norm_next, next_reason = is_safe_public_url(next_url)
                            if not next_safe or not norm_next:
                                return {"tech_error": f"blocked_redirect:{next_reason}", "has_https": False, "ssl_valid": False}
                            current_url = norm_next
                            continue
                        ttfb_ms = int((time.perf_counter() - t0) * 1000)
                        html = resp.text[:160_000]
                        if _is_beget_cookie_wall(html):
                            resp = await client.get(current_url, cookies={"beget": "begetok"})
                            html = resp.text[:160_000]
                        is_https = current_url.startswith("https://")
                        return {
                            "final_url": current_url,
                            "http_status": resp.status_code,
                            "has_https": is_https,
                            "ssl_valid": is_https,
                            "ttfb_ms": ttfb_ms,
                            "html": html,
                            "tech_error": None,
                        }
                    return {"final_url": current_url, "http_status": None, "has_https": current_url.startswith("https://"), "ssl_valid": False, "ttfb_ms": None, "html": "", "tech_error": "too_many_redirects"}
            except Exception as exc:
                return {"final_url": current_url, "http_status": None, "has_https": False, "ssl_valid": False, "ttfb_ms": None, "html": "", "tech_error": str(exc)}

        loop = asyncio.get_running_loop()
        return await loop.run_in_executor(executor, _fetch_sync_stdlib, url, timeout_sec)


def run_playwright_mobile_check(url: str) -> bool | None:
    """2-й фильтр (выборочно): проверяет горизонтальный скролл на экране 390×844 через Playwright."""
    if not importlib.util.find_spec("playwright"):
        return None
    safe, normalized_url, _ = is_safe_public_url(url)
    if not safe or not normalized_url:
        return None
    from playwright.sync_api import sync_playwright  # type: ignore

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        try:
            context = browser.new_context(viewport={"width": 390, "height": 844}, locale="ru-RU")
            page = context.new_page()
            page.goto(normalized_url, wait_until="domcontentloaded", timeout=12_000)
            has_overflow = bool(
                page.evaluate("() => document.documentElement.scrollWidth > window.innerWidth + 10")
            )
            return has_overflow
        except Exception:
            return None
        finally:
            browser.close()


def save_audit_to_db(
    conn: sqlite3.Connection,
    lead_row: sqlite3.Row | dict[str, Any],
    result: AuditResult,
    config: dict[str, Any],
    now: datetime | None = None,
) -> dict[str, Any]:
    """Сохраняет аудит в site_audits и обновляет статус/сегмент/кэш-TTL лида в SQLite."""
    current = now or utc_now()
    now_iso = utc_now_iso(current)
    th = config.get("thresholds", {})
    cache_ttl = int(th.get("cache_ttl_days", 60))
    good_ttl = int(th.get("good_site_cache_ttl_days", 90))
    threshold = int(th.get("outdated_score_threshold", 5))

    lead_id = int(lead_row["id"])
    freshness = assess_freshness(
        first_review_date=lead_row["first_review_date"],
        last_review_date=lead_row["last_review_date"],
        reviews_count=int(lead_row["reviews_count"] or 0),
        config=config,
        now=current,
    )
    next_pipeline_status, next_segment, trigger = determine_segment_after_audit(
        website_status=result.website_status,
        freshness=freshness,
        outdated_score=result.outdated_score,
        threshold=threshold,
        domain=result.domain,
        reasons=result.reasons,
    )

    conn.execute(
        """
        INSERT INTO site_audits (
            lead_id, domain, http_status, has_https, ssl_valid, has_viewport,
            has_horizontal_scroll, ttfb_ms, copyright_year, cms_or_builder,
            outdated_score, website_status, tech_error, details_json, audited_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            lead_id,
            result.domain,
            result.http_status,
            None if result.has_https is None else int(result.has_https),
            None if result.ssl_valid is None else int(result.ssl_valid),
            None if result.has_viewport is None else int(result.has_viewport),
            None if result.has_horizontal_scroll is None else int(result.has_horizontal_scroll),
            result.ttfb_ms,
            result.copyright_year,
            result.cms_or_builder,
            result.outdated_score,
            result.website_status,
            result.tech_error,
            json.dumps(
                {
                    "reasons": result.reasons,
                    "has_catalog_hints": result.has_catalog_hints,
                    "has_cta_hints": result.has_cta_hints,
                },
                ensure_ascii=False,
            ),
            now_iso,
        ),
    )

    skip_reason = "good_website_confirmed" if next_pipeline_status == "SKIP_GOOD_SITE" else None
    conn.execute(
        """
        UPDATE leads
        SET website_status = ?, pipeline_status = ?, skip_reason = ?, segment = ?,
            trigger_summary = ?, checked_at = ?, updated_at = ?
        WHERE id = ?
        """,
        (
            result.website_status,
            next_pipeline_status,
            skip_reason,
            next_segment,
            trigger,
            now_iso,
            now_iso,
            lead_id,
        ),
    )

    ttl = good_ttl if next_pipeline_status == "SKIP_GOOD_SITE" else cache_ttl
    expires_iso = utc_now_iso(current + timedelta(days=ttl))
    conn.execute(
        """
        UPDATE cache
        SET entity_status = ?, website_status = ?, checked_at = ?, expires_at = ?
        WHERE lead_id = ?
        """,
        (next_pipeline_status, result.website_status, now_iso, expires_iso, lead_id),
    )
    pseudo = config.get("pseudo_sites", {})
    pseudo_domains = {
        d.lower().strip()
        for grp in ("social", "link_aggregator", "marketplace_or_booking")
        for d in pseudo.get(grp, [])
    }
    dom_norm = normalize_domain(result.domain)
    if dom_norm and dom_norm not in pseudo_domains:
        conn.execute(
            """
            INSERT INTO cache (cache_key, key_type, entity_status, website_status, lead_id, checked_at, expires_at)
            VALUES (?, 'domain', ?, ?, ?, ?, ?)
            ON CONFLICT(cache_key) DO UPDATE SET
                entity_status = excluded.entity_status,
                website_status = excluded.website_status,
                lead_id = excluded.lead_id,
                checked_at = excluded.checked_at,
                expires_at = excluded.expires_at
            """,
            (f"domain:{dom_norm}", next_pipeline_status, result.website_status, lead_id, now_iso, expires_iso),
        )
    conn.commit()
    return {
        "lead_id": lead_id,
        "website_status": result.website_status,
        "pipeline_status": next_pipeline_status,
        "segment": next_segment,
        "outdated_score": result.outdated_score,
        "trigger": trigger,
    }


async def run_async_audit_batch(
    conn: sqlite3.Connection,
    config: dict[str, Any],
    city: str | None = None,
    niche: str | None = None,
    limit: int = 40,
    mobile_check: bool = False,
) -> dict[str, Any]:
    """Запускает Stage 3 async HTTP аудит по кандидатам с собственным доменом или подозрительным URL."""
    th = config.get("thresholds", {})
    concurrency = int(th.get("httpx_concurrency", 25))
    timeout_sec = float(th.get("httpx_timeout_sec", 6))

    clauses = [
        "pipeline_status IN ('NEW', 'PASSED')",
        "website_raw IS NOT NULL AND TRIM(website_raw) != ''",
        "website_status NOT IN ('SOCIAL_ONLY', 'LINK_AGGREGATOR_ONLY', 'MARKETPLACE_ONLY', 'GOOD_WEBSITE')",
    ]
    params: list[Any] = []
    if city:
        clauses.append("city = ?")
        params.append(city)
    if niche:
        clauses.append("niche = ?")
        params.append(niche)
    params.append(limit)

    rows = conn.execute(
        f"SELECT * FROM leads WHERE {' AND '.join(clauses)} ORDER BY id DESC LIMIT ?",
        params,
    ).fetchall()

    summary: dict[str, Any] = {
        "audited": 0,
        "outdated": 0,
        "broken": 0,
        "good_site_cached_90d": 0,
        "tech_errors": 0,
    }
    if not rows:
        return summary

    sem = asyncio.Semaphore(max(1, min(concurrency, 30)))
    with ThreadPoolExecutor(max_workers=max(1, min(concurrency, 25))) as executor:
        raw_results = await asyncio.gather(
            *[_fetch_one_async(str(r["website_raw"]), timeout_sec, sem, executor) for r in rows]
        )

    for row, fetched in zip(rows, raw_results):
        html_text = str(fetched.get("html") or "")
        final_url = str(fetched.get("final_url") or row["website_raw"])
        extracted = extract_social_contacts_from_html(html_text)
        if extracted:
            enrich_lead_missing_fields(
                conn,
                int(row["id"]),
                telegram=extracted.get("telegram"),
                whatsapp=extracted.get("whatsapp"),
                vk_url=extracted.get("vk_url"),
                instagram_url=extracted.get("instagram_url"),
            )

        freshness = assess_freshness(
            first_review_date=row["first_review_date"],
            last_review_date=row["last_review_date"],
            reviews_count=int(row["reviews_count"] or 0),
            config=config,
        )
        audit = evaluate_audit_signals(
            url=final_url,
            html=html_text,
            http_status=fetched.get("http_status"),
            has_https=bool(fetched.get("has_https")),
            ssl_valid=bool(fetched.get("ssl_valid")),
            ttfb_ms=fetched.get("ttfb_ms"),
            config=config,
            is_active_business=freshness.is_active_business or (row["reviews_count"] or 0) > 0,
            tech_error=fetched.get("tech_error"),
        )

        # Выборочный 2-й фильтр (Playwright 390x844) только для пограничных сайтов
        if mobile_check and audit.website_status == "GOOD_WEBSITE" and audit.outdated_score >= 2:
            loop = asyncio.get_running_loop()
            overflow = await loop.run_in_executor(None, run_playwright_mobile_check, final_url)
            if overflow is True:
                audit = evaluate_audit_signals(
                    url=final_url,
                    html=html_text,
                    http_status=fetched.get("http_status"),
                    has_https=bool(fetched.get("has_https")),
                    ssl_valid=bool(fetched.get("ssl_valid")),
                    ttfb_ms=fetched.get("ttfb_ms"),
                    config=config,
                    is_active_business=freshness.is_active_business or (row["reviews_count"] or 0) > 0,
                    has_horizontal_scroll=True,
                )

        save_audit_to_db(conn, row, audit, config)
        summary["audited"] += 1
        if audit.website_status == "OUTDATED_WEBSITE":
            summary["outdated"] += 1
        elif audit.website_status == "BROKEN_WEBSITE":
            summary["broken"] += 1
        elif audit.website_status == "GOOD_WEBSITE":
            summary["good_site_cached_90d"] += 1
        elif audit.website_status.startswith("TECH_"):
            summary["tech_errors"] += 1

    return summary
