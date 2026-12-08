"""
Satz-Feed (domain/satz_feed.py): welche freigegebenen Saetze die Startseite zeigt und
was davon nach aussen geht.
"""

from dataclasses import fields
from datetime import datetime, timedelta, timezone

import pytest
from pydantic import TypeAdapter, ValidationError

from domain.satz_feed import (
    ANZEIGE_TAGE,
    FEED_MAX,
    FeedSatz,
    Kandidat,
    StartseiteWortlaut,
    feed_auswahl,
    netzwerk,
    satz_zeigbar,
    uebernimmt_hinweis,
)

pytestmark = pytest.mark.unit

JETZT = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
WARTEN = timedelta(hours=24)


def _k(
    satz="Windkraft schafft Jobs vor Ort",
    vor=timedelta(days=2),
    einwurf="e1",
    satz_id="s1",
    person="alice",
    url=None,
    hinweis=None,
):
    return Kandidat(
        satz_id=satz_id,
        einwurf_id=einwurf,
        satz=satz,
        user_id=person,
        freigegeben_am=JETZT - vor,
        url=url,
        hinweis=hinweis,
        themen=["klima"],
    )


def _auswahl(*kandidaten, zaehlende=frozenset({"alice", "bob"})):
    return feed_auswahl(kandidaten, set(zaehlende), JETZT, WARTEN)


def test_erscheint_erst_nach_der_wartezeit():
    assert _auswahl(_k(vor=timedelta(hours=23))) == []
    assert len(_auswahl(_k(vor=timedelta(hours=25)))) == 1


def test_hoechstens_sieben_tage_nach_dem_erscheinen():
    assert (
        len(
            _auswahl(
                _k(vor=WARTEN + timedelta(days=ANZEIGE_TAGE) - timedelta(minutes=1))
            )
        )
        == 1
    )
    assert _auswahl(_k(vor=WARTEN + timedelta(days=ANZEIGE_TAGE, minutes=1))) == []


def test_ohne_zaehlende_einwilligung_nicht():
    assert _auswahl(_k(person="carla")) == []


@pytest.mark.parametrize(
    "satz",
    [
        "Frag mal @klimaleugner dazu",
        "Steht auf https://example.org/x",
        "Siehe www.beispiel.de",
        "Siehe beispiel.de fuer mehr",
        "Schreib an jemand@example.org",
        "Ruf an: 0171 2345678",
        "Mehr unter bit.ly/abc",
        "Kanal t.me/beispiel",
        "Alles auf linktr.ee/beispiel",
        "Bericht auf beispiel.co.uk/x",
        "Frag ＠handle",
        "Mail an max(at)gmx punkt de",
        "Mail an max[at]example",
    ],
)
def test_filter_namen_at_und_adressen(satz):
    assert not satz_zeigbar(satz)
    assert _auswahl(_k(satz=satz)) == []


@pytest.mark.parametrize(
    "satz",
    [
        "100 000 neue Jobs durch Windkraft",
        "Bis 2045 klimaneutral, nicht 2050",
        "Windkraft, z.B. im Norden, lohnt sich.",
        "Das stimmt nicht.Punkt.",
    ],
)
def test_zahlen_bleiben_zeigbar(satz):
    assert satz_zeigbar(satz)


def test_je_einwurf_der_zuerst_freigegebene():
    erster = _k(satz="Erster Satz", satz_id="s1", vor=timedelta(days=3))
    zweiter = _k(satz="Zweiter Satz", satz_id="s2", person="bob", vor=timedelta(days=2))

    assert [s.id for s in _auswahl(zweiter, erster)] == ["s1"]


def test_neueste_zuerst_und_hoechstens_feed_max():
    kandidaten = [
        _k(einwurf=f"e{i}", satz_id=f"s{i}", vor=timedelta(days=2, hours=i))
        for i in range(FEED_MAX + 2)
    ]

    assert [s.id for s in _auswahl(*kandidaten)] == [f"s{i}" for i in range(FEED_MAX)]


