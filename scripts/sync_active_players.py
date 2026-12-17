#!/usr/bin/env python3
"""Keep Pages CMS match-entry player lists synchronized with the active roster."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from ruamel.yaml import YAML

ROOT = Path(__file__).resolve().parents[1]
ROSTER_PATH = ROOT / "data" / "roster.json"
CONFIG_PATH = ROOT / ".pages.yml"
DEFAULT_APPEARANCE_STATUS = "— Ni vneseno —"


def find_field(fields: list[dict[str, Any]], name: str) -> dict[str, Any]:
    for field in fields:
        if field.get("name") == name:
            return field
    raise ValueError(f"V .pages.yml manjka polje '{name}'.")


def player_label(player: dict[str, Any]) -> str:
    return " ".join(
        str(player.get(part, "")).strip()
        for part in ("first_name", "last_name")
        if str(player.get(part, "")).strip()
    )


def main() -> None:
    if not ROSTER_PATH.exists() or not CONFIG_PATH.exists():
        raise FileNotFoundError("Manjka data/roster.json ali .pages.yml.")

    roster = json.loads(ROSTER_PATH.read_text(encoding="utf-8"))
    if not isinstance(roster, list):
        raise ValueError("data/roster.json mora vsebovati seznam igralcev.")

    # Manjkajoče polje active obravnavamo kot aktivnega zaradi združljivosti.
    active_names = [
        name
        for player in roster
        if isinstance(player, dict) and player.get("active", True) is not False
        for name in [player_label(player)]
        if name
    ]
    if len(active_names) != len(set(active_names)):
        raise ValueError("V bazi igralcev so podvojena imena; pred sinhronizacijo jih razreši.")

    yaml = YAML()
    yaml.preserve_quotes = True
    yaml.width = 120
    yaml.indent(mapping=2, sequence=4, offset=2)
    config = yaml.load(CONFIG_PATH.read_text(encoding="utf-8"))

    content = config.get("content") or []
    matches_config = next((item for item in content if item.get("name") == "matches"), None)
    if matches_config is None:
        raise ValueError("V .pages.yml ni razdelka 'matches'.")

    match_fields = matches_config.get("fields") or []
    appearances = find_field(match_fields, "appearances")
    appearance_fields = appearances.get("fields") or []

    # Obrazec nove tekme dobi po eno vrstico za vsakega trenutno aktivnega igralca.
    # Že shranjeni zapisniki v data/matches.json se ne spreminjajo.
    appearances["default"] = [
        {
            "player": name,
            "status": DEFAULT_APPEARANCE_STATUS,
            "goalkeeper": False,
            "captain": False,
        }
        for name in active_names
    ]
    appearances["description"] = (
        "Seznam aktivnih igralcev se samodejno pripravi iz Baze igralcev. "
        "Pri vsakem izberi stanje. Pri prvi postavi označi vratarja in kapetana; vratar bo prvi, kapetan z oznako K. ""Pri vstopu s klopi dodaj minuto in igralca, ki ga je zamenjal. "
        "Že shranjeni zapisniki se ob deaktivaciji ne spreminjajo."
    )

    list_options = appearances.get("list")
    if isinstance(list_options, dict):
        # Do not constrain list length: historical match sheets may contain
        # more players than the current active roster.
        list_options.pop("min", None)
        list_options.pop("max", None)

    replaced_player = find_field(appearance_fields, "replaced_player")
    replaced_player.setdefault("options", {})["values"] = list(active_names)

    # Pri novih tekmah so tudi strelci in kartonirani igralci izbirni samo med aktivnimi.
    for group_name in ("scorers", "cards"):
        group = find_field(match_fields, group_name)
        player_field = find_field(group.get("fields") or [], "player")
        player_field.setdefault("options", {})["values"] = list(active_names)

    # Status v bazi igralcev naj spodbuja arhiviranje namesto brisanja.
    roster_config = next((item for item in content if item.get("name") == "roster"), None)
    if roster_config is not None:
        active_field = find_field(roster_config.get("fields") or [], "active")
        active_field["description"] = (
            "Izklopi, ko igralec ni več član aktivne ekipe. Igralca ne briši. "
            "Neaktivni igralec izgine iz obrazca za nove tekme, vsi že shranjeni nastopi, "
            "zadetki in kartoni pa ostanejo v zgodovini. Seznami v obrazcu tekem se po shranjevanju "
            "samodejno posodobijo."
        )

    with CONFIG_PATH.open("w", encoding="utf-8", newline="\n") as stream:
        yaml.dump(config, stream)

    print(f"Sinhroniziranih {len(active_names)} aktivnih igralcev v .pages.yml.")


if __name__ == "__main__":
    main()
