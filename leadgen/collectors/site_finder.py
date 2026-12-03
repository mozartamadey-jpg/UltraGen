"""Модуль поиска и верификации реальных сайтов компаний (Этап 2/3, без платных API).

Решает две задачи:
1. Находит реальный рабочий сайт компании, если в картах указан только VK/Taplink/Avito,
   битый старый поддомен (например *.tilda.ws с 404) или сайт вообще не заполнен.
2. Извлекает недостающие контакты (Telegram / WhatsApp / VK / Instagram) со страниц компании
   и верифицирует найденный сайт перед пересчётом аудита и скоринга.
"""

from __future__ import annotations

import base64
import importlib.util
import json
import os
import re
import sqlite3
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, quote_plus, urljoin, urlparse
from urllib.request import Request, urlopen

from leadgen.db import enrich_lead_missing_fields, utc_now, utc_now_iso
from leadgen.normalize import (
    extract_social_contacts_from_html,
    normalize_domain,
    normalize_name,
    normalize_phone,
)
from leadgen.pipeline.freshness import assess_freshness
from leadgen.pipeline.scorer import score_leads_in_db
from leadgen.pipeline.site_auditor import (
    PARKED_MARKERS,
    AuditResult,
    evaluate_audit_signals,
    fetch_public_url_sync,
    is_captcha_wall,
    save_audit_to_db,
)

# Каталоги, агрегаторы, карты и отзовики, которые не являются сайтом самой компании
EXCLUDED_DISCOVERY_DOMAINS = {
    "2gis.ru",
    "yandex.ru",
    "yandex.com",
    "ya.ru",
    "google.com",
    "google.ru",
    "bing.com",
    "duckduckgo.com",
    "cataloxy.ru",
    "zoon.ru",
    "flamp.ru",
    "yell.ru",
    "rusprofile.ru",
    "list-org.com",
    "companies.rbc.ru",
    "sbis.ru",
    "checko.ru",
    "orgzz.ru",
    "asktel.ru",
    "spravker.ru",
    "sprav.co",
    "2pos.ru",
    "jsprav.ru",
    "yp.ru",
    "firmika.ru",
    "kleos.ru",
    "otzovik.com",
    "irecommend.ru",
    "mebelfirm.ru",
    "101-magazin.ru",
    "katalog-mebeli.ru",
    "spravka.city",
    "gmstar.ru",
    "orgpage.ru",
    "b2b-project.ru",
    "avito.ru",
    "youla.ru",
    "ozon.ru",
    "wildberries.ru",
    "profi.ru",
    "vk.com",
    "vk.ru",
    "t.me",
    "telegram.me",
    "wa.me",
    "api.whatsapp.com",
    "instagram.com",
    "ok.ru",
    "youtube.com",
    "youtu.be",
    "dzen.ru",
    "wikipedia.org",
    "taplink.cc",
    "mssg.me",
    "linktr.ee",
    "hipolink.net",
    "hipolink.me",
    "meconnect.ru",
    "aqulas.ru",
    "yclients.com",
    "dikidi.net",
    "dikidi.ru",
}

GENERIC_NICHE_TOKENS = {
    "кухни",
    "кухня",
    "кухонь",
    "мебель",
    "мебели",
    "мебельная",
    "мебельный",
    "мебельное",
    "производство",
    "мастерская",
    "ателье",
    "салон",
    "студия",
    "фабрика",
    "компания",
    "магазин",
    "заказ",
    "на",
    "по",
    "и",
    "в",
    "екб",
    "екатеринбург",
}

_TRANSLIT_MAP = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "e",
    "ж": "zh", "з": "z", "и": "i", "й": "y", "к": "k", "л": "l", "м": "m",
    "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u",
    "ф": "f", "х": "h", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "sch",
    "ъ": "", "ы": "y", "ь": "", "э": "e", "ю": "yu", "я": "ya",
}

_SEARCH_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "ru-RU,ru;q=0.9,en;q=0.8",
}


@dataclass
class SearchCandidate:
    url: str
    domain: str
    title: str = ""
    snippet: str = ""
    origin: str = "search"  # page_link | searxng | ddg_lite | bing