def test_nach_aussen_keine_personen_links_oder_einwurf():
    """Nur Satz, Themen, Netzwerk als Wort und Alter; die ID ist die des Satzes (Melden)."""
    assert {f.name for f in fields(FeedSatz)} == {
        "id",
        "satz",
        "themen",
        "netzwerk",
        "alter_tage",
    }
    [satz] = _auswahl(_k(url="https://www.instagram.com/p/abc/", vor=timedelta(days=3)))
    assert satz.netzwerk == "Instagram"
    assert "instagram.com" not in repr(satz)
    assert "alice" not in repr(satz)
    assert satz.alter_tage == 2


@pytest.mark.parametrize(
    "url, wort",
    [
        (None, None),
        ("", None),
        ("https://m.youtube.com/watch?v=1", "YouTube"),
        ("https://twitter.com/a/status/1", "X"),
        ("https://bsky.app/profile/a", "Bluesky"),
        ("https://notinstagram.com/p/1", "Web"),
        ("https://instagram.com.example.org/p/1", "Web"),
        ("kein link", "Web"),
    ],
)
def test_netzwerk_als_wort(url, wort):
    assert netzwerk(url) == wort


def test_nur_bekannte_erklaerungstexte():
    adapter = TypeAdapter(StartseiteWortlaut)
    assert adapter.validate_python("startseite-satz-2026-12-08")
    with pytest.raises(ValidationError):
        adapter.validate_python("erfunden")


@pytest.mark.parametrize(
    "satz, hinweis",
    [
        ("Windkraft zerstört die Landschaft.", "Windkraft zerstört die Landschaft!"),
        # Unveraenderter Vorschlag: der erste Satz eines langen Hinweises
        (
            "Windkraft zerstört die Landschaft.",
            "Windkraft zerstört die Landschaft. " + "x " * 80,
        ),
        # Satz enthaelt den Hinweis
        (
            "Falsch: windkraft zerstört die landschaft",
            "Windkraft zerstört die Landschaft",
        ),
        # Kurz, aber gleich dem Hinweis
        ("Nein!", "nein"),
        # Links im Hinweis zaehlen nicht
        (
            "Windkraft zerstört die Landschaft",
            "https://example.org/a Windkraft zerstört die Landschaft",
        ),
    ],
)
def test_satz_aus_dem_hinweis_erscheint_nie(satz, hinweis):
    """Jura 08.12.2026 MUSS: Den Hinweis deckt die Einwilligung der Autorin nicht."""
    assert uebernimmt_hinweis(satz, hinweis)
    assert _auswahl(_k(satz=satz, hinweis=hinweis)) == []


@pytest.mark.parametrize(
    "satz, hinweis",
    [
        (
            "Windräder schaffen Arbeitsplätze vor Ort.",
            "Windkraft zerstört die Landschaft.",
        ),
        ("Windräder schaffen Arbeitsplätze vor Ort.", None),
        # Wortgrenzen: "Wind" ist kein Stueck aus "Windkraft"
        ("Wind", "Windkraft zerstört die Landschaft."),
        # Unter vier Woertern zaehlt nur "gleich" (Jura, Freigabe zu ffebe2b2)
        ("Nein.", "Nein, Windkraft zerstört die Landschaft."),
        ("Stimmt so nicht", "Das stimmt so nicht, Windkraft zerstört die Landschaft."),
        ("Nein danke", "Nein"),
    ],
)
def test_eigene_worte_bleiben(satz, hinweis):
    assert not uebernimmt_hinweis(satz, hinweis)


def test_stueck_aus_dem_hinweis_ab_vier_woertern():
    hinweis = "Das stimmt so nicht, Windkraft zerstört die Landschaft."
    assert not uebernimmt_hinweis("die Landschaft", hinweis)
    assert uebernimmt_hinweis("Windkraft zerstört die Landschaft", hinweis)
