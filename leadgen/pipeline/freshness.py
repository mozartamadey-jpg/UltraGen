"""Проверка свежести отзывов/постов и финальная сегментация лида (Этап 3)."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any

from leadgen.db import parse_iso_date, utc_now


@dataclass(frozen=True)
class FreshnessAssessment:
    days_since_first_review: int | None
    days_since_last_review: int | None
    is_active_business: bool
    is_new_business: bool


def days_since(date_str: str | None, now: datetime | None = None) -> int | None:
    parsed = parse_iso_date(date_str)
    if not parsed:
        return None
    ref = now or utc_now()
    return (ref - parsed).days


def assess_freshness(
    first_review_date: str | None,
    last_review_date: str | None,
    reviews_count: int,
    config: dict[str, Any],
    now: datetime | None = None,
) -> FreshnessAssessment:
    """Оценивает живость бизнеса и признак недавнего открытия (Сценарий C)."""
    th = config.get("thresholds", {})
    active_max_days = int(th.get("active_last_review_max_days", 60))
    new_min_rev = int(th.get("new_business_min_reviews", 1))
    new_max_rev = int(th.get("new_business_max_reviews", 15))
    new_first_max_days = int(th.get("new_business_first_review_max_days", 90))

    d_first = days_since(first_review_date, now=now)
    d_last = days_since(last_review_date, now=now)

    is_active = d_last is not None and d_last <= active_max_days
    is_new = (
        new_min_rev <= reviews_count <= new_max_rev
        and d_first is not None
        and d_first <= new_first_max_days
    )
    return FreshnessAssessment(
        days_since_first_review=d_first,
        days_since_last_review=d_last,
        is_active_business=is_active,
        is_new_business=is_new,
    )


def determine_segment_after_audit(
    website_status: str,
    freshness: FreshnessAssessment,
    outdated_score: int,
    threshold: int = 5,
    domain: str | None = None,
    reasons: list[str] | None = None,
) -> tuple[str, str | None, str]:
    """Возвращает (pipeline_status, segment, trigger_summary) по итогам Этапа 3.

    Технические ошибки (TECH_HTTP_403, TECH_CAPTCHA, TECH_TIMEOUT, TECH_ACCESS_ERROR)
    никогда не превращаются в NO_WEBSITE_CONFIRMED и не отсеивают компанию как GOOD_SITE.
    """
    reason_str = ", ".join(reasons or [])

    if website_status == "GOOD_WEBSITE":
        return (
            "SKIP_GOOD_SITE",
            None,
            f"Хороший современный сайт ({domain or 'ok'}, outdated_score={outdated_score}<{threshold}) — кэш 90 дн.",
        )

    if website_status.startswith("TECH_"):
        return (
            "PASSED",
            "OUTDATED_SITE",
            f"Техническое ограничение проверки ({website_status}) для {domain or 'сайта'} — требуется ручная/повторная проверка",
        )

    if freshness.is_new_business and website_status in (
        "UNKNOWN",
        "NO_WEBSITE_CONFIRMED",
        "SOCIAL_ONLY",
        "LINK_AGGREGATOR_ONLY",
        "MARKETPLACE_ONLY",
    ):
        return (
            "PASSED",
            "NEW_BUSINESS",
            f"Новый бизнес (первый отзыв {freshness.days_since_first_review} дн. назад), сайт: {website_status}",
        )

    if website_status in ("BROKEN_WEBSITE", "OUTDATED_WEBSITE"):
        detail = reason_str or f"outdated_score={outdated_score}"
        return (
            "PASSED",
            "OUTDATED_SITE",
            f"Сайт требует обновления ({website_status}, балл {outdated_score}): {detail}",
        )

    if website_status in (
        "NO_WEBSITE_CONFIRMED",
        "SOCIAL_ONLY",
        "LINK_AGGREGATOR_ONLY",
        "MARKETPLACE_ONLY",
    ):
        return (
            "PASSED",
            "NO_SITE_SOCIALS",
            f"Без полноценного сайта ({website_status}), активный бизнес с прямым контактом",
        )

    return (
        "PASSED",
        "OUTDATED_SITE",
        f"Статус {website_status} ({domain or 'без домена'}) — требуется перепроверка",
    )
