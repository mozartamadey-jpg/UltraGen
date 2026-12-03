"""Финальный скоринг 0–20, приоритизация и компактный экспорт batch_ready.json (Этап 4).

Шкала 0–20 (детерминированная, 0 платных API):
  1. Сила триггера сайта / сегмента (0–6)
  2. Прямой канал связи с ЛПР (0–5)
  3. Платёжеспособность и свежесть отзывов (0–4)
  4. Приоритет ниши и волны города из config.yaml (0–3)
  5. Оптимальный размер локального бизнеса (0–2)
"""

from __future__ import annotations

import json
import sqlite3
from dataclasses import asdict, dataclass
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

from leadgen.db import utc_now, utc_now_iso
from leadgen.pipeline.freshness import assess_freshness


@dataclass(frozen=True)
class ScoreBreakdown:
    website_trigger: int
    direct_channel: int
    reviews_freshness: int
    niche_city_priority: int
    local_scale: int
    total: int
    tier: str
    recommended_channel: str
    outreach_hook: str
    reasons: list[str]


def _pick_recommended_channel(lead: dict[str, Any]) -> tuple[str, int, str]:
    if lead.get("telegram"):
        return "telegram", 5, "прямой Telegram (+5)"
    if lead.get("whatsapp"):
        return "whatsapp", 4, "прямой WhatsApp (+4)"
    if lead.get("vk_url"):
        return "vk", 3, "открытая группа VK (+3)"
    if lead.get("instagram_url") or lead.get("social_handle"):
        return "social", 3, "прямая соцсеть (+3)"
    if lead.get("normalized_phone"):
        return "phone", 1, "только телефон (+1)"
    return "none", 0, "нет прямого контакта (0)"


def _niche_city_points(city: str, niche: str, config: dict[str, Any]) -> tuple[int, list[str]]:
    pts = 0
    notes: list[str] = []
    niches_cfg = config.get("niches", {})
    p1 = {x.lower().strip() for x in niches_cfg.get("priority_1", [])}
    p2 = {x.lower().strip() for x in niches_cfg.get("priority_2", [])}
    n_low = (niche or "").lower().strip()
    if n_low in p1:
        pts += 2
        notes.append("ниша приоритет 1 (+2)")
    elif n_low in p2:
        pts += 1
        notes.append("ниша приоритет 2 (+1)")

    cities_cfg = config.get("cities", {})
    priority_cities = {
        x.lower().strip()
        for wave in ("wave_1", "wave_2")
        for x in cities_cfg.get(wave, [])
    }
    if (city or "").lower().strip() in priority_cities:
        pts += 1
        notes.append("город волны 1–2 (+1)")
    return pts, notes


def _build_outreach_hook(lead: dict[str, Any], audit: dict[str, Any] | None) -> str:
    ws = str(lead.get("website_status") or "UNKNOWN")
    domain = lead.get("domain") or lead.get("website_raw")
    reviews = int(lead.get("reviews_count") or 0)
    rating = lead.get("rating")
    rating_str = f"{float(rating):.1f}★" if rating is not None else "активная карточка"

    if ws == "BROKEN_WEBSITE":
        http_code = audit.get("http_status") if audit else None
        code_hint = f"отдаёт HTTP {http_code}" if http_code else "не открывается корректно"
        return (
            f"Сайт {domain or 'компании'} {code_hint} — при рейтинге {rating_str} ({reviews} отз.) "
            f"часть обращений теряется до заявки."
        )
    if ws == "OUTDATED_WEBSITE":
        cms = audit.get("cms_or_builder") if audit else None
        cms_hint = f" на {cms}" if cms else ""
        return (
            f"Текущий сайт {domain or ''}{cms_hint} устарел и теряет мобильный трафик при живом спросе "
            f"({rating_str}, {reviews} отз.)."
        )
    if lead.get("segment") == "NEW_BUSINESS":
        return (
            f"Недавно открылись ({reviews} отз., {rating_str}) и пока без полноценного сайта — "
            f"можно быстро забрать локальный поиск."
        )
    if ws in ("NO_WEBSITE_CONFIRMED", "SOCIAL_ONLY", "LINK_AGGREGATOR_ONLY", "MARKETPLACE_ONLY"):
        return (
            f"Высокий рейтинг {rating_str} ({reviews} отз.), но заявки идут только через соцсети/карты "
            f"без собственного сайта с каталогом и расчётом."
        )
    if ws.startswith("TECH_"):
        return (
            f"Сайт {domain or ''} ограничил автопроверку ({ws}) — проверить вручную перед отправкой."
        )
    return lead.get("trigger_summary") or f"Локальный бизнес ({rating_str}, {reviews} отз.) — проверить актуальность сайта."