@dataclass
class SiteDiscoveryResult:
    lead_id: int | None
    found_url: str | None = None
    found_domain: str | None = None
    match_score: int = 0
    match_reasons: list[str] = field(default_factory=list)
    audit: AuditResult | None = None
    extracted_contacts: dict[str, str] = field(default_factory=dict)
    search_succeeded: bool = False
    candidates_checked: int = 0
    source_origin: str | None = None


def transliterate_ru(text: str) -> list[str]:
    """Возвращает варианты латинской транслитерации русского токена (включая v/w, c/k)."""
    low = text.lower().strip()
    base = "".join(_TRANSLIT_MAP.get(ch, ch) for ch in low)
    base = re.sub(r"[^a-z0-9]", "", base)
    if not base:
        return []
    variants = {base}
    if "k" in base:
        variants.add(base.replace("k", "c"))
    if "v" in base:
        variants.add(base.replace("v", "w"))
    if "y" in base:
        variants.add(base.replace("y", "i"))
    return sorted(variants)


def extract_brand_tokens(name: str) -> list[str]:
    """Выделяет значимые брендовые слова из названия компании."""
    norm = normalize_name(name)
    tokens = [t for t in norm.split() if len(t) >= 3 and t not in GENERIC_NICHE_TOKENS]
    if not tokens:
        tokens = [t for t in norm.split() if len(t) >= 2]
    return tokens


def _is_excluded_domain(domain: str | None, exclude_domain: str | None = None) -> bool:
    if not domain:
        return True
    d = domain.lower().strip()
    if exclude_domain and (d == exclude_domain.lower() or d.endswith("." + exclude_domain.lower())):
        return True
    for ex in EXCLUDED_DISCOVERY_DOMAINS:
        if d == ex or d.endswith("." + ex):
            return True
    return False


def extract_external_links_from_html(
    html: str, base_url: str, exclude_domain: str | None = None
) -> list[str]:
    """Извлекает внешние ссылки на потенциальный сайт компании со страницы (VK, Taplink и др.)."""
    if not html:
        return []
    seen_domains: set[str] = set()
    urls: list[str] = []
    for m in re.finditer(r'href\s*=\s*["\'](https?://[^"\'\s<>]+)["\']', html[:200_000], re.I):
        raw = m.group(1).strip()
        dom = normalize_domain(raw)
        if not dom or dom in seen_domains:
            continue
        if _is_excluded_domain(dom, exclude_domain=exclude_domain):
            continue
        base_dom = normalize_domain(base_url)
        if base_dom and dom == base_dom:
            continue
        if any(raw.lower().endswith(ext) for ext in (".css", ".js", ".png", ".jpg", ".svg", ".ico", ".woff2")):
            continue
        seen_domains.add(dom)
        urls.append(raw)
    return urls[:8]


def build_site_search_queries(
    name: str, city: str, niche: str, phone: str | None = None
) -> list[str]:
    """Формирует компактный набор запросов для поиска реального сайта компании."""
    brand_tokens = extract_brand_tokens(name)
    brand_phrase = " ".join(brand_tokens) if brand_tokens else normalize_name(name) or name
    niche_word = (niche or "").split()[0].lower() if niche else ""
    queries: list[str] = []

    if name.strip():
        queries.append(f"{name.strip()} {city}")
    if brand_phrase:
        niche_hint = "мебельная фабрика" if "кухн" in (niche or "").lower() else niche_word
        q2 = f"{brand_phrase} {niche_hint} {city}".strip()
        if q2 not in queries:
            queries.append(q2)
    if brand_phrase and brand_phrase != name.strip().lower():
        q3 = f"{brand_phrase} {city} сайт".strip()
        if q3 not in queries:
            queries.append(q3)

    norm_phone = normalize_phone(phone)
    if norm_phone and len(norm_phone) >= 8:
        digits = re.sub(r"\D+", "", norm_phone)
        last7 = digits[-7:]
        formatted = f"{last7[:3]}-{last7[3:5]}-{last7[5:]}"
        queries.append(f'"{formatted}" {city}')

    return queries[:3]


