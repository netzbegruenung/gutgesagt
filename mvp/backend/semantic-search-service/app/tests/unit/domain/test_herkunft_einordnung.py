"""
Einordnung auffaelliger Links (domain/herkunft_einordnung.py): Bot-Schutz und Drosselung
sind nicht pruefbar, Umzuege nur in der Form oder von doi.org harmlos, der Rest echt.
Faelle nach dem Prod-Stand vom 01.12.2026 (153 auffaellig, viele Fehlalarme).
"""

from datetime import datetime, timezone

import pytest

from domain.herkunft_einordnung import (
    HARMLOS,
    KAPUTT,
    NICHT_PRUEFBAR,
    UMGEZOGEN,
    gruppe,
    harmlos_umgezogen,
    zustand,
)
from repositories.herkunft_pruefung_repository import (
    HerkunftPruefung,
    HerkunftPruefungStand,
)
from services.herkunft_pruefen import eingeordnet

pytestmark = pytest.mark.unit


@pytest.mark.parametrize(
    "ergebnis, status, adresse, ziel, erwartet",
    [
        # Bot-Schutz: 400 nach Weiterleitung auf eine Fehlerseite
        (
            "fehler",
            400,
            "https://www.bund.example/DE/seite.html",
            "https://www.bund.example/error_path/400.html?al_req_id=abc",
            NICHT_PRUEFBAR,
        ),
        ("fehler", 400, "https://a.example/x", None, NICHT_PRUEFBAR),
        ("fehler", 429, "https://a.example/x", None, NICHT_PRUEFBAR),
        # 401, 403, 999 koennen echt gesperrt sein: bleiben echte Faelle
        ("fehler", 403, "https://a.example/x", None, KAPUTT),
        ("fehler", 401, "https://a.example/x", None, KAPUTT),
        ("fehler", 999, "https://linkedin.example/x", None, KAPUTT),
        # Echte Faelle
        ("tot", 404, "https://a.example/weg", None, KAPUTT),
        ("tot", 410, "https://a.example/weg", None, KAPUTT),
        ("nicht_erreichbar", None, "https://a.example/", None, KAPUTT),
        ("fehler", 500, "https://a.example/x", None, KAPUTT),
        ("fehler", 503, "https://a.example/x", None, KAPUTT),
        # Zu viele Weiterleitungen
        ("fehler", None, "https://a.example/x", "https://a.example/y", KAPUTT),
        ("gesperrt", None, "https://a.example/x", "http://10.0.0.7/", KAPUTT),
        # Umzuege
        (
            "umgezogen",
            200,
            "https://amt.example/pm/123",
            "https://neu.example/presse/123",
            UMGEZOGEN,
        ),
        (
            "umgezogen",
            200,
            "https://quelle.example/Studie-2024",
            "https://quelle.example/studie-2024/",
            HARMLOS,
        ),
        (
            "umgezogen",
            200,
            "https://doi.org/10.1000/xyz",
            "https://verlag.example/artikel/xyz",
            HARMLOS,
        ),
    ],
)
def test_gruppe(ergebnis, status, adresse, ziel, erwartet):
    assert gruppe(ergebnis, status, adresse, ziel) == erwartet


@pytest.mark.parametrize(
    "adresse, ziel, harmlos",
    [
        ("http://a.example/x", "https://a.example/x", True),
        ("https://a.example/x", "https://www.a.example/x/", True),
        ("https://a.example/Seite", "https://a.example/seite", True),
        ("https://a.example/a%20b", "https://a.example/a b", True),
        ("https://dx.doi.org/10.1/x", "https://verlag.example/x", True),
        # Anderer Pfad, andere Abfrage, anderer Host: ein echter Umzug
        ("https://a.example/x", "https://a.example/y", False),
        ("https://a.example/x?id=1", "https://a.example/x?id=2", False),
        ("https://a.example/x", "https://b.example/x", False),
        ("https://a.example/x", None, False),
    ],
)
def test_harmlos_umgezogen(adresse, ziel, harmlos):
    assert harmlos_umgezogen(adresse, ziel) is harmlos


def _zeile(nr, gruppe_):
    zeit = datetime(2026, 11, 20 + nr % 5, tzinfo=timezone.utc)
    return HerkunftPruefung(
        herkunft_id=f"id-{nr}",
        adresse=f"https://a.example/{nr}",
        ergebnis="fehler",
        http_status=None,
        ziel=None,
        geprueft_am=zeit,
        auffaellig_seit=zeit,
        gruppe=gruppe_,
    )


def test_eingeordnet_echte_zuerst_zaehlt_alle_kuerzt_die_liste():
    zeilen = [
        _zeile(1, NICHT_PRUEFBAR),
        _zeile(2, HARMLOS),
        _zeile(3, KAPUTT),
        _zeile(4, UMGEZOGEN),
        _zeile(5, NICHT_PRUEFBAR),
        _zeile(6, KAPUTT),
    ]
    stand = HerkunftPruefungStand(
        geprueft=10, letzter_lauf=None, auffaellig_gesamt=6, auffaellig=zeilen
    )

    ergebnis = eingeordnet(stand, 3)

    # Echte Faelle zuerst, darin die Reihenfolge des Repositorys (laengste zuerst)
    assert [z.adresse for z in ergebnis.auffaellig] == [
        "https://a.example/3",
        "https://a.example/6",
        "https://a.example/4",
    ]
    assert ergebnis.gruppen == {
        KAPUTT: 2,
        UMGEZOGEN: 1,
        HARMLOS: 1,
        NICHT_PRUEFBAR: 2,
    }
    assert ergebnis.auffaellig_gesamt == 6


@pytest.mark.parametrize(
    "ergebnis, fehltage, erwartet",
    [
        ("ok", 0, "geht"),
        ("umgezogen", 0, "geht"),
        # Erst nach drei verschiedenen Tagen tot, vorher sagt die Auswertung nichts
        ("tot", 1, None),
        ("tot", 2, None),
        ("tot", 3, "tot"),
        ("nicht_erreichbar", 2, None),
        ("nicht_erreichbar", 3, "tot"),
        # Nie tot, auch nicht nach vielen Fehltagen davor
        ("fehler", 9, "nicht_pruefbar"),
        ("zeitueberschreitung", 9, "nicht_pruefbar"),
        ("robots", 9, "nicht_pruefbar"),
        ("ausgelassen", 9, "nicht_pruefbar"),
        ("gesperrt", 9, "nicht_pruefbar"),
    ],
)
def test_zustand_fuer_die_auswertung(ergebnis, fehltage, erwartet):
    assert zustand(ergebnis, fehltage) == erwartet


def test_robots_ist_fuer_admins_nicht_pruefbar():
    assert gruppe("robots", None, "https://a.example/", None) == NICHT_PRUEFBAR