def calculate_lead_score(
    lead: dict[str, Any] | sqlite3.Row,
    config: dict[str, Any],
    latest_audit: dict[str, Any] | sqlite3.Row | None = None,
    now: datetime | None = None,
) -> ScoreBreakdown:
    """Рассчитывает детерминированный скоринг лида 0–20 и повод для персонализации."""
    lead_d = dict(lead)
    audit_d = dict(latest_audit) if latest_audit is not None else None
    current = now or utc_now()
    reasons: list[str] = []

    ws = str(lead_d.get("website_status") or "UNKNOWN")
    segment = lead_d.get("segment")
    freshness = assess_freshness(
        first_review_date=lead_d.get("first_review_date"),
        last_review_date=lead_d.get("last_review_date"),
        reviews_count=int(lead_d.get("reviews_count") or 0),
        config=config,
        now=current,
    )

    # 1. Сила триггера сайта / сегмента (0–6)
    if ws in ("OUTDATED_WEBSITE", "BROKEN_WEBSITE"):
        website_pts = 6
        reasons.append(f"подтверждённый устаревший/битый сайт ({ws}, +6)")
    elif ws in ("NO_WEBSITE_CONFIRMED", "SOCIAL_ONLY", "LINK_AGGREGATOR_ONLY", "MARKETPLACE_ONLY"):
        if segment == "NEW_BUSINESS" or freshness.is_new_business:
            website_pts = 5
            reasons.append(f"новый бизнес без сайта ({ws}, +5)")
        else:
            website_pts = 4
            reasons.append(f"активный бизнес без сайта ({ws}, +4)")
    elif ws == "GOOD_WEBSITE":
        website_pts = 0
        reasons.append("современный сайт (0)")
    elif ws.startswith("TECH_"):
        website_pts = 2
        reasons.append(f"тех. ограничение проверки ({ws}, +2)")
    else:
        website_pts = 3 if (segment == "NEW_BUSINESS" or freshness.is_new_business) else 2
        reasons.append(f"статус сайта {ws} (+{website_pts})")

    # 2. Прямой канал связи (0–5)
    channel, channel_pts, channel_reason = _pick_recommended_channel(lead_d)
    reasons.append(channel_reason)

    # 3. Платёжеспособность и свежесть отзывов (0–4)
    reviews_pts = 0
    rating = lead_d.get("rating")
    if rating is not None:
        r_val = float(rating)
        if r_val >= 4.6:
            reviews_pts += 2
            reasons.append(f"высокий рейтинг {r_val:.1f} (+2)")
        elif r_val >= float(config.get("thresholds", {}).get("min_rating", 4.2)):
            reviews_pts += 1
            reasons.append(f"рейтинг {r_val:.1f} (+1)")

    if freshness.days_since_last_review is not None and freshness.days_since_last_review <= 30:
        reviews_pts += 2
        reasons.append(f"свежий отзыв {freshness.days_since_last_review} дн. назад (+2)")
    elif freshness.is_active_business or freshness.is_new_business:
        reviews_pts += 1
        reasons.append("активные отзывы за 60–90 дн. (+1)")

    # 4. Приоритет ниши и волны города (0–3)
    niche_city_pts, nc_notes = _niche_city_points(
        str(lead_d.get("city") or ""),
        str(lead_d.get("niche") or ""),
        config,
    )
    reasons.extend(nc_notes)

    # 5. Оптимальный размер локального бизнеса (0–2)
    scale_pts = 0
    branches = int(lead_d.get("branch_count") or 1)
    reviews_count = int(lead_d.get("reviews_count") or 0)
    if branches == 1:
        scale_pts += 1
        reasons.append("1 точка / прямой ЛПР (+1)")
    if (10 <= reviews_count <= 100) or (
        (segment == "NEW_BUSINESS" or freshness.is_new_business) and 3 <= reviews_count <= 15
    ):
        scale_pts += 1
        reasons.append(f"оптимальный объём отзывов ({reviews_count}, +1)")

    total = max(0, min(20, website_pts + channel_pts + reviews_pts + niche_city_pts + scale_pts))
    if total >= 15:
        tier = "A"
    elif total >= 11:
        tier = "B"
    else:
        tier = "C"

    hook = _build_outreach_hook(lead_d, audit_d)
    return ScoreBreakdown(
        website_trigger=website_pts,
        direct_channel=channel_pts,
        reviews_freshness=reviews_pts,
        niche_city_priority=niche_city_pts,
        local_scale=scale_pts,
        total=total,
        tier=tier,
        recommended_channel=channel,
        outreach_hook=hook,
        reasons=reasons,
    )


