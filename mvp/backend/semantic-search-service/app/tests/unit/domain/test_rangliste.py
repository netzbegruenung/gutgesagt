"""Rangliste je Saison (#793): Wortlaut, Ranglistenname und Plaetze."""

import random

import pytest

from domain.rangliste import (
    AKTUELLER_WORTLAUT,
    EIGENSCHAFTEN,
    FORTSCHRITT_AB,
    MIN_TEILNEHMENDE,
    OHNE_NAMEN,
    PLAETZE,
    TIERE,
    WORTLAUTE,
    Fortschritt,
    fortschritt,
    neuer_ranglistenname,
    rangliste_bilden,
)

pytestmark = pytest.mark.unit

# Wortgleich aus #793; aendert sich der Text, braucht er eine neue Kennung.
WORTLAUT_AUS_DEM_ISSUE = (
    "Ich willige ausdrücklich ein, dass ich in der Rangliste der laufenden Saison "
    "erscheine, mit meinem Ranglistennamen, meinem Platz und meinen Punkten (Art. 9 "
    "Abs. 2 lit. a DSGVO). Der Ranglistenname wird zufällig vergeben, außer ich wähle "
    "selbst meinen Anzeigenamen. Sehen können die Rangliste nur Angemeldete, die selbst "
    "mitmachen, und erst ab zehn Teilnehmenden. Daraus lässt sich schließen, dass und "
    "wie stark ich mich bei Gut gesagt engagiere. Angemeldet sind nicht nur Mitglieder, "
    "und Screenshots kann Gut gesagt nicht verhindern. Ich kann die Einwilligung "
    "jederzeit unter „Meine Beiträge“ widerrufen; dann verschwinde ich sofort aus der "
    "Rangliste."
)


def test_wortlaut_wortgleich_mit_kennung():
    # Bleibt stehen: Zu ihm sind Antworten gespeichert (Art. 7 Abs. 1 DSGVO).
    assert WORTLAUTE["rangliste-2026-11-25"] == WORTLAUT_AUS_DEM_ISSUE


def test_aktueller_wortlaut_nennt_den_richtigen_ort():
    """Jura 09.12.: Widerrufen wird in den Datenschutz-Einstellungen im Profilmenue."""
    assert AKTUELLER_WORTLAUT == "rangliste-2026-12-09"
    assert "Meine Beiträge" not in WORTLAUTE[AKTUELLER_WORTLAUT]
    assert (
        "Ich kann die Einwilligung jederzeit im Profilmenü unter "
        "„Datenschutz-Einstellungen“ widerrufen" in WORTLAUTE[AKTUELLER_WORTLAUT]
    )
    assert WORTLAUTE[AKTUELLER_WORTLAUT] == WORTLAUT_AUS_DEM_ISSUE.replace(
        "unter „Meine Beiträge“", "im Profilmenü unter „Datenschutz-Einstellungen“"
    )


def test_ranglistenname_aus_den_listen():
    name = neuer_ranglistenname(set())

    eigenschaft, tier, zahl = name.split(" ")
    assert eigenschaft in EIGENSCHAFTEN
    assert tier in TIERE
    assert 10 <= int(zahl) <= 99


def test_ranglistenname_zufaellig_nicht_aus_der_kennung():
    """Wer eine Kennung kennt, kann den Namen nicht ausrechnen (Review zu #793)."""
    namen = {neuer_ranglistenname(set()) for _ in range(50)}

    assert len(namen) > 45


def test_ranglistenname_meidet_vergebene():
    zufall = random.Random(7)
    erster = neuer_ranglistenname(set(), random.Random(7))

    zweiter = neuer_ranglistenname({erster}, zufall)

    assert zweiter != erster


def test_ranglistenname_alle_vergeben_gibt_trotzdem_einen():
    class Immer:
        def choice(self, folge):
            return folge[0]

        def randint(self, a, b):
            return a

    vergeben = {f"{EIGENSCHAFTEN[0]} {TIERE[0]} 10"}

    assert neuer_ranglistenname(vergeben, Immer()) in vergeben