def _http_search_request(url: str, data: dict[str, str] | None = None, timeout: float = 10.0) -> tuple[int, str]:
    if importlib.util.find_spec("httpx"):
        import httpx  # type: ignore

        with httpx.Client(timeout=timeout, follow_redirects=True, headers=_SEARCH_HEADERS) as client:
            resp = client.post(url, data=data) if data is not None else client.get(url)
            return resp.status_code, resp.text

    from urllib.parse import urlencode

    encoded = urlencode(data).encode("utf-8") if data is not None else None
    req = Request(url, data=encoded, headers=_SEARCH_HEADERS, method="POST" if data else "GET")
    with urlopen(req, timeout=timeout) as resp:
        return int(resp.status), resp.read(250_000).decode("utf-8", errors="replace")


def parse_ddg_lite_html(html: str) -> list[SearchCandidate]:
    """Парсит выдачу DuckDuckGo Lite без обязательной зависимости от внешних SDK."""
    if not html:
        return []
    candidates: list[SearchCandidate] = []
    if importlib.util.find_spec("bs4"):
        from bs4 import BeautifulSoup  # type: ignore

        soup = BeautifulSoup(html, "html.parser")
        for a in soup.select("a.result-link"):
            href = str(a.get("href") or "").strip()
            title = a.get_text(" ", strip=True)
            dom = normalize_domain(href)
            if not dom:
                continue
            snippet = ""
            tr = a.find_parent("tr")
            if tr and tr.find_next_sibling("tr"):
                sn_td = tr.find_next_sibling("tr").select_one("td.result-snippet")
                if sn_td:
                    snippet = sn_td.get_text(" ", strip=True)
            candidates.append(SearchCandidate(url=href, domain=dom, title=title, snippet=snippet, origin="ddg_lite"))
        return candidates

    for m in re.finditer(r'<a[^>]+class=["\'][^"\']*result-link[^"\']*["\'][^>]+href=["\']([^"\']+)["\'][^>]*>(.*?)</a>', html, re.I | re.S):
        href = m.group(1).strip()
        title = re.sub(r"<[^>]+>", " ", m.group(2)).strip()
        dom = normalize_domain(href)
        if dom:
            candidates.append(SearchCandidate(url=href, domain=dom, title=title, origin="ddg_lite"))
    return candidates


def _decode_bing_redirect(href: str) -> str:
    if "bing.com/ck/a" not in href:
        return href
    qs = parse_qs(urlparse(href).query)
    u = qs.get("u", [""])[0]
    if u.startswith("a1"):
        raw = u[2:]
        raw += "=" * (-len(raw) % 4)
        try:
            return base64.urlsafe_b64decode(raw).decode("utf-8", errors="ignore") or href
        except Exception:
            return href
    return href


def parse_bing_html(html: str) -> list[SearchCandidate]:
    """Парсит органическую выдачу Bing."""
    if not html or not importlib.util.find_spec("bs4"):
        return []
    from bs4 import BeautifulSoup  # type: ignore

    soup = BeautifulSoup(html, "html.parser")
    candidates: list[SearchCandidate] = []
    for li in soup.select("li.b_algo"):
        a = li.select_one("h2 a")
        if not a:
            continue
        href = _decode_bing_redirect(str(a.get("href") or "").strip())
        dom = normalize_domain(href)
        if not dom:
            continue
        title = a.get_text(" ", strip=True)
        snip_el = li.select_one(".b_caption p")
        snippet = snip_el.get_text(" ", strip=True) if snip_el else ""
        candidates.append(SearchCandidate(url=href, domain=dom, title=title, snippet=snippet, origin="bing"))
    return candidates


