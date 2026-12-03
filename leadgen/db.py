"""SQLite-хранилище, миграции, антидубль и 60/90-дневный кэш (Этап 1)."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from leadgen.normalize import (
    classify_website_url,
    normalize_domain,
    normalize_name,
    normalize_phone,
    normalize_social_handle,
)

PIPELINE_STATUSES = (
    "NEW",
    "PASSED",
    "SKIP_GOOD_SITE",
    "SKIP_DEAD",
    "SKIP_CHAIN",
    "SKIP_NO_CONTACT",
    "SENT",
)

WEBSITE_STATUSES = (
    "NO_WEBSITE_CONFIRMED",
    "SOCIAL_ONLY",
    "LINK_AGGREGATOR_ONLY",
    "MARKETPLACE_ONLY",
    "BROKEN_WEBSITE",
    "OUTDATED_WEBSITE",
    "GOOD_WEBSITE",
    "UNKNOWN",
    "TECH_HTTP_403",
    "TECH_CAPTCHA",
    "TECH_TIMEOUT",
    "TECH_ACCESS_ERROR",
)

MIGRATIONS: list[tuple[int, str, str]] = [
    (
        1,
        "init_core_tables",
        """
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            applied_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS leads (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            source TEXT NOT NULL DEFAULT 'manual',
            source_id TEXT,
            name TEXT NOT NULL,
            normalized_name TEXT NOT NULL,
            city TEXT NOT NULL,
            niche TEXT NOT NULL,
            address TEXT,
            raw_phone TEXT,
            normalized_phone TEXT,
            website_raw TEXT,
            domain TEXT,
            website_status TEXT NOT NULL DEFAULT 'UNKNOWN',
            social_handle TEXT,
            telegram TEXT,
            whatsapp TEXT,
            vk_url TEXT,
            instagram_url TEXT,
            rating REAL,
            reviews_count INTEGER DEFAULT 0,
            first_review_date TEXT,
            last_review_date TEXT,
            segment TEXT,
            pipeline_status TEXT NOT NULL DEFAULT 'NEW',
            skip_reason TEXT,
            score INTEGER NOT NULL DEFAULT 0,
            trigger_summary TEXT,
            branch_count INTEGER NOT NULL DEFAULT 1,
            raw_json TEXT,
            created_at TEXT NOT NULL,
            checked_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS site_audits (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            lead_id INTEGER NOT NULL,
            domain TEXT,
            http_status INTEGER,
            has_https INTEGER,
            ssl_valid INTEGER,
            has_viewport INTEGER,
            has_horizontal_scroll INTEGER,
            ttfb_ms INTEGER,
            copyright_year INTEGER,
            cms_or_builder TEXT,
            outdated_score INTEGER NOT NULL DEFAULT 0,
            website_status TEXT NOT NULL DEFAULT 'UNKNOWN',
            tech_error TEXT,
            details_json TEXT,
            audited_at TEXT NOT NULL,
            FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS cache (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            cache_key TEXT NOT NULL UNIQUE,
            key_type TEXT NOT NULL,
            entity_status TEXT NOT NULL,
            website_status TEXT NOT NULL DEFAULT 'UNKNOWN',
            lead_id INTEGER,
            checked_at TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS outreach_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            lead_id INTEGER NOT NULL,
            channel TEXT NOT NULL,
            message_text TEXT,
            status TEXT NOT NULL DEFAULT 'DRAFT',
            sent_at TEXT NOT NULL,
            FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_leads_source_id ON leads(source, source_id);
        CREATE INDEX IF NOT EXISTS idx_leads_phone ON leads(normalized_phone);
        CREATE INDEX IF NOT EXISTS idx_leads_domain ON leads(domain);
        CREATE INDEX IF NOT EXISTS idx_leads_social ON leads(social_handle);
        CREATE INDEX IF NOT EXISTS idx_leads_name_city ON leads(normalized_name, city);
        CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(pipeline_status);
        CREATE INDEX IF NOT EXISTS idx_leads_city_niche ON leads(city, niche);
        CREATE INDEX IF NOT EXISTS idx_cache_key_expires ON cache(cache_key, expires_at);
        """,
    ),
    (
        2,
        "add_collection_runs_table",
        """
        CREATE TABLE IF NOT EXISTS collection_runs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            source TEXT NOT NULL,
            city TEXT NOT NULL,
            niche TEXT NOT NULL,
            status TEXT NOT NULL,
            collected INTEGER NOT NULL DEFAULT 0,
            inserted INTEGER NOT NULL DEFAULT 0,
            cached INTEGER NOT NULL DEFAULT 0,
            passed INTEGER NOT NULL DEFAULT 0,
            note TEXT,
            ran_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_collection_runs_ran_at ON collection_runs(ran_at DESC);
        """,
    ),
]


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def utc_now_iso(now: datetime | None = None) -> str:
    return (now or utc_now()).replace(microsecond=0).isoformat()


def parse_iso_date(value: str | None) -> datetime | None:
    if not value:
        return None
    raw = value.strip()
    if not raw:
        return None
    try:
        if len(raw) == 10:
            return datetime.strptime(raw, "%Y-%m-%d").replace(tzinfo=timezone.utc)
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except ValueError:
        return None


def connect_db(db_path: str | Path) -> sqlite3.Connection:
    path = Path(db_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    return conn


def init_db(db_path: str | Path) -> sqlite3.Connection:
    conn = connect_db(db_path)
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            applied_at TEXT NOT NULL
        );
        """
    )
    applied = {
        row["version"]
        for row in conn.execute("SELECT version FROM schema_migrations").fetchall()
    }
    now_iso = utc_now_iso()
    for version, name, sql in MIGRATIONS:
        if version not in applied:
            conn.executescript(sql)
            conn.execute(
                "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
                (version, name, now_iso),
            )
            conn.commit()
    return conn


def build_dedup_keys(
    source: str,
    source_id: str | None,
    normalized_phone: str | None,
    domain: str | None,
    social_handle: str | None,
    normalized_name: str,
    city: str,
    website_status: str,
) -> list[tuple[str, str]]:
    """Строит список ключей дедупликации (key_type, cache_key)."""
    keys: list[tuple[str, str]] = []
    if source_id:
        keys.append(("source_id", f"src:{source.lower()}:{source_id.strip()}"))
    if normalized_phone:
        keys.append(("phone", f"phone:{normalized_phone}"))
    # Псевдосайты (vk.com, t.me, taplink.cc) не должны склеивать разные компании по домену.
    if domain and website_status not in (
        "SOCIAL_ONLY",
        "LINK_AGGREGATOR_ONLY",
        "MARKETPLACE_ONLY",
    ):
        keys.append(("domain", f"domain:{domain}"))
    if social_handle:
        keys.append(("social_handle", f"social:{social_handle}"))
    if normalized_name and city:
        keys.append(("name_city", f"name_city:{city.strip().lower()}:{normalized_name}"))
    return keys


def find_fresh_cache_hit(
    conn: sqlite3.Connection,
    keys: list[tuple[str, str]],
    now: datetime | None = None,
) -> dict[str, Any] | None:
    """Возвращает запись кэша, если хотя бы один ключ ещё не истёк."""
    if not keys:
        return None
    now_iso = utc_now_iso(now)
    placeholders = ",".join("?" for _ in keys)
    cache_keys = [k[1] for k in keys]
    row = conn.execute(
        f"""
        SELECT cache_key, key_type, entity_status, website_status, lead_id, checked_at, expires_at
        FROM cache
        WHERE cache_key IN ({placeholders})
          AND expires_at > ?
        ORDER BY checked_at DESC
        LIMIT 1
        """,
        (*cache_keys, now_iso),
    ).fetchone()
    return dict(row) if row else None


def save_cache_keys(
    conn: sqlite3.Connection,
    keys: list[tuple[str, str]],
    entity_status: str,
    website_status: str,
    lead_id: int | None,
    ttl_days: int,
    now: datetime | None = None,
) -> None:
    current = now or utc_now()
    checked_iso = utc_now_iso(current)
    expires_iso = utc_now_iso(current + timedelta(days=ttl_days))
    for key_type, cache_key in keys:
        # name_city не кладём в жёсткий кэш-блок для филиалов, чтобы считать branch_count (>2 -> SKIP_CHAIN)
        if key_type == "name_city":
            continue
        conn.execute(
            """
            INSERT INTO cache (cache_key, key_type, entity_status, website_status, lead_id, checked_at, expires_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(cache_key) DO UPDATE SET
                entity_status = excluded.entity_status,
                website_status = excluded.website_status,
                lead_id = excluded.lead_id,
                checked_at = excluded.checked_at,
                expires_at = excluded.expires_at
            """,
            (cache_key, key_type, entity_status, website_status, lead_id, checked_iso, expires_iso),
        )


_GENERIC_NORM_NAMES = {
    "кухни",
    "кухня",
    "мебель",
    "двери",
    "окна",
    "шторы",
    "жалюзи",
    "плитка",
    "сантехника",
    "свет",
    "освещение",
    "ремонт",
    "дизайн",
    "интерьер",
    "стройматериалы",
}


def enrich_lead_missing_fields(
    conn: sqlite3.Connection,
    lead_id: int,
    *,
    telegram: str | None = None,
    whatsapp: str | None = None,
    vk_url: str | None = None,
    instagram_url: str | None = None,
    address: str | None = None,
    rating: float | None = None,
    reviews_count: int = 0,
    first_review_date: str | None = None,
    last_review_date: str | None = None,
    website_raw: str | None = None,
    domain: str | None = None,
    website_status: str | None = None,
    now_iso: str | None = None,
) -> bool:
    """Дозаполняет пустые поля существующего лида без перезаписи уже подтверждённых данных."""
    row = conn.execute("SELECT * FROM leads WHERE id = ?", (lead_id,)).fetchone()
    if not row:
        return False

    updates: dict[str, Any] = {}
    for col, val in (
        ("telegram", telegram),
        ("whatsapp", whatsapp),
        ("vk_url", vk_url),
        ("instagram_url", instagram_url),
        ("address", address),
        ("first_review_date", first_review_date),
        ("last_review_date", last_review_date),
    ):
        if val and not row[col]:
            updates[col] = val

    if rating is not None and row["rating"] is None:
        updates["rating"] = rating
    if reviews_count > 0 and int(row["reviews_count"] or 0) == 0:
        updates["reviews_count"] = reviews_count
    if website_raw and not row["website_raw"]:
        updates["website_raw"] = website_raw
        updates["domain"] = domain
        if website_status and row["website_status"] in ("UNKNOWN", "NO_WEBSITE_CONFIRMED"):
            updates["website_status"] = website_status

    if not row["social_handle"]:
        sh = normalize_social_handle(
            telegram=updates.get("telegram") or row["telegram"],
            whatsapp=updates.get("whatsapp") or row["whatsapp"],
            vk_url=updates.get("vk_url") or row["vk_url"],
            instagram_url=updates.get("instagram_url") or row["instagram_url"],
            website_raw=updates.get("website_raw") or row["website_raw"],
        )
        if sh:
            updates["social_handle"] = sh

    if not updates:
        return False

    updates["updated_at"] = now_iso or utc_now_iso()
    set_sql = ", ".join(f"{col} = ?" for col in updates)
    conn.execute(f"UPDATE leads SET {set_sql} WHERE id = ?", (*updates.values(), lead_id))
    conn.commit()
    return True


def ingest_lead(
    conn: sqlite3.Connection,
    lead: dict[str, Any],
    config: dict[str, Any],
    now: datetime | None = None,
) -> dict[str, Any]:
    """Принимает сырую карточку бизнеса, проверяет кэш/дедуп и сохраняет в SQLite."""
    current = now or utc_now()
    now_iso = utc_now_iso(current)
    thresholds = config.get("thresholds", {})
    cache_ttl = int(thresholds.get("cache_ttl_days", 60))

    source = str(lead.get("source") or "manual").strip()
    source_id = str(lead["source_id"]).strip() if lead.get("source_id") else None
    name = str(lead.get("name") or "").strip()
    city = str(lead.get("city") or "").strip()
    niche = str(lead.get("niche") or "").strip()
    if not name or not city or not niche:
        raise ValueError("Fields 'name', 'city', and 'niche' are required")

    norm_name = normalize_name(name)
    norm_phone = normalize_phone(lead.get("phone") or lead.get("raw_phone"))
    website_raw = str(lead.get("website") or lead.get("website_raw") or "").strip() or None
    domain = normalize_domain(website_raw)
    website_status, signal = classify_website_url(website_raw, config)

    # Позволяем явно передать подтверждённый статус сайта, если он валиден
    explicit_ws = lead.get("website_status")
    if explicit_ws in WEBSITE_STATUSES:
        website_status = explicit_ws

    telegram = str(lead.get("telegram") or "").strip() or None
    whatsapp = str(lead.get("whatsapp") or "").strip() or None
    vk_url = str(lead.get("vk_url") or "").strip() or None
    instagram_url = str(lead.get("instagram_url") or "").strip() or None

    social_handle = normalize_social_handle(
        telegram=telegram,
        whatsapp=whatsapp,
        vk_url=vk_url,
        instagram_url=instagram_url,
        website_raw=website_raw,
    )

    dedup_keys = build_dedup_keys(
        source=source,
        source_id=source_id,
        normalized_phone=norm_phone,
        domain=domain,
        social_handle=social_handle,
        normalized_name=norm_name,
        city=city,
        website_status=website_status,
    )
    strict_keys = [k for k in dedup_keys if k[0] != "name_city"]

    rating = float(lead["rating"]) if lead.get("rating") is not None and lead.get("rating") != "" else None
    reviews_count = int(lead.get("reviews_count") or 0)
    first_review_date = str(lead.get("first_review_date") or "").strip() or None
    last_review_date = str(lead.get("last_review_date") or "").strip() or None
    address = str(lead.get("address") or "").strip() or None

    hit = find_fresh_cache_hit(conn, strict_keys, now=current)
    if hit:
        if hit.get("lead_id"):
            enrich_lead_missing_fields(
                conn,
                int(hit["lead_id"]),
                telegram=telegram,
                whatsapp=whatsapp,
                vk_url=vk_url,
                instagram_url=instagram_url,
                address=address,
                rating=rating,
                reviews_count=reviews_count,
                first_review_date=first_review_date,
                last_review_date=last_review_date,
                website_raw=website_raw,
                domain=domain,
                website_status=website_status,
                now_iso=now_iso,
            )
        return {
            "action": "CACHED",
            "lead_id": hit["lead_id"],
            "matched_key": hit["cache_key"],
            "entity_status": hit["entity_status"],
            "website_status": hit["website_status"],
        }

    # Проверяем, сколько филиалов с таким же normalized_name + city уже есть (игнорируя слишком общие слова)
    if norm_name and norm_name not in _GENERIC_NORM_NAMES:
        existing_branches = conn.execute(
            "SELECT COUNT(*) AS cnt FROM leads WHERE normalized_name = ? AND city = ?",
            (norm_name, city),
        ).fetchone()["cnt"]
        branch_count = int(existing_branches) + 1
    else:
        branch_count = 1

    # Если source_id совпадает со старой (истёкшей) записью — обновляем её
    existing_row = None
    if source_id:
        existing_row = conn.execute(
            "SELECT id FROM leads WHERE source = ? AND source_id = ?",
            (source, source_id),
        ).fetchone()

    raw_json = json.dumps(lead, ensure_ascii=False)

    if existing_row:
        lead_id = int(existing_row["id"])
        conn.execute(
            """
            UPDATE leads
            SET name = ?, normalized_name = ?, city = ?, niche = ?, address = ?,
                raw_phone = ?, normalized_phone = ?, website_raw = ?, domain = ?,
                website_status = ?, social_handle = ?, telegram = ?, whatsapp = ?,
                vk_url = ?, instagram_url = ?, rating = ?, reviews_count = ?,
                first_review_date = ?, last_review_date = ?, trigger_summary = ?,
                raw_json = ?, checked_at = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                name, norm_name, city, niche, address,
                lead.get("phone") or lead.get("raw_phone"), norm_phone, website_raw, domain,
                website_status, social_handle, telegram, whatsapp,
                vk_url, instagram_url, rating, reviews_count,
                first_review_date, last_review_date, signal,
                raw_json, now_iso, now_iso, lead_id,
            ),
        )
        action = "UPDATED"
    else:
        cursor = conn.execute(
            """
            INSERT INTO leads (
                source, source_id, name, normalized_name, city, niche, address,
                raw_phone, normalized_phone, website_raw, domain, website_status,
                social_handle, telegram, whatsapp, vk_url, instagram_url,
                rating, reviews_count, first_review_date, last_review_date,
                pipeline_status, trigger_summary, branch_count, raw_json,
                created_at, checked_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NEW', ?, ?, ?, ?, ?, ?)
            """,
            (
                source, source_id, name, norm_name, city, niche, address,
                lead.get("phone") or lead.get("raw_phone"), norm_phone, website_raw, domain, website_status,
                social_handle, telegram, whatsapp, vk_url, instagram_url,
                rating, reviews_count, first_review_date, last_review_date,
                signal, branch_count, raw_json,
                now_iso, now_iso, now_iso,
            ),
        )
        lead_id = int(cursor.lastrowid)
        action = "INSERTED"

    # Синхронизируем branch_count по всем карточкам сети в этом городе
    if branch_count > 1:
        conn.execute(
            "UPDATE leads SET branch_count = ?, updated_at = ? WHERE normalized_name = ? AND city = ?",
            (branch_count, now_iso, norm_name, city),
        )

    save_cache_keys(
        conn=conn,
        keys=strict_keys,
        entity_status="NEW",
        website_status=website_status,
        lead_id=lead_id,
        ttl_days=cache_ttl,
        now=current,
    )
    conn.commit()
    return {
        "action": action,
        "lead_id": lead_id,
        "website_status": website_status,
        "branch_count": branch_count,
        "signal": signal,
    }


def run_prefilter(
    conn: sqlite3.Connection,
    config: dict[str, Any],
    city: str | None = None,
    niche: str | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Быстрый SQL/локальный ранний отсев (0 сетевых запросов) по правилам config.yaml."""
    current = now or utc_now()
    now_iso = utc_now_iso(current)
    th = config.get("thresholds", {})
    max_branches = int(th.get("max_chain_branches", 2))
    min_rating = float(th.get("min_rating", 4.2))
    min_reviews = int(th.get("min_reviews", 5))
    max_reviews = int(th.get("max_reviews", 150))
    new_min_rev = int(th.get("new_business_min_reviews", 1))
    new_max_rev = int(th.get("new_business_max_reviews", 15))
    new_first_days = int(th.get("new_business_first_review_max_days", 90))
    active_last_days = int(th.get("active_last_review_max_days", 60))
    cache_ttl = int(th.get("cache_ttl_days", 60))
    good_ttl = int(th.get("good_site_cache_ttl_days", 90))

    clauses = ["pipeline_status != 'SENT'"]
    params: list[Any] = []
    if city:
        clauses.append("city = ?")
        params.append(city)
    if niche:
        clauses.append("niche = ?")
        params.append(niche)

    rows = conn.execute(
        f"SELECT * FROM leads WHERE {' AND '.join(clauses)} ORDER BY id ASC",
        params,
    ).fetchall()

    summary: dict[str, Any] = {
        "total": len(rows),
        "passed": 0,
        "skipped_by_reason": {},
    }

    for row in rows:
        lead_id = int(row["id"])
        status = "PASSED"
        skip_reason: str | None = None
        segment: str | None = None
        trigger = row["trigger_summary"] or ""
        ws = row["website_status"] or "UNKNOWN"
        has_contact = bool(
            row["telegram"] or row["whatsapp"] or row["vk_url"] or row["instagram_url"] or row["social_handle"]
        )
        rating = row["rating"]
        reviews = int(row["reviews_count"] or 0)
        branches = int(row["branch_count"] or 1)

        first_dt = parse_iso_date(row["first_review_date"])
        last_dt = parse_iso_date(row["last_review_date"])
        days_since_first = (current - first_dt).days if first_dt else None
        days_since_last = (current - last_dt).days if last_dt else None

        is_new_business = (
            new_min_rev <= reviews <= new_max_rev
            and days_since_first is not None
            and days_since_first <= new_first_days
        )

        if branches > max_branches:
            status = "SKIP_CHAIN"
            skip_reason = f"chain_branches:{branches}>{max_branches}"
        elif ws == "GOOD_WEBSITE":
            status = "SKIP_GOOD_SITE"
            skip_reason = "good_website_confirmed"
        elif not has_contact:
            status = "SKIP_NO_CONTACT"
            skip_reason = "no_direct_messenger_or_social"
        elif rating is not None and rating < min_rating:
            status = "SKIP_DEAD"
            skip_reason = f"low_rating:{rating}<{min_rating}"
        elif reviews > max_reviews:
            status = "SKIP_CHAIN"
            skip_reason = f"too_many_reviews:{reviews}>{max_reviews}"
        elif days_since_last is not None and days_since_last > active_last_days:
            status = "SKIP_DEAD"
            skip_reason = f"stale_reviews:{days_since_last}d>{active_last_days}d"
        elif not is_new_business and reviews < min_reviews:
            status = "SKIP_DEAD"
            skip_reason = f"too_few_reviews:{reviews}<{min_reviews}"
        else:
            # Определяем целевой сегмент (A / B / C)
            if is_new_business and ws in (
                "UNKNOWN",
                "NO_WEBSITE_CONFIRMED",
                "SOCIAL_ONLY",
                "LINK_AGGREGATOR_ONLY",
                "MARKETPLACE_ONLY",
            ):
                segment = "NEW_BUSINESS"
                trigger = f"Новый бизнес ({reviews} отз., первый {days_since_first} дн. назад), сайт: {ws}"
            elif ws in ("OUTDATED_WEBSITE", "BROKEN_WEBSITE"):
                segment = "OUTDATED_SITE"
                trigger = f"Признак устаревшего/битого сайта ({row['domain'] or ws})"
            elif ws in ("NO_WEBSITE_CONFIRMED", "SOCIAL_ONLY", "LINK_AGGREGATOR_ONLY", "MARKETPLACE_ONLY"):
                segment = "NO_SITE_SOCIALS"
                trigger = f"Без собственного сайта ({ws}), активные отзывы и прямой контакт"
            else:
                # Собственный домен — пройдёт в Этап 3 (async httpx аудит)
                segment = "OUTDATED_SITE"
                trigger = f"Собственный домен {row['domain'] or 'не указан'} — очередь на аудит (Этап 3)"

        ttl = good_ttl if status == "SKIP_GOOD_SITE" else cache_ttl
        conn.execute(
            """
            UPDATE leads
            SET pipeline_status = ?, skip_reason = ?, segment = ?, trigger_summary = ?,
                checked_at = ?, updated_at = ?
            WHERE id = ?
            """,
            (status, skip_reason, segment, trigger, now_iso, now_iso, lead_id),
        )
        conn.execute(
            """
            UPDATE cache
            SET entity_status = ?, website_status = ?, checked_at = ?, expires_at = ?
            WHERE lead_id = ?
            """,
            (
                status,
                ws,
                now_iso,
                utc_now_iso(current + timedelta(days=ttl)),
                lead_id,
            ),
        )

        if status == "PASSED":
            summary["passed"] += 1
        else:
            summary["skipped_by_reason"][status] = summary["skipped_by_reason"].get(status, 0) + 1

    conn.commit()
    return summary


def get_compact_stats(
    conn: sqlite3.Connection,
    city: str | None = None,
    niche: str | None = None,
) -> dict[str, Any]:
    clauses: list[str] = []
    params: list[Any] = []
    if city:
        clauses.append("city = ?")
        params.append(city)
    if niche:
        clauses.append("niche = ?")
        params.append(niche)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""

    total = conn.execute(f"SELECT COUNT(*) AS c FROM leads {where}", params).fetchone()["c"]
    status_rows = conn.execute(
        f"SELECT pipeline_status, COUNT(*) AS c FROM leads {where} GROUP BY pipeline_status",
        params,
    ).fetchall()
    by_status = {r["pipeline_status"]: int(r["c"]) for r in status_rows}

    ws_rows = conn.execute(
        f"SELECT website_status, COUNT(*) AS c FROM leads {where} GROUP BY website_status",
        params,
    ).fetchall()
    by_website_status = {r["website_status"]: int(r["c"]) for r in ws_rows}

    seg_rows = conn.execute(
        f"SELECT COALESCE(segment, 'UNASSIGNED') AS seg, COUNT(*) AS c FROM leads {where} GROUP BY seg",
        params,
    ).fetchall()
    by_segment = {r["seg"]: int(r["c"]) for r in seg_rows}

    now_iso = utc_now_iso()
    cached_keys = conn.execute(
        "SELECT COUNT(*) AS c FROM cache WHERE expires_at > ?", (now_iso,)
    ).fetchone()["c"]

    skipped = {k: v for k, v in by_status.items() if k.startswith("SKIP_")}
    return {
        "total": int(total),
        "cached_keys": int(cached_keys),
        "passed": int(by_status.get("PASSED", 0)),
        "new": int(by_status.get("NEW", 0)),
        "sent": int(by_status.get("SENT", 0)),
        "skipped_by_reason": skipped,
        "by_website_status": by_website_status,
        "by_segment": by_segment,
    }


def log_collection_run(
    conn: sqlite3.Connection,
    source: str,
    city: str,
    niche: str,
    status: str,
    collected: int = 0,
    inserted: int = 0,
    cached: int = 0,
    passed: int = 0,
    note: str = "",
) -> int:
    cursor = conn.execute(
        """
        INSERT INTO collection_runs (source, city, niche, status, collected, inserted, cached, passed, note, ran_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (source, city, niche, status, collected, inserted, cached, passed, note, utc_now_iso()),
    )
    conn.commit()
    return int(cursor.lastrowid)

