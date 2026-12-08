"""
Kontern-Haeppchen (services/haeppchen_service.py): Inhalt pruefen, Woche als Montag,
Haeppchen dieser Woche mit Cache, Zahl der Regeln, Pflege. Speicher als Attrappe.
"""

import copy
from datetime import date

import pytest

from services.haeppchen_service import (
    ARTEN,
    STARTINHALT,
    HaeppchenService,
    HaeppchenUngueltig,
    inhalt_pruefen,
    montag,
)

pytestmark = [pytest.mark.unit]

MITTWOCH = date(2026, 12, 9)
MONTAG = date(2026, 12, 7)


class Speicher:
    def __init__(self):
        self.daten = {}
        self.lesungen = 0
        self.fehler = False

    def fuer_woche(self, woche):
        self.lesungen += 1
        if self.fehler:
            raise RuntimeError("db weg")
        return {a: i for (w, a), i in self.daten.items() if w == woche}

    def ab(self, woche):
        return [(w, a, i) for (w, a), i in sorted(self.daten.items()) if w >= woche]

    def regeln_bis(self, woche):
        return [i for (w, _a), i in self.daten.items() if w <= woche]

    def setzen(self, woche, art, inhalt):
        self.daten[(woche, art)] = inhalt

    def loeschen(self, woche, art):
        self.daten.pop((woche, art), None)


@pytest.fixture
def speicher():
    return Speicher()


def _dienst(speicher, heute=MITTWOCH, cache=60.0, uhr=lambda: 0.0):
    return HaeppchenService(
        fuer_woche=speicher.fuer_woche,
        ab=speicher.ab,
        regeln_bis=speicher.regeln_bis,
        setzen=speicher.setzen,
        loeschen=speicher.loeschen,
        heute=lambda: heute,
        cache_sekunden=cache,
        uhr=uhr,
    )


def _inhalt(**anders):
    inhalt = copy.deepcopy(STARTINHALT["antworten"])
    inhalt.update(anders)
    return inhalt


def test_startinhalt_gilt_fuer_alle_arten():
    assert set(STARTINHALT) == set(ARTEN)
    for roh in STARTINHALT.values():
        inhalt = inhalt_pruefen(roh)
        assert len(inhalt.antworten) == 3
        assert inhalt.beste == "b"


def test_startinhalt_ohne_personennamen_in_quellen():
    # Als Quelle nur der Werktitel (Rechte der Urheber offen)
    for roh in STARTINHALT.values():
        assert "robdwillis" not in roh["quelle"]
        assert "Fernbach" not in roh["quelle"]


def test_montag():
    assert montag(MITTWOCH) == MONTAG
    assert montag(MONTAG) == MONTAG
    assert montag(date(2026, 12, 13)) == MONTAG


def test_inhalt_bereinigt_leerraum_und_absaetze():
    inhalt = inhalt_pruefen(
        _inhalt(
            aussage="  Die  Wärmepumpe\n ist teuer. ", warum="Eins  zwei.\n\n\n  Drei. "
        )
    )
    assert inhalt.aussage == "Die Wärmepumpe ist teuer."
    assert inhalt.warum == "Eins zwei.\n\nDrei."


@pytest.mark.parametrize(
    "anders, teil",
    [
        ({"aussage": ""}, "aussage: fehlt"),
        ({"aussage": "x" * 201}, "aussage: höchstens 200 Zeichen"),
        ({"regel": "Sag‮weg"}, "regel: ohne Steuerzeichen"),
        ({"beste": "d"}, "beste: a, b oder c"),
        ({"antworten": STARTINHALT["antworten"]["antworten"][:2]}, "genau drei"),
        (
            {
                "antworten": [
                    {"text": "a", "urteil": ""},
                    {"text": "b", "urteil": "x"},
                    {"text": "c", "urteil": "y"},
                ]
            },
            "Antwort A, urteil: fehlt",
        ),
    ],
)
def test_inhalt_ungueltig_mit_deutschem_text(anders, teil):
    with pytest.raises(HaeppchenUngueltig) as fehler:
        inhalt_pruefen(_inhalt(**anders))
    assert teil in fehler.value.antworttext


def test_fehlendes_feld_ohne_englischen_text():
    roh = _inhalt()
    del roh["quelle"]
    with pytest.raises(HaeppchenUngueltig) as fehler:
        inhalt_pruefen(roh)
    assert "quelle: fehlt" in fehler.value.antworttext
    assert "Field required" not in fehler.value.antworttext