def _fetch_latest_audits_map(conn: sqlite3.Connection, lead_ids: list[int]) -> dict[int, dict[str, Any]]:
    if not lead_ids:
        return {}
    placeholders = ",".join("?" for _ in lead_ids)
    rows = conn.execute(
        f"""
        SELECT sa.*
        FROM site_audits sa
        INNER JOIN (
            SELECT lead_id, MAX(id) AS max_id
            FROM site_audits
            WHERE lead_id IN ({placeholders})
            GROUP BY lead_id
        ) latest ON latest.max_id = sa.id
        """,
        lead_ids,
    ).fetchall()
    return {int(r["lead_id"]): dict(r) for r in rows}


def score_leads_in_db(
    conn: sqlite3.Connection,
    config: dict[str, Any],
    city: str | None = None,
    niche: str | None = None,
    only_passed: bool = False,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Пересчитывает и сохраняет скоринг 0–20 в таблице leads."""
    current = now or utc_now()
    now_iso = utc_now_iso(current)

    clauses: list[str] = []
    params: list[Any] = []
    if only_passed:
        clauses.append("pipeline_status = 'PASSED'")
    if city:
        clauses.append("city = ?")
        params.append(city)
    if niche:
        clauses.append("niche = ?")
        params.append(niche)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""

    rows = conn.execute(f"SELECT * FROM leads {where} ORDER BY id ASC", params).fetchall()
    audits_map = _fetch_latest_audits_map(conn, [int(r["id"]) for r in rows])

    tiers = {"A": 0, "B": 0, "C": 0}
    passed_scores: list[int] = []
    ranked_passed: list[dict[str, Any]] = []

    for row in rows:
        lead_id = int(row["id"])
        breakdown = calculate_lead_score(row, config, audits_map.get(lead_id), now=current)
        conn.execute(
            "UPDATE leads SET score = ?, updated_at = ? WHERE id = ?",
            (breakdown.total, now_iso, lead_id),
        )
        if row["pipeline_status"] == "PASSED":
            tiers[breakdown.tier] += 1
            passed_scores.append(breakdown.total)
            ranked_passed.append(
                {
                    "id": lead_id,
                    "name": row["name"],
                    "score": breakdown.total,
                    "tier": breakdown.tier,
                    "segment": row["segment"],
                    "website_status": row["website_status"],
                    "channel": breakdown.recommended_channel,
                }
            )

    conn.commit()
    ranked_passed.sort(key=lambda x: (-x["score"], x["id"]))
    avg_score = round(sum(passed_scores) / len(passed_scores), 1) if passed_scores else 0.0

    return {
        "scored_total": len(rows),
        "passed_scored": len(passed_scores),
        "avg_passed_score": avg_score,
        "tiers": tiers,
        "top_5": ranked_passed[:5],
    }


def export_passed_batch(
    conn: sqlite3.Connection,
    out_path: str | Path,
    limit: int = 20,
    city: str | None = None,
    niche: str | None = None,
    config: dict[str, Any] | None = None,
    min_score: int = 0,
    segment: str | None = None,
    exclude_tech: bool = False,
) -> dict[str, Any]:
    """Экспортирует компактный ранжированный JSON-батч прошедших отбор лидов."""
    cfg = config or {
        "cities": {},
        "niches": {},
        "thresholds": {
            "min_rating": 4.2,
            "active_last_review_max_days": 60,
            "new_business_min_reviews": 1,
            "new_business_max_reviews": 15,
            "new_business_first_review_max_days": 90,
        },
    }
    now = utc_now()
    score_leads_in_db(conn, cfg, city=city, niche=niche, only_passed=True, now=now)

    clauses = ["pipeline_status = 'PASSED'", "score >= ?"]
    params: list[Any] = [int(min_score)]
    if city:
        clauses.append("city = ?")
        params.append(city)
    if niche:
        clauses.append("niche = ?")
        params.append(niche)
    if segment:
        clauses.append("segment = ?")
        params.append(segment)
    if exclude_tech:
        clauses.append("website_status NOT LIKE 'TECH_%'")
    params.append(int(limit))

    rows = conn.execute(
        f"""
        SELECT *
        FROM leads
        WHERE {' AND '.join(clauses)}
        ORDER BY score DESC, reviews_count DESC, id ASC
        LIMIT ?
        """,
        params,
    ).fetchall()

    audits_map = _fetch_latest_audits_map(conn, [int(r["id"]) for r in rows])
    tiers = {"A": 0, "B": 0, "C": 0}
    items: list[dict[str, Any]] = []

    for r in rows:
        lead_id = int(r["id"])
        bd = calculate_lead_score(r, cfg, audits_map.get(lead_id), now=now)
        tiers[bd.tier] += 1
        items.append(
            {
                "id": lead_id,
                "score": bd.total,
                "tier": bd.tier,
                "score_breakdown": {
                    "website_trigger": bd.website_trigger,
                    "direct_channel": bd.direct_channel,
                    "reviews_freshness": bd.reviews_freshness,
                    "niche_city_priority": bd.niche_city_priority,
                    "local_scale": bd.local_scale,
                },
                "name": r["name"],
                "city": r["city"],
                "niche": r["niche"],
                "segment": r["segment"],
                "website_status": r["website_status"],
                "recommended_channel": bd.recommended_channel,
                "outreach_hook": bd.outreach_hook,
                "trigger": r["trigger_summary"],
                "website": r["website_raw"],
                "contacts": {
                    "phone": r["normalized_phone"],
                    "telegram": r["telegram"],
                    "whatsapp": r["whatsapp"],
                    "vk": r["vk_url"],
                    "instagram": r["instagram_url"],
                },
                "metrics": {
                    "rating": r["rating"],
                    "reviews": r["reviews_count"],
                },
                "source": {"name": r["source"], "id": r["source_id"]},
            }
        )

    batch_doc = {
        "generated_at": utc_now_iso(now),
        "filters": {
            "city": city or "ALL",
            "niche": niche or "ALL",
            "segment": segment or "ALL",
            "min_score": int(min_score),
            "exclude_tech": bool(exclude_tech),
            "limit": int(limit),
        },
        "total_exported": len(items),
        "tier_counts": tiers,
        "items": items,
    }

    dest = Path(out_path)
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(batch_doc, ensure_ascii=False, indent=2), encoding="utf-8")
    return {
        "exported": len(items),
        "tiers": tiers,
        "out_path": str(dest),
        "top_lead": items[0]["name"] if items else None,
        "top_score": items[0]["score"] if items else 0,
    }


def mark_lead_sent(
    conn: sqlite3.Connection,
    lead_id: int,
    channel: str,
    config: dict[str, Any],
    message_text: str | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Фиксирует отправку касания в outreach_log, переводит лид в SENT и продлевает кэш."""
    row = conn.execute("SELECT id, name, website_status FROM leads WHERE id = ?", (lead_id,)).fetchone()
    if not row:
        raise ValueError(f"Lead {lead_id} not found")

    allowed_channels = {"telegram", "whatsapp", "vk", "instagram", "social", "phone", "email"}
    ch = channel.strip().lower()
    if ch not in allowed_channels:
        raise ValueError(f"Unsupported outreach channel: {channel}")

    current = now or utc_now()
    now_iso = utc_now_iso(current)
    ttl = int(config.get("thresholds", {}).get("cache_ttl_days", 60))
    expires_iso = utc_now_iso(current + timedelta(days=ttl))

    conn.execute(
        """
        INSERT INTO outreach_log (lead_id, channel, message_text, status, sent_at)
        VALUES (?, ?, ?, 'SENT', ?)
        """,
        (lead_id, ch, message_text, now_iso),
    )
    conn.execute(
        "UPDATE leads SET pipeline_status = 'SENT', checked_at = ?, updated_at = ? WHERE id = ?",
        (now_iso, now_iso, lead_id),
    )
    conn.execute(
        "UPDATE cache SET entity_status = 'SENT', checked_at = ?, expires_at = ? WHERE lead_id = ?",
        (now_iso, expires_iso, lead_id),
    )
    conn.commit()
    return {
        "lead_id": lead_id,
        "name": row["name"],
        "channel": ch,
        "pipeline_status": "SENT",
        "cache_expires_at": expires_iso,
    }