def search_web_candidates(
    queries: list[str],
    exclude_domain: str | None = None,
    searxng_url: str | None = None,
    max_candidates: int = 5,
) -> tuple[list[SearchCandidate], bool]:
    """Ищет кандидатов сайтов через SearXNG (если задан) -> DuckDuckGo Lite -> Bing."""
    sx_url = (searxng_url or os.environ.get("SEARXNG_URL") or "").strip().rstrip("/")
    seen_domains: set[str] = set()
    collected: list[SearchCandidate] = []
    search_ok = False

    def _add_candidates(raw_list: list[SearchCandidate]) -> None:
        for cand in raw_list:
            if len(collected) >= max_candidates:
                break
            if _is_excluded_domain(cand.domain, exclude_domain=exclude_domain):
                continue
            if cand.domain in seen_domains:
                continue
            seen_domains.add(cand.domain)
            collected.append(cand)

    for idx, q in enumerate(queries):
        if len(collected) >= max_candidates:
            break
        if sx_url:
            try:
                status, body = _http_search_request(
                    f"{sx_url}/search?q={quote_plus(q)}&format=json&language=ru",
                    timeout=5.0,
                )
                if status == 200:
                    search_ok = True
                    payload = json.loads(body)
                    sx_items = [
                        SearchCandidate(
                            url=str(r.get("url") or ""),
                            domain=normalize_domain(r.get("url")) or "",
                            title=str(r.get("title") or ""),
                            snippet=str(r.get("content") or ""),
                            origin="searxng",
                        )
                        for r in (payload.get("results") or [])
                        if isinstance(r, dict)
                    ]
                    _add_candidates([c for c in sx_items if c.domain])
                    if collected:
                        continue
            except Exception:
                pass

        # DuckDuckGo Lite
        ddg_found_any = False
        try:
            if idx > 0:
                time.sleep(0.25)
            status, body = _http_search_request(
                "https://lite.duckduckgo.com/lite/",
                data={"q": q, "kl": "ru-ru"},
                timeout=6.0,
            )
            if status in (200, 202):
                parsed = parse_ddg_lite_html(body)
                if parsed:
                    search_ok = True
                    ddg_found_any = True
                    _add_candidates(parsed)
        except (HTTPError, URLError, TimeoutError, Exception):
            pass

        # Fallback: Bing (только если DDG ничего не вернул по этому запросу)
        if not ddg_found_any:
            try:
                status, body = _http_search_request(
                    f"https://www.bing.com/search?q={quote_plus(q)}&setlang=ru&cc=RU",
                    timeout=6.0,
                )
                if status == 200:
                    parsed_b = parse_bing_html(body)
                    if parsed_b:
                        search_ok = True
                        _add_candidates(parsed_b)
            except Exception:
                pass

    return collected, search_ok