def test_aktuelle_in_reihenfolge_der_arten(speicher):
    speicher.daten[(MONTAG, "einladen")] = STARTINHALT["einladen"]
    speicher.daten[(MONTAG, "antworten")] = STARTINHALT["antworten"]
    speicher.daten[(date(2026, 11, 30), "nachfragen")] = STARTINHALT["nachfragen"]

    liste, regeln = _dienst(speicher).aktuelle()

    assert [h.art for h in liste] == ["antworten", "einladen"]
    # Alle Regeln bis heute, auch die der Vorwoche
    assert regeln == 3


def test_regeln_ohne_doppelte_und_ohne_kuenftige(speicher):
    speicher.daten[(MONTAG, "antworten")] = STARTINHALT["antworten"]
    speicher.daten[(date(2026, 11, 30), "antworten")] = _inhalt(
        regel=" 🌱 sag, wofür du bist. "
    )
    speicher.daten[(date(2026, 12, 14), "einladen")] = STARTINHALT["einladen"]

    _liste, regeln = _dienst(speicher).aktuelle()

    assert regeln == 1


def test_aktuelle_mit_cache_und_neu_nach_setzen(speicher):
    dienst = _dienst(speicher)
    dienst.aktuelle()
    dienst.aktuelle()
    assert speicher.lesungen == 1

    dienst.setzen(MONTAG, "antworten", STARTINHALT["antworten"])
    liste, _ = dienst.aktuelle()

    assert speicher.lesungen == 2
    assert [h.art for h in liste] == ["antworten"]


def test_lesefehler_heisst_keine(speicher):
    speicher.fehler = True
    assert _dienst(speicher).aktuelle() == ([], 0)


def test_ungueltiger_gespeicherter_inhalt_fehlt(speicher):
    speicher.daten[(MONTAG, "antworten")] = {"aussage": "halb"}
    speicher.daten[(MONTAG, "einladen")] = STARTINHALT["einladen"]
    liste, _ = _dienst(speicher).aktuelle()
    assert [h.art for h in liste] == ["einladen"]


def test_setzen_nur_montag_bekannte_art_nicht_vergangen(speicher):
    dienst = _dienst(speicher)
    with pytest.raises(HaeppchenUngueltig, match="Montag"):
        dienst.setzen(MITTWOCH, "antworten", STARTINHALT["antworten"])
    with pytest.raises(HaeppchenUngueltig, match="Unbekannte Art"):
        dienst.setzen(MONTAG, "quiz", STARTINHALT["antworten"])
    with pytest.raises(HaeppchenUngueltig, match="vergangene"):
        dienst.setzen(date(2026, 11, 30), "antworten", STARTINHALT["antworten"])
    assert speicher.daten == {}


def test_setzen_speichert_bereinigt(speicher):
    _dienst(speicher).setzen(MONTAG, "antworten", _inhalt(kontext="  📰  Zeitung "))
    assert speicher.daten[(MONTAG, "antworten")]["kontext"] == "📰 Zeitung"


def test_kommende_ab_dieser_woche_nach_woche_und_art(speicher):
    speicher.daten[(date(2026, 11, 30), "antworten")] = STARTINHALT["antworten"]
    speicher.daten[(date(2026, 12, 14), "antworten")] = STARTINHALT["antworten"]
    speicher.daten[(MONTAG, "einladen")] = STARTINHALT["einladen"]
    speicher.daten[(MONTAG, "antworten")] = STARTINHALT["antworten"]

    liste = _dienst(speicher).kommende()

    assert [(h.woche, h.art) for h in liste] == [
        (MONTAG, "antworten"),
        (MONTAG, "einladen"),
        (date(2026, 12, 14), "antworten"),
    ]


def test_loeschen(speicher):
    dienst = _dienst(speicher)
    dienst.setzen(MONTAG, "antworten", STARTINHALT["antworten"])
    dienst.aktuelle()
    dienst.loeschen(MONTAG, "antworten")
    assert dienst.aktuelle() == ([], 0)


def test_loeschen_nicht_fuer_vergangene_wochen(speicher):
    alt = date(2026, 11, 30)
    speicher.daten[(alt, "antworten")] = STARTINHALT["antworten"]
    with pytest.raises(HaeppchenUngueltig, match="vergangene"):
        _dienst(speicher).loeschen(alt, "antworten")
    assert (alt, "antworten") in speicher.daten
