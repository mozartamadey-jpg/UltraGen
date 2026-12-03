"""Пакетная дедупликация и ранний префильтр (Этап 1)."""

from __future__ import annotations

import sqlite3
from datetime import datetime
from typing import Any, Iterable

from leadgen.db import ingest_lead, run_prefilter


def ingest_batch(
    conn: sqlite3.Connection,
    items: Iterable[dict[str, Any]],
    config: dict[str, Any],
    now: datetime | None = None,
) -> dict[str, Any]:
    """Принимает пакет сырых карточек и возвращает компактную статистику без шума в stdout."""
    stats: dict[str, Any] = {
        "total": 0,
        "inserted": 0,
        "updated": 0,
        "cached": 0,
        "errors": 0,
    }
    for item in items:
        stats["total"] += 1
        try:
            res = ingest_lead(conn, item, config, now=now)
            action = res["action"]
            if action == "INSERTED":
                stats["inserted"] += 1
            elif action == "UPDATED":
                stats["updated"] += 1
            elif action == "CACHED":
                stats["cached"] += 1
        except ValueError:
            stats["errors"] += 1
    return stats


def run_stage1_funnel(
    conn: sqlite3.Connection,
    items: Iterable[dict[str, Any]],
    config: dict[str, Any],
    city: str | None = None,
    niche: str | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    ingest_stats = ingest_batch(conn, items, config, now=now)
    prefilter_stats = run_prefilter(conn, config, city=city, niche=niche, now=now)
    return {
        "ingest": ingest_stats,
        "prefilter": prefilter_stats,
    }