def verify_candidate_ownership(
    *,
    candidate: SearchCandidate,
    final_url: str,
    html: str,
    lead: dict[str, Any],
) -> tuple[int, list[str]]:
    """Проверяет, принадлежит ли найденный сайт именно этой компании (anti-namesake guard)."""
    score = 0
    reasons: list[str] = []
    html_low = html[:120_000].lower()
    snip_low = f"{candidate.title} {candidate.snippet}".lower()
    final_dom = normalize_domain(final_url) or candidate.domain

    title_match = re.search(r"<title[^>]*>(.*?)</title>", html[:30_000], re.I | re.S)
    title_text = re.sub(r"\s+", " ", title_match.group(1)).strip().lower() if title_match else ""
    h1_match = re.search(r"<h1[^>]*>(.*?)</h1>", html[:50_000], re.I | re.S)
    h1_text = re.sub(r"<[^>]+>", " ", h1_match.group(1)).strip().lower() if h1_match else ""
    heading_text = f"{title_text} {h1_text}"

    # 1. Совпадение телефона на сайте (+6)
    norm_phone = normalize_phone(lead.get("normalized_phone") or lead.get("phone") or lead.get("raw_phone"))
    if norm_phone:
        digits_phone = re.sub(r"\D+", "", norm_phone)
        html_digits = re.sub(r"\D+", "", html[:120_000])
        if (len(digits_phone) >= 10 and digits_phone[-10:] in html_digits) or (
            len(digits_phone) >= 7 and digits_phone[-7:] in html_digits
        ):
            score += 6
            reasons.append("совпал телефон компании (+6)")

    # 2. Совпадение соцсети/мессенджера компании в HTML (+5)
    for col in ("telegram", "vk_url", "instagram_url"):
        val = str(lead.get(col) or "").strip().lower()
        handle = val.rsplit("/", 1)[-1].lstrip("@") if val else ""
        if len(handle) >= 4 and handle in html_low:
            score += 5
            reasons.append(f"найдена ссылка {col}:{handle} (+5)")
            break

    # 3. Совпадение улицы/дома из адреса (+4)
    address = str(lead.get("address") or "").strip().lower()
    if address:
        addr_tokens = [t for t in re.findall(r"[а-яёa-z0-9]+", address) if len(t) >= 4 and t not in ("улица", "проспект", "переулок", "бульвар")]
        house_nums = re.findall(r"\b\d+[а-яa-z]?\b", address)
        if addr_tokens and house_nums and any(t in html_low for t in addr_tokens) and any(h in html_low for h in house_nums):
            score += 4
            reasons.append("совпал адрес на сайте (+4)")

    # 4. Бренд-токен в домене или заголовке + контекст ниши/города
    brand_tokens = extract_brand_tokens(str(lead.get("name") or ""))
    city = str(lead.get("city") or "").strip().lower()
    city_stem = city[:6] if len(city) >= 6 else city
    niche_tokens = [t[:4] for t in re.findall(r"[а-яёa-z]+", str(lead.get("niche") or "").lower()) if len(t) >= 4]
    if "кухн" in str(lead.get("niche") or "").lower():
        niche_tokens.extend(["кухн", "мебел"])

    dom_matched = False
    for tok in brand_tokens:
        trans = transliterate_ru(tok)
        if any(len(v) >= 4 and v in final_dom for v in trans) or (len(tok) >= 4 and tok in final_dom):
            dom_matched = True
            break

    niche_match = any(nt in heading_text or nt in html_low[:30_000] or nt in snip_low for nt in niche_tokens)
    city_match = bool(city_stem and (city_stem in html_low or city_stem in snip_low or city_stem in candidate.url.lower()))

    if dom_matched and niche_match:
        score += 4
        reasons.append(f"бренд и ниша в домене {final_dom} (+4)")
    elif dom_matched and city_match:
        score += 3
        reasons.append(f"бренд в домене {final_dom} и город (+3)")
    elif brand_tokens and any(tok in heading_text for tok in brand_tokens if len(tok) >= 4) and niche_match:
        url_path = (urlparse(final_url).path or "/").strip("/")
        # Чужой домен с глубоким путём каталога/статьи (напр. boyard.biz/catalog/...) не считаем сайтом компании
        if not url_path or url_path in ("index.html", "index.php", "about", "contacts", "kontakty"):
            score += 3
            reasons.append("бренд и ниша на главной странице (+3)")
        else:
            score += 1
            reasons.append("совпадение на внутренней странице стороннего домена (+1)")

    if city_match and score > 0:
        score += 1
        reasons.append(f"подтверждён город {lead.get('city')} (+1)")

    return score, reasons


def _rank_candidate_priority(cand: SearchCandidate, brand_tokens: list[str]) -> tuple[int, int]:
    """Сортирует кандидатов: сначала домены с брендом, затем по наличию бренда в заголовке."""
    dom = cand.domain.lower()
    title_low = f"{cand.title} {cand.snippet}".lower()
    dom_hit = 0
    for tok in brand_tokens:
        if (len(tok) >= 4 and tok in dom) or any(len(v) >= 4 and v in dom for v in transliterate_ru(tok)):
            dom_hit = 2
            break
    title_hit = 1 if any(len(tok) >= 3 and tok in title_low for tok in brand_tokens) else 0
    origin_bonus = 1 if cand.origin == "page_link" else 0
    return (-(dom_hit * 2 + title_hit + origin_bonus), len(dom))


