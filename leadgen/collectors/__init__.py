"""Коллекторы открытых источников без платных API (Этап 2)."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Protocol


@dataclass
class CollectionOutcome:
    source: str
    status: str  # OK | SKIPPED_NO_TOKEN | DEPENDENCY_MISSING | TECH_CAPTCHA | NETWORK_ERROR | INPUT_REQUIRED
    items: list[dict[str, Any]] = field(default_factory=list)
    note: str = ""


class Collector(Protocol):
    source_name: str

    def collect(self, city: str, niche: str, limit: int = 200) -> CollectionOutcome:
        ...
