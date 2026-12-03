"""Загрузка и валидация leadgen/config.yaml.

Использует PyYAML, если установлен, либо встроенный парсер подмножества YAML,
чтобы Этап 1 работал в стандартном Python 3.11+ без внешних зависимостей.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

DEFAULT_CONFIG_PATH = Path(__file__).resolve().parent / "config.yaml"


def _parse_scalar(raw: str) -> Any:
    val = raw.strip()
    if not val:
        return ""
    if (val.startswith('"') and val.endswith('"')) or (
        val.startswith("'") and val.endswith("'")
    ):
        return val[1:-1]
    lower = val.lower()
    if lower == "true":
        return True
    if lower == "false":
        return False
    if lower in ("null", "~", "none"):
        return None
    try:
        if "." in val:
            return float(val)
        return int(val)
    except ValueError:
        return val


def _strip_comment(line: str) -> str:
    in_single = False
    in_double = False
    for idx, ch in enumerate(line):
        if ch == "'" and not in_double:
            in_single = not in_single
        elif ch == '"' and not in_single:
            in_double = not in_double
        elif ch == "#" and not in_single and not in_double:
            if idx == 0 or line[idx - 1].isspace():
                return line[:idx]
    return line


def _fallback_yaml_load(text: str) -> dict[str, Any]:
    """Минимальный детерминированный парсер YAML (словари, списки, скаляры)."""
    tokens: list[tuple[int, str]] = []
    for raw_line in text.splitlines():
        cleaned = _strip_comment(raw_line).rstrip()
        if not cleaned.strip():
            continue
        indent = len(cleaned) - len(cleaned.lstrip(" "))
        tokens.append((indent, cleaned.strip()))

    def parse_block(index: int, expected_indent: int) -> tuple[Any, int]:
        if index >= len(tokens):
            return {}, index
        indent, content = tokens[index]
        if content.startswith("- "):
            items: list[Any] = []
            while index < len(tokens):
                cur_indent, cur_content = tokens[index]
                if cur_indent < expected_indent or not cur_content.startswith("- "):
                    break
                if cur_indent != expected_indent:
                    break
                items.append(_parse_scalar(cur_content[2:]))
                index += 1
            return items, index

        mapping: dict[str, Any] = {}
        while index < len(tokens):
            cur_indent, cur_content = tokens[index]
            if cur_indent < expected_indent:
                break
            if cur_indent > expected_indent or cur_content.startswith("- "):
                break
            if ":" not in cur_content:
                raise ValueError(f"Invalid YAML line: {cur_content}")
            key, rest = cur_content.split(":", 1)
            key = key.strip()
            rest = rest.strip()
            index += 1
            if rest:
                mapping[key] = _parse_scalar(rest)
            else:
                if index < len(tokens) and tokens[index][0] > cur_indent:
                    child_val, index = parse_block(index, tokens[index][0])
                    mapping[key] = child_val
                else:
                    mapping[key] = {}
        return mapping, index

    parsed, _ = parse_block(0, 0)
    if not isinstance(parsed, dict):
        raise ValueError("Root config.yaml structure must be a mapping")
    return parsed


def load_config(path: str | Path | None = None) -> dict[str, Any]:
    config_path = Path(path) if path else DEFAULT_CONFIG_PATH
    text = config_path.read_text(encoding="utf-8")
    try:
        import yaml  # type: ignore

        data = yaml.safe_load(text)
    except ModuleNotFoundError:
        data = _fallback_yaml_load(text)

    if not isinstance(data, dict):
        raise ValueError(f"Config at {config_path} must be a YAML mapping")
    _validate_config(data)
    return data


def _validate_config(cfg: dict[str, Any]) -> None:
    required_sections = ("project", "cities", "niches", "thresholds", "pseudo_sites", "outdated_builders")
    for section in required_sections:
        if section not in cfg or not isinstance(cfg[section], dict):
            raise ValueError(f"Missing required config section: {section}")


def get_all_cities(cfg: dict[str, Any], wave: str | None = None) -> list[str]:
    cities_cfg = cfg.get("cities", {})
    if wave:
        return list(cities_cfg.get(wave, []))
    result: list[str] = []
    for key in sorted(cities_cfg.keys()):
        result.extend(cities_cfg[key])
    return result


def get_all_niches(cfg: dict[str, Any], priority: str | None = None) -> list[str]:
    niches_cfg = cfg.get("niches", {})
    if priority:
        return list(niches_cfg.get(priority, []))
    result: list[str] = []
    for key in sorted(niches_cfg.keys()):
        result.extend(niches_cfg[key])
    return result