def discover_lead_website(
    lead: dict[str, Any],
    config: dict[str, Any],
    searxng_url: str | None = None,
    timeout_sec: float = 6.0,
) -> SiteDiscoveryResult:
    """Ищет реальный рабочий сайт компании (из её страниц и через веб-поиск) и аудирует его."""
    lead_id = int(lead["id"]) if lead.get("id") is not None else None
    current_domain = normalize_domain(lead.get("website_raw"))
    result = SiteDiscoveryResult(lead_id=lead_id)
    candidates: list[SearchCandidate] = []
    seen_domains: set[str] = set()

    # 1. Проверяем уже известные страницы компании (VK / Taplink / текущий URL), чтобы извлечь внешние ссылки и контакты
    for raw_link in (lead.get("website_raw"), lead.get("vk_url")):
        if not raw_link:
            continue
        fetched_own = fetch_public_url_sync(str(raw_link), timeout_sec=min(timeout_sec, 4.0))
        html_own = str(fetched_own.get("html") or "")
        if html_own:
            contacts = extract_social_contacts_from_html(html_own)
            for k, v in contacts.items():
                result.extracted_contacts.setdefault(k, v)
            for ext_url in extract_external_links_from_html(
                html_own, str(fetched_own.get("final_url") or raw_link), exclude_domain=current_domain
            ):
                dom = normalize_domain(ext_url)
                if dom and dom not in seen_domains:
                    seen_domains.add(dom)
                    candidates.append(SearchCandidate(url=ext_url, domain=dom, origin="page_link"))

    # 2. Веб-поиск по названию, городу, нише и телефону
    queries = build_site_search_queries(
        name=str(lead.get("name") or ""),
        city=str(lead.get("city") or ""),
        niche=str(lead.get("niche") or ""),
        phone=lead.get("normalized_phone") or lead.get("raw_phone") or lead.get("phone"),
    )
    searched, search_ok = search_web_candidates(
        queries,
        exclude_domain=current_domain,
        searxng_url=searxng_url,
        max_candidates=6,
    )
    result.search_succeeded = search_ok
    for cand in searched:
        if cand.domain not in seen_domains:
            seen_domains.add(cand.domain)
            candidates.append(cand)

    # Приоритизируем домены с совпадением бренда и проверяем кандидатов параллельно
    brand_tokens = extract_brand_tokens(str(lead.get("name") or ""))
    candidates.sort(key=lambda c: _rank_candidate_priority(c, brand_tokens))
    top_candidates = candidates[:5]

    fetched_list: list[dict[str, Any]] = []
    if top_candidates:
        with ThreadPoolExecutor(max_workers=min(5, len(top_candidates))) as pool:
            fetched_list = list(
                pool.map(lambda c: fetch_public_url_sync(c.url, timeout_sec=max(timeout_sec, 7.0)), top_candidates)
            )

    # 3. Верифицируем полученные ответы
    best: tuple[int, SearchCandidate, dict[str, Any], list[str]] | None = None
    for cand, fetched in zip(top_candidates, fetched_list):
        result.candidates_checked += 1
        http_status = fetched.get("http_status")
        html = str(fetched.get("html") or "")
        if fetched.get("tech_error") or (http_status is not None and http_status >= 400):
            continue
        if is_captcha_wall(html) or any(m in html[:60_000].lower() for m in PARKED_MARKERS):
            continue

        final_url = str(fetched.get("final_url") or cand.url)
        final_dom = normalize_domain(final_url)
        if _is_excluded_domain(final_dom, exclude_domain=current_domain):
            continue

        match_score, reasons = verify_candidate_ownership(
            candidate=cand,
            final_url=final_url,
            html=html,
            lead=lead,
        )
        if match_score >= 4 and (best is None or match_score > best[0]):
            best = (match_score, cand, fetched, reasons)
            if match_score >= 6:
                break

    if best:
        match_score, cand, fetched, reasons = best
        final_url = str(fetched.get("final_url") or cand.url)
        html = str(fetched.get("html") or "")
        for k, v in extract_social_contacts_from_html(html).items():
            result.extracted_contacts.setdefault(k, v)

        freshness = assess_freshness(
            first_review_date=lead.get("first_review_date"),
            last_review_date=lead.get("last_review_date"),
            reviews_count=int(lead.get("reviews_count") or 0),
            config=config,
        )
        audit = evaluate_audit_signals(
            url=final_url,
            html=html,
            http_status=fetched.get("http_status"),
            has_https=bool(fetched.get("has_https")),
            ssl_valid=bool(fetched.get("ssl_valid")),
            ttfb_ms=fetched.get("ttfb_ms"),
            config=config,
            is_active_business=freshness.is_active_business or int(lead.get("reviews_count") or 0) > 0,
            tech_error=fetched.get("tech_error"),
        )
        result.found_url = final_url
        result.found_domain = audit.domain
        result.match_score = match_score
        result.match_reasons = reasons
        result.audit = audit
        result.source_origin = cand.origin

    return result