def test_gleiche_namen_in_der_liste_unterscheidbar():
    punkte = _punkte(10)
    namen = {k: "Flinke Amsel 42" for k in punkte}

    rangliste = rangliste_bilden(punkte, namen, "p00")

    gezeigt = [p.name for p in rangliste.oben]
    assert len(set(gezeigt)) == 10
    assert gezeigt[0] == "Flinke Amsel 42"
    assert gezeigt[1] == "Flinke Amsel 42 (2)"


def _punkte(anzahl: int) -> dict:
    return {f"p{i:02d}": 100 - i for i in range(anzahl)}


def test_unter_zehn_teilnehmenden_keine_rangliste():
    assert rangliste_bilden(_punkte(MIN_TEILNEHMENDE - 1), {}, "p00") is None


def test_ab_zehn_teilnehmenden_die_ersten_zehn():
    rangliste = rangliste_bilden(_punkte(MIN_TEILNEHMENDE), {}, "p03")

    assert rangliste is not None
    assert [p.platz for p in rangliste.oben] == list(range(1, 11))
    assert rangliste.oben[3].ich is True
    assert rangliste.eigener is None
    assert rangliste.teilnehmende == 10


def test_eigener_platz_unter_den_ersten_zehn_kommt_dazu():
    rangliste = rangliste_bilden(_punkte(14), {}, "p12")

    assert len(rangliste.oben) == PLAETZE
    assert not any(p.ich for p in rangliste.oben)
    assert rangliste.eigener.platz == 13
    assert rangliste.eigener.ich is True
    assert rangliste.eigener.punkte == 88


def test_gleiche_punkte_teilen_den_platz():
    punkte = _punkte(10)
    punkte["p01"] = punkte["p02"] = 50

    rangliste = rangliste_bilden(punkte, {}, "p00")
    plaetze = {p.punkte: p.platz for p in rangliste.oben}

    assert plaetze[50] == 9
    assert [p.platz for p in rangliste.oben].count(9) == 2
    assert rangliste.oben[-1].platz == 9


def test_namen_aus_der_zuordnung_ohne_eintrag_ersatz():
    rangliste = rangliste_bilden(_punkte(10), {"p00": "Kim B."}, "p05")

    assert rangliste.oben[0].name == "Kim B."
    assert rangliste.oben[1].name == OHNE_NAMEN


def test_abzeichen_stehen_am_platz_nur_wo_vorhanden():
    punkte = {f"k{i}": 100 - i for i in range(10)}
    namen = {k: f"Name {k}" for k in punkte}

    liste = rangliste_bilden(punkte, namen, "k0", {"k0": 3, "k5": 1})

    assert liste.oben[0].abzeichen == 3
    assert liste.oben[5].abzeichen == 1
    assert liste.oben[1].abzeichen is None
    # Ohne Angabe (bisheriges Modell) keine Abzeichen
    assert all(p.abzeichen is None for p in rangliste_bilden(punkte, namen, "k0").oben)


# --- Fortschritt bis zur Rangliste (Schalter rangliste_fortschritt, 08.12.2026) ----


def test_fortschritt_grenzen():
    """Sebastian 08.12.: die Zahl erst bei mehr als fuenf; Jura 08.12.: ohne Namen."""
    assert FORTSCHRITT_AB == 6
    assert MIN_TEILNEHMENDE == 10


@pytest.mark.parametrize(
    "anzahl,erwartet",
    [
        (0, Fortschritt(None)),
        (5, Fortschritt(None)),
        (6, Fortschritt(6)),
        (9, Fortschritt(9)),
        (10, None),
        (11, None),
    ],
)
def test_fortschritt_zahl_nur_von_sechs_bis_unter_zehn(anzahl, erwartet):
    assert fortschritt(anzahl) == erwartet
