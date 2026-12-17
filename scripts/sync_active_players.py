#!/usr/bin/env python3
"""Synchronize active players into every season's match-entry schema."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from ruamel.yaml import YAML

ROOT = Path(__file__).resolve().parents[1]
ROSTER_PATH = ROOT / "data" / "roster.json"
MATCHES_DIR = ROOT / "data" / "matches"
MATCHES_MANIFEST_PATH = ROOT / "data" / "match-seasons.json"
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
    seasons_config = next((item for item in content if item.get("name") == "match-seasons"), None)
    if seasons_config is None:
        raise ValueError("V .pages.yml ni zbirke 'match-seasons'.")

    season_fields = seasons_config.get("fields") or []
    match_rows = find_field(season_fields, "matches")
    match_fields = match_rows.get("fields") or []
    appearances = find_field(match_fields, "appearances")
    appearance_fields = appearances.get("fields") or []

    # Vsaka nova tekma dobi seznam aktivnih igralcev in prazni oznaki vratar/kapetan.
    # Že shranjeni zapisniki po sezonah se ne prepisujejo.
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
        "Pri vsakem izberi stanje. Pri prvi postavi označi vratarja in kapetana; "
        "vratar bo prvi, kapetan z oznako K. Pri vstopu s klopi dodaj minuto "
        "in igralca, ki ga je zamenjal. Že shranjeni zapisniki se ob deaktivaciji ne spreminjajo."
    )

    list_options = appearances.get("list")
    if isinstance(list_options, dict):
        # Historical match sheets may contain a different number of players.
        list_options.pop("min", None)
        list_options.pop("max", None)

    replaced_player = find_field(appearance_fields, "replaced_player")
    replaced_player.setdefault("options", {})["values"] = list(active_names)

    # Pri novih tekmah so tudi strelci in kartonirani igralci izbirni samo med aktivnimi.
    for group_name in ("scorers", "cards"):
        group = find_field(match_fields, group_name)
        player_field = find_field(group.get("fields") or [], "player")
        player_field.setdefault("options", {})["values"] = list(active_names)

    # Vsaka datoteka v data/matches predstavlja eno sezono.
    # Manifest omogoča spletni strani, da naloži vse sezone brez ročnega spreminjanja kode.
    MATCHES_DIR.mkdir(parents=True, exist_ok=True)
    season_files = sorted(
        MATCHES_DIR.glob("*.json"),
        key=lambda path: path.stem,
        reverse=True,
    )
    manifest = [path.relative_to(ROOT).as_posix() for path in season_files]
    MATCHES_MANIFEST_PATH.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\\n",
        encoding="utf-8",
    )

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

    with CONFIG_PATH.open("w", encoding="utf-8", newline="\\n") as stream:
        yaml.dump(config, stream)

    print(
        f"Sinhroniziranih {len(active_names)} aktivnih igralcev; "
        f"najdenih {len(season_files)} sezon."
    )


if __name__ == "__main__":
    main()