def run_site_discovery_batch(
    conn: sqlite3.Connection,
    config: dict[str, Any],
    city: str | None = None,
    niche: str | None = None,
    limit: int | None = None,
    lead_id: int | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Ищет реальные/другие сайты для отобранных лидов и обновляет БД + аудит + скоринг."""
    current = now or utc_now()
    now_iso = utc_now_iso(current)
    max_items = int(limit or config.get("limits", {}).get("web_recheck_top_n", 40))
    timeout_sec = float(config.get("thresholds", {}).get("httpx_timeout_sec", 6))

    if lead_id is not None:
        rows = conn.execute("SELECT * FROM leads WHERE id = ?", (int(lead_id),)).fetchall()
    else:
        clauses = [
            "pipeline_status IN ('NEW', 'PASSED')",
            "website_status IN ('UNKNOWN', 'SOCIAL_ONLY', 'LINK_AGGREGATOR_ONLY', 'MARKETPLACE_ONLY', 'BROKEN_WEBSITE', 'OUTDATED_WEBSITE', 'TECH_HTTP_403', 'TECH_ACCESS_ERROR', 'TECH_TIMEOUT', 'TECH_CAPTCHA')",
        ]
        params: list[Any] = []
        if city:
            clauses.append("city = ?")
            params.append(city)
        if niche:
            clauses.append("niche = ?")
            params.append(niche)
        params.append(max_items)
        rows = conn.execute(
            f"SELECT * FROM leads WHERE {' AND '.join(clauses)} ORDER BY score DESC, id ASC LIMIT ?",
            params,
        ).fetchall()

    summary: dict[str, Any] = {
        "checked": 0,
        "found_other_site": 0,
        "skipped_good_site": 0,
        "updated_outdated_site": 0,
        "confirmed_no_website": 0,
        "contacts_enriched": 0,
        "matches": [],
    }
    if not rows:
        return summary

    for row in rows:
        lead_d = dict(row)
        disc = discover_lead_website(lead_d, config, timeout_sec=max(6.0, timeout_sec))
        summary["checked"] += 1

        if disc.extracted_contacts:
            changed = enrich_lead_missing_fields(
                conn,
                int(row["id"]),
                telegram=disc.extracted_contacts.get("telegram"),
                whatsapp=disc.extracted_contacts.get("whatsapp"),
                vk_url=disc.extracted_contacts.get("vk_url"),
                instagram_url=disc.extracted_contacts.get("instagram_url"),
                now_iso=now_iso,
            )
            if changed:
                summary["contacts_enriched"] += 1

        if disc.found_url and disc.audit:
            conn.execute(
                "UPDATE leads SET website_raw = ?, domain = ?, updated_at = ? WHERE id = ?",
                (disc.found_url, disc.audit.domain, now_iso, int(row["id"])),
            )
            conn.commit()
            refreshed_row = conn.execute("SELECT * FROM leads WHERE id = ?", (int(row["id"]),)).fetchone()
            saved = save_audit_to_db(conn, refreshed_row, disc.audit, config, now=current)
            summary["found_other_site"] += 1
            if saved["pipeline_status"] == "SKIP_GOOD_SITE":
                summary["skipped_good_site"] += 1
            elif saved["website_status"] in ("OUTDATED_WEBSITE", "BROKEN_WEBSITE"):
                summary["updated_outdated_site"] += 1
            summary["matches"].append(
                {
                    "lead_id": int(row["id"]),
                    "name": row["name"],
                    "previous_website": row["website_raw"],
                    "found_url": disc.found_url,
                    "website_status": saved["website_status"],
                    "pipeline_status": saved["pipeline_status"],
                    "match_score": disc.match_score,
                    "reasons": disc.match_reasons,
                }
            )
        elif disc.search_succeeded and not row["website_raw"] and row["website_status"] == "UNKNOWN":
            conn.execute(
                "UPDATE leads SET website_status = 'NO_WEBSITE_CONFIRMED', updated_at = ? WHERE id = ?",
                (now_iso, int(row["id"])),
            )
            conn.commit()
            summary["confirmed_no_website"] += 1

    score_leads_in_db(conn, config, city=city, niche=niche, now=current)
    return summary
