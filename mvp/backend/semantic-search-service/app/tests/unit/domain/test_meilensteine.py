"""
Meilensteine (#351): Schwellen bei der Wirkung der eigenen Beitraege und bei der
Unterstuetzungsarbeit; erreicht ab der Schwelle.
"""

import re
from pathlib import Path

from domain.meilensteine import (
    MEILENSTEINE,
    UNTERSTUETZUNG,
    WEG,
    WIRKUNG,
    Meilensteindaten,
    meilensteine_berechnen,
)


def _erreicht(daten: Meilensteindaten) -> list:
    return [m.kennung for m in meilensteine_berechnen(daten) if m.erreicht]


def test_ohne_wirkung_kein_meilenstein_erreicht():
    meilensteine = meilensteine_berechnen(Meilensteindaten())

    assert [m.kennung for m in meilensteine] == [
        "einwurf-1",
        "beitrag-gehalten-1",
        "aussage-kommentiert-1",
        "uebung-1",
        "bewertungen-10",
        "ausformuliert-1",
        "nutzung-1",
        "nutzung-10",
        "nutzung-50",
        "nutzung-100",
        "zustimmung-1",
        "ausformuliert-10",
        "eingeworfen-10",
    ]
    assert not any(m.erreicht for m in meilensteine)
    assert all(m.stand == 0 for m in meilensteine)


def test_nutzung_genau_an_der_schwelle_erreicht():
    assert _erreicht(Meilensteindaten(nutzungen=1)) == ["nutzung-1"]
    assert _erreicht(Meilensteindaten(nutzungen=9)) == ["nutzung-1"]
    assert _erreicht(Meilensteindaten(nutzungen=50)) == [
        "nutzung-1",
        "nutzung-10",
        "nutzung-50",
    ]


def test_erste_zustimmung():
    assert _erreicht(Meilensteindaten(zustimmungen=1)) == ["zustimmung-1"]


def test_unterstuetzungsarbeit_ab_eins_und_ab_zehn():
    daten = Meilensteindaten(
        einwuerfe_ausformuliert=10, eigene_einwuerfe_von_anderen_ausformuliert=9
    )

    assert _erreicht(daten) == ["ausformuliert-1", "ausformuliert-10"]


def test_wegmarken_ab_eins_zaehlen_auch_fuers_abzeichen():
    daten = Meilensteindaten(
        einwuerfe=1, beitraege_sichtbar=1, kommentare_zu_aussagen=1
    )
    meilensteine = [m for m in meilensteine_berechnen(daten) if m.erreicht]

    assert [m.kennung for m in meilensteine] == [
        "einwurf-1",
        "beitrag-gehalten-1",
        "aussage-kommentiert-1",
    ]
    # Seit dem 28.11.2026 zaehlen auch Wegmarken fuer das Abzeichen in der Rangliste
    assert all(m.art == WEG and m.zaehlt_fuers_abzeichen for m in meilensteine)
    # Nicht "Widerspruch": Das ist im Glossar der Einwand gegen eine Sperre.
    assert meilensteine[2].name == "Erste Gegenrede"


def test_erste_10_bewertungen_als_wegmarke():
    assert _erreicht(Meilensteindaten(bewertungen=9)) == []
    meilensteine = [
        m
        for m in meilensteine_berechnen(Meilensteindaten(bewertungen=10))
        if m.erreicht
    ]

    assert [m.kennung for m in meilensteine] == ["bewertungen-10"]
    assert meilensteine[0].name == "Erste 10 Bewertungen"
    assert meilensteine[0].art == WEG and meilensteine[0].zaehlt_fuers_abzeichen


def test_alle_meilensteine_des_servers_zaehlen_fuers_abzeichen():
    # Entscheidung 28.11.2026: Wirkung, Unterstuetzung und Wegmarken zusammen
    meilensteine = meilensteine_berechnen(Meilensteindaten())
    assert {m.art for m in meilensteine} == {WIRKUNG, UNTERSTUETZUNG, WEG}
    assert all(m.zaehlt_fuers_abzeichen for m in meilensteine)
    # Altmodell (Abzeichen am Namen, ausgeschaltet): weiter ohne die Art WEG
    for m in meilensteine:
        assert m.zaehlt_am_namen == (m.art in (WIRKUNG, UNTERSTUETZUNG))


def test_jeder_meilenstein_hat_namen_untertitel_beschreibung_und_bild():
    namen = [m.name for m in MEILENSTEINE]
    assert len(set(namen)) == len(namen)
    assert len({m.kennung for m in MEILENSTEINE}) == len(MEILENSTEINE)
    for m in MEILENSTEINE:
        assert m.untertitel and m.beschreibung, m.kennung
        assert m.bild.startswith("meilensteine/") and m.bild.endswith(".svg")
        assert "Lizenz" in m.bildnachweis, m.kennung
        # 1-2 Saetze, damit die Karte kurz bleibt
        assert 1 <= m.beschreibung.count(". ") + 1 <= 2, m.kennung


def test_stand_und_art_je_meilenstein():
    meilensteine = {
        m.kennung: m
        for m in meilensteine_berechnen(
            Meilensteindaten(nutzungen=12, eigene_einwuerfe_von_anderen_ausformuliert=3)
        )
    }

    assert meilensteine["nutzung-50"].stand == 12
    assert meilensteine["nutzung-50"].schwelle == 50
    assert meilensteine["nutzung-50"].art == WIRKUNG
    assert meilensteine["eingeworfen-10"].stand == 3
    assert meilensteine["eingeworfen-10"].art == UNTERSTUETZUNG


# Woerterbuch (13.12.2026): die Woerter, die in sichtbaren Texten nicht mehr stehen sollen.
# Namen, Untertitel und Beschreibungen sieht jede Person mit Punkten, offene seit
# 14.12.2026 als graue Plaetze; das Frontend-Skript sieht diese Server-Texte nicht.
_WOERTERBUCH = Path(__file__).resolve().parents[7] / "scripts" / "sichtbare-woerter.txt"


def _alte_woerter() -> list:
    muster = []
    for zeile in _WOERTERBUCH.read_text(encoding="utf-8").splitlines():
        zeile = zeile.strip()
        if not zeile or zeile.startswith("#") or zeile.startswith("frei "):
            continue
        _, _, rest = zeile.partition(": ")
        regex, _, _ = rest.partition(" -> ")
        muster.append(re.compile(regex.strip(), re.IGNORECASE))
    return muster


def test_meilenstein_texte_ohne_alte_woerter():
    muster = _alte_woerter()
    assert len(muster) >= 5
    for m in MEILENSTEINE:
        for text in (m.name, m.untertitel, m.beschreibung):
            treffer = [r.pattern for r in muster if r.search(text)]
            assert not treffer, (m.kennung, text, treffer)
