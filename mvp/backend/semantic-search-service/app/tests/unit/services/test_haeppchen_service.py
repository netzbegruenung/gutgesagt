"""
Kontern-Haeppchen (services/haeppchen_service.py): Inhalt pruefen, Woche als Montag,
Haeppchen dieser Woche mit Cache, Zahl der Regeln, Pflege. Speicher als Attrappe.
"""

import copy
from datetime import date, timedelta

import pytest

from services.haeppchen_service import (
    ARTEN,
    STARTINHALT,
    VORRAT,
    HaeppchenInhalt,
    HaeppchenInzwischenGeaendert,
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


def test_eingereichte_vergangener_wochen_lassen_sich_loeschen(speicher):
    # Etwa nach einer Meldung, wenn es die Einreichung nicht mehr gibt
    alt, aelter = date(2026, 11, 30), date(2026, 11, 23)
    for w, art in [
        (aelter, "antworten"),
        (aelter, "einladen"),
        (alt, "antworten"),
        (MONTAG, "antworten"),
    ]:
        speicher.daten[(w, art)] = STARTINHALT[art]
    dienst = _mit_eingereichten(
        speicher, (aelter, "antworten"), (alt, "antworten"), (MONTAG, "antworten")
    )

    fruehere = dienst.eingereichte_fruehere()
    assert [(h.woche, h.art) for h in fruehere] == [
        (alt, "antworten"),
        (aelter, "antworten"),
    ]
    assert all(h.eingereicht for h in fruehere)
    # Auch diese Woche: Die Admin-Seite sagt dazu, dass Zurueckziehen Aenderungen loescht
    speicher.daten[(MONTAG, "einladen")] = STARTINHALT["einladen"]
    assert [(h.art, h.eingereicht) for h in dienst.kommende()] == [
        ("antworten", True),
        ("einladen", False),
    ]
    del speicher.daten[(MONTAG, "einladen")]

    assert dienst.spickzettel_regeln()
    dienst.loeschen(aelter, "antworten")
    dienst.loeschen(alt, "antworten")
    assert (alt, "antworten") not in speicher.daten
    with pytest.raises(HaeppchenUngueltig, match="vergangene"):
        dienst.loeschen(aelter, "einladen")
    # Gleich weg, nicht erst nach dem Zwischenspeicher
    assert {(r.woche, r.art) for r in dienst.spickzettel_regeln()} == {
        (MONTAG, "antworten"),
        (aelter, "einladen"),
    }


# Masche, Hilfe und Auffrischen (UX-Recherche Nr. 2, 4, 6; Entscheidung 08.12.2026)

VORWOCHE = date(2026, 11, 30)


def test_masche_und_hilfe_sind_optional():
    roh = _inhalt()
    for feld in ("masche", "masche_motiv", "hilfe"):
        roh.pop(feld, None)
    inhalt = inhalt_pruefen(roh)
    assert inhalt.masche is None
    assert inhalt.masche_motiv is None
    assert inhalt.hilfe is None


def test_masche_bereinigt_mit_motiv_aus_der_liste():
    inhalt = inhalt_pruefen(
        _inhalt(
            masche="  Angst  vor Kosten ", masche_motiv="🎭", hilfe=" Achte  drauf. "
        )
    )
    assert inhalt.masche == "Angst vor Kosten"
    assert inhalt.masche_motiv == "🎭"
    assert inhalt.hilfe == "Achte drauf."


@pytest.mark.parametrize(
    "anders, teil",
    [
        ({"masche": "x" * 41}, "masche: höchstens 40 Zeichen"),
        ({"hilfe": "x" * 121}, "hilfe: höchstens 120 Zeichen"),
        (
            {"masche": "Angst", "masche_motiv": "😱"},
            "masche_motiv: nur aus der Motivliste",
        ),
        ({"masche": None, "masche_motiv": "🎭"}, "masche_motiv: nur mit Masche"),
    ],
)
def test_masche_und_hilfe_ungueltig(anders, teil):
    with pytest.raises(HaeppchenUngueltig) as fehler:
        inhalt_pruefen(_inhalt(**anders))
    assert teil in fehler.value.antworttext


def test_startinhalt_hat_masche_motiv_und_hilfe():
    for roh in STARTINHALT.values():
        inhalt = inhalt_pruefen(roh)
        assert inhalt.masche and inhalt.masche_motiv and inhalt.hilfe


def _mit_masche(art, masche, motiv="🎭"):
    return {**copy.deepcopy(STARTINHALT[art]), "masche": masche, "masche_motiv": motiv}


def test_auffrischen_aus_der_vorwoche_mit_zweiter_masche(speicher):
    speicher.daten[(VORWOCHE, "antworten")] = _mit_masche(
        "antworten", "Angst vor Kosten"
    )
    speicher.daten[(VORWOCHE, "nachfragen")] = _mit_masche(
        "nachfragen", "Alle wissen das", "📣"
    )
    speicher.daten[(MONTAG, "antworten")] = _mit_masche("antworten", "Neid")

    fragen = _dienst(speicher).auffrischen()

    assert [f.art for f in fragen] == ["antworten", "nachfragen"]
    erste = fragen[0]
    assert erste.aussage == STARTINHALT["antworten"]["aussage"]
    assert (erste.masche, erste.masche_motiv) == ("Angst vor Kosten", "🎭")
    assert erste.regel == STARTINHALT["antworten"]["regel"]
    # Die zweite Masche zur Wahl: aus früheren Häppchen, nie die dieser Woche
    assert (erste.andere_masche, erste.andere_motiv) == ("Alle wissen das", "📣")
    assert fragen[1].andere_masche == "Angst vor Kosten"


def test_auffrischen_ohne_vorwoche_oder_ohne_zweite_masche_leer(speicher):
    # Keine Vorwoche
    speicher.daten[(MONTAG, "antworten")] = _mit_masche("antworten", "Neid")
    assert _dienst(speicher).auffrischen() == []
    # Vorwoche nur mit einer Masche und keiner älteren: nichts zur Wahl
    speicher.daten[(VORWOCHE, "antworten")] = _mit_masche(
        "antworten", "Angst vor Kosten"
    )
    assert _dienst(speicher).auffrischen() == []
    # Ohne Masche gibt es nichts aufzufrischen
    speicher.daten[(VORWOCHE, "einladen")] = {
        **STARTINHALT["einladen"],
        "masche": None,
        "masche_motiv": None,
    }
    assert [f.art for f in _dienst(speicher).auffrischen()] == []


def test_auffrischen_nimmt_aeltere_maschen_und_ohne_motiv_masken(speicher):
    speicher.daten[(date(2026, 11, 23), "einladen")] = {
        **copy.deepcopy(STARTINHALT["einladen"]),
        "masche": "Befehlston",
        "masche_motiv": None,
    }
    speicher.daten[(VORWOCHE, "antworten")] = _mit_masche(
        "antworten", "Angst vor Kosten"
    )

    fragen = _dienst(speicher).auffrischen()

    assert len(fragen) == 1
    assert fragen[0].andere_masche == "Befehlston"
    assert fragen[0].andere_motiv is None


def test_auffrischen_mit_cache_und_lesefehler_leer(speicher):
    speicher.daten[(VORWOCHE, "antworten")] = _mit_masche(
        "antworten", "Angst vor Kosten"
    )
    speicher.daten[(VORWOCHE, "nachfragen")] = _mit_masche(
        "nachfragen", "Alle wissen das"
    )
    dienst = _dienst(speicher)
    assert len(dienst.auffrischen()) == 2
    lesungen = speicher.lesungen
    assert len(dienst.auffrischen()) == 2
    assert speicher.lesungen == lesungen

    speicher.fehler = True
    assert _dienst(speicher).auffrischen() == []


def test_inhalt_gleich_leeres_optionales_feld_wie_fehlend():
    from services.haeppchen_service import inhalt_gleich

    # Gespeichert wird model_dump(); ein Entwurf von vorher hat die drei Felder nicht
    alt = inhalt_pruefen(
        {**STARTINHALT["einladen"], "masche": None, "masche_motiv": None, "hilfe": None}
    ).model_dump()
    gesehen = copy.deepcopy(alt)
    for feld in ("masche", "masche_motiv", "hilfe"):
        alt.pop(feld)
    assert gesehen["masche"] is None
    assert inhalt_gleich(gesehen, alt)
    assert not inhalt_gleich({**gesehen, "masche": "Neid"}, alt)


def test_auffrischen_aeltere_maschen_reihum_je_woche():
    def andere(heute):
        speicher = Speicher()
        for i, masche in enumerate(["Befehlston", "Neid", "Schwarzmalen"]):
            speicher.daten[(date(2026, 10, 5) + timedelta(days=7 * i), "einladen")] = {
                **copy.deepcopy(STARTINHALT["einladen"]),
                "masche": masche,
                "masche_motiv": None,
            }
        vorwoche = montag(heute) - timedelta(days=7)
        speicher.daten[(vorwoche, "antworten")] = _mit_masche(
            "antworten", "Angst vor Kosten"
        )
        return _dienst(speicher, heute=heute).auffrischen()[0].andere_masche

    gewaehlt = {andere(date(2026, 12, 9) + timedelta(days=7 * n)) for n in range(3)}
    # Fest je Woche, aber reihum: in drei Wochen alle drei
    assert gewaehlt == {"Befehlston", "Neid", "Schwarzmalen"}


# --- Vorrat und Schnellweg (Admin-Seite "Haeppchen", 09.12.2026) -------------------


def _vorrat_dienst(speicher, vorrat):
    frei = set()

    def freigeben(w, a, gesehen=None):
        if (w, a) not in speicher.daten:
            return None
        frei.add((w, a))
        return True

    dienst = HaeppchenService(
        fuer_woche=speicher.fuer_woche,
        ab=speicher.ab,
        regeln_bis=speicher.regeln_bis,
        setzen=speicher.setzen,
        loeschen=speicher.loeschen,
        heute=lambda: MITTWOCH,
        freigeben=freigeben,
        alle_inhalte=lambda: list(speicher.daten.values()),
        vorrat=vorrat,
    )
    return dienst, frei


def _zweite(art):
    return {
        **copy.deepcopy(STARTINHALT[art]),
        "aussage": f"Noch eine Aussage zu {art}.",
    }


def test_vorrat_je_art_gueltig_und_startinhalt_vorn():
    assert set(VORRAT) == set(ARTEN)
    for art, liste in VORRAT.items():
        assert liste and liste[0] == STARTINHALT[art]
        for roh in liste:
            inhalt_pruefen(copy.deepcopy(roh))


def test_vorlage_ist_das_erste_ungelaufene(speicher):
    vorrat = {art: [STARTINHALT[art], _zweite(art)] for art in ARTEN}
    dienst, _ = _vorrat_dienst(speicher, vorrat)
    assert dienst.vorlagen()["antworten"] == (STARTINHALT["antworten"], 2)

    # Gelaufen zaehlt nach der Aussage, in jeder Woche und auch als Entwurf
    speicher.daten[(date(2026, 11, 30), "antworten")] = {
        **STARTINHALT["antworten"],
        "aussage": "  die wärmepumpe ist ein teurer zwang. im altbau frierst du damit. ",
    }
    vorlage, uebrig = dienst.vorlagen()["antworten"]
    assert vorlage["aussage"] == "Noch eine Aussage zu antworten."
    assert uebrig == 1

    speicher.daten[(date(2026, 12, 21), "nachfragen")] = _zweite("antworten")
    assert dienst.vorlagen()["antworten"] == (None, 0)
    # Andere Arten bleiben unberuehrt
    assert dienst.vorlagen()["einladen"][1] == 2


def test_vorlage_ist_eine_kopie(speicher):
    dienst, _ = _vorrat_dienst(speicher, {art: [STARTINHALT[art]] for art in ARTEN})
    vorlage, _ = dienst.vorlagen()["antworten"]
    vorlage["aussage"] = "geaendert"
    assert STARTINHALT["antworten"]["aussage"] != "geaendert"


def test_schnellweg_legt_fest_und_gibt_frei(speicher):
    vorrat = {art: [STARTINHALT[art], _zweite(art)] for art in ARTEN}
    dienst, frei = _vorrat_dienst(speicher, vorrat)
    inhalt = dienst.aus_vorrat_freigeben(MONTAG, "nachfragen")
    assert inhalt.aussage == STARTINHALT["nachfragen"]["aussage"]
    assert (MONTAG, "nachfragen") in speicher.daten
    assert frei == {(MONTAG, "nachfragen")}

    # Die naechste Woche bekommt das naechste
    naechste = dienst.aus_vorrat_freigeben(MONTAG + timedelta(days=7), "nachfragen")
    assert naechste.aussage == "Noch eine Aussage zu nachfragen."

    with pytest.raises(HaeppchenUngueltig, match="aufgebraucht"):
        dienst.aus_vorrat_freigeben(MONTAG + timedelta(days=14), "nachfragen")


def test_schnellweg_ersetzt_keinen_entwurf(speicher):
    dienst, frei = _vorrat_dienst(speicher, {art: [STARTINHALT[art]] for art in ARTEN})
    entwurf = _zweite("antworten")
    speicher.daten[(MONTAG, "antworten")] = entwurf
    with pytest.raises(HaeppchenInzwischenGeaendert):
        dienst.aus_vorrat_freigeben(MONTAG, "antworten")
    assert speicher.daten[(MONTAG, "antworten")] is entwurf
    assert frei == set()


def test_schnellweg_nicht_fuer_vergangene_wochen(speicher):
    dienst, _ = _vorrat_dienst(speicher, {art: [STARTINHALT[art]] for art in ARTEN})
    with pytest.raises(HaeppchenUngueltig):
        dienst.aus_vorrat_freigeben(date(2026, 11, 30), "antworten")


def test_ohne_alle_inhalte_gilt_nichts_als_gelaufen(speicher):
    dienst = _dienst(speicher)
    assert dienst.vorlagen()["antworten"] == (
        STARTINHALT["antworten"],
        len(VORRAT["antworten"]),
    )


def test_schnellweg_atomar_gibt_einen_gleichzeitigen_entwurf_nicht_frei(speicher):
    """Legt jemand zwischen Pruefung und Anlegen einen Entwurf an, bleibt er stehen (409)."""
    frei = set()
    entwurf = _zweite("einladen")

    def anlegen(w, a, inhalt):
        # Inzwischen hat jemand anders angelegt
        speicher.daten[(w, a)] = entwurf
        return False

    dienst = HaeppchenService(
        fuer_woche=speicher.fuer_woche,
        ab=speicher.ab,
        regeln_bis=speicher.regeln_bis,
        setzen=speicher.setzen,
        loeschen=speicher.loeschen,
        heute=lambda: MITTWOCH,
        freigeben=lambda w, a, g=None: frei.add((w, a)) or True,
        alle_inhalte=lambda: list(speicher.daten.values()),
        vorrat={art: [STARTINHALT[art]] for art in ARTEN},
        anlegen=anlegen,
    )
    with pytest.raises(HaeppchenInzwischenGeaendert):
        dienst.aus_vorrat_freigeben(MONTAG, "einladen")
    assert speicher.daten[(MONTAG, "einladen")] is entwurf
    assert frei == set()


def test_schnellweg_atomar_legt_an_und_gibt_frei(speicher):
    frei = set()
    angelegt = []

    def anlegen(w, a, inhalt):
        angelegt.append((w, a))
        speicher.daten[(w, a)] = inhalt
        return True

    dienst = HaeppchenService(
        fuer_woche=speicher.fuer_woche,
        ab=speicher.ab,
        regeln_bis=speicher.regeln_bis,
        setzen=speicher.setzen,
        loeschen=speicher.loeschen,
        heute=lambda: MITTWOCH,
        freigeben=lambda w, a, g=None: frei.add((w, a)) or True,
        alle_inhalte=lambda: list(speicher.daten.values()),
        vorrat={art: [STARTINHALT[art]] for art in ARTEN},
        anlegen=anlegen,
    )
    dienst.aus_vorrat_freigeben(MONTAG, "einladen")
    assert angelegt == [(MONTAG, "einladen")]
    assert frei == {(MONTAG, "einladen")}


def test_spickzettel_regeln_je_regel_einmal_mit_masche_und_bester_antwort(speicher):
    speicher.daten[(VORWOCHE, "antworten")] = _mit_masche(
        "antworten", "Angst vor Kosten", "💸"
    )
    # Dieselbe Regel mit anderem Leerraum und Großschreibung zählt nur einmal
    speicher.daten[(MONTAG, "antworten")] = {
        **_mit_masche("antworten", "Neid"),
        "regel": "  " + STARTINHALT["antworten"]["regel"].upper() + " ",
    }
    speicher.daten[(MONTAG, "einladen")] = {
        **copy.deepcopy(STARTINHALT["einladen"]),
        "masche": None,
        "masche_motiv": None,
    }
    # Spätere Wochen gehören nicht dazu
    speicher.daten[(MONTAG + timedelta(days=7), "nachfragen")] = STARTINHALT[
        "nachfragen"
    ]

    # Wie das Repository: neueste Woche zuerst, die gewinnt bei gleicher Regel
    speicher.regeln_bis = lambda w: [
        i for (x, _a), i in sorted(speicher.daten.items(), reverse=True) if x <= w
    ]
    regeln = _dienst(speicher).spickzettel_regeln()

    assert len(regeln) == 2
    assert not any(r.masche == "Angst vor Kosten" for r in regeln)
    erste = next(r for r in regeln if r.masche == "Neid")
    assert (
        " ".join(erste.regel.split()).lower()
        == STARTINHALT["antworten"]["regel"].lower()
    )
    assert erste.antwort == STARTINHALT["antworten"]["antworten"][1]["text"]
    assert erste.masche_motiv == "🎭"
    ohne = next(r for r in regeln if r.regel == STARTINHALT["einladen"]["regel"])
    assert ohne.masche is None and ohne.masche_motiv is None


def test_spickzettel_regeln_mit_cache_und_lesefehler_leer(speicher):
    speicher.daten[(MONTAG, "antworten")] = STARTINHALT["antworten"]
    dienst = _dienst(speicher)
    assert len(dienst.spickzettel_regeln()) == 1
    speicher.daten[(MONTAG, "einladen")] = STARTINHALT["einladen"]
    # Aus dem Cache: der neue Eintrag kommt erst nach Ablauf
    assert len(dienst.spickzettel_regeln()) == 1

    def kaputt(_woche):
        raise RuntimeError("db weg")

    speicher.regeln_bis = kaputt
    assert _dienst(speicher).spickzettel_regeln() == []


def test_spickzettel_regeln_nennen_das_neueste_haeppchen_wenn_bekannt(speicher):
    # Fuer die Uebernahme in den Spickzettel im Konto (spickzettel_konto)
    speicher.daten[(VORWOCHE, "antworten")] = STARTINHALT["antworten"]
    speicher.daten[(MONTAG, "nachfragen")] = {
        **copy.deepcopy(STARTINHALT["nachfragen"]),
        "regel": STARTINHALT["antworten"]["regel"],
    }
    dienst = HaeppchenService(
        fuer_woche=speicher.fuer_woche,
        ab=speicher.ab,
        regeln_bis=speicher.regeln_bis,
        setzen=speicher.setzen,
        loeschen=speicher.loeschen,
        heute=lambda: MITTWOCH,
        freigegebene_bis=lambda w: [
            (x, a, i)
            for (x, a), i in sorted(speicher.daten.items(), reverse=True)
            if x <= w
        ],
    )

    regeln = dienst.spickzettel_regeln()

    assert [(r.woche, r.art) for r in regeln] == [(MONTAG, "nachfragen")]


def test_spickzettel_regeln_ohne_herkunft_ohne_woche_und_art(speicher):
    speicher.daten[(MONTAG, "antworten")] = STARTINHALT["antworten"]
    (regel,) = _dienst(speicher).spickzettel_regeln()
    assert regel.woche is None and regel.art is None


# Maintainer 17.12.2026 ("Letztes Haeppchen"): ohne freigegebenes Haeppchen dieser Woche
# das der zuletzt freigegebenen Woche, als Haeppchen dieser Woche.
def _mit_letztem(speicher, heute=MITTWOCH):
    dienst = _dienst(speicher, heute=heute)
    # Bewusst ungefiltert (Review PR #1086): dass keine kuenftige Woche kommt, prueft der Dienst
    dienst._freigegebene_bis = lambda w: [
        (x, a, i)
        for (x, a), i in sorted(
            speicher.daten.items(), key=lambda z: z[0], reverse=True
        )
    ]
    return dienst


def test_ohne_haeppchen_dieser_woche_das_letzte_als_dieses(speicher):
    speicher.daten[(date(2026, 11, 23), "einladen")] = STARTINHALT["einladen"]
    speicher.daten[(date(2026, 11, 30), "antworten")] = STARTINHALT["antworten"]
    speicher.daten[(date(2026, 11, 30), "nachfragen")] = STARTINHALT["nachfragen"]
    speicher.daten[(date(2026, 12, 14), "einladen")] = STARTINHALT["einladen"]

    liste, regeln = _mit_letztem(speicher).aktuelle()

    # Nur die neueste freigegebene Woche, nie eine kuenftige; woche = dieser Montag
    assert [(h.art, h.woche, h.freigegeben, h.ersatz_aus) for h in liste] == [
        ("antworten", MONTAG, True, date(2026, 11, 30)),
        ("nachfragen", MONTAG, True, date(2026, 11, 30)),
    ]
    assert liste[0].inhalt == HaeppchenInhalt.model_validate(STARTINHALT["antworten"])
    # Die Zahl der Regeln bleibt die aller Haeppchen bis heute
    assert regeln == 3


def test_eigenes_haeppchen_dieser_woche_geht_vor(speicher):
    speicher.daten[(date(2026, 11, 30), "antworten")] = STARTINHALT["antworten"]
    speicher.daten[(MONTAG, "einladen")] = STARTINHALT["einladen"]

    liste, _ = _mit_letztem(speicher).aktuelle()

    assert [h.art for h in liste] == ["einladen"]


def test_letztes_ungueltig_dann_das_davor(speicher):
    speicher.daten[(date(2026, 11, 23), "nachfragen")] = STARTINHALT["nachfragen"]
    speicher.daten[(date(2026, 11, 30), "antworten")] = {"aussage": "halb"}

    liste, _ = _mit_letztem(speicher).aktuelle()

    assert [(h.art, h.woche) for h in liste] == [("nachfragen", MONTAG)]


def test_ohne_fruehere_oder_ohne_freigegebene_bis_keins(speicher):
    assert _mit_letztem(speicher).aktuelle() == ([], 0)
    speicher.daten[(date(2026, 11, 30), "antworten")] = STARTINHALT["antworten"]
    # Ohne freigegebene_bis (alte Verdrahtung): wie bisher keins
    assert _dienst(speicher).aktuelle()[0] == []


def test_eigenes_haeppchen_ist_kein_ersatz(speicher):
    speicher.daten[(MONTAG, "einladen")] = STARTINHALT["einladen"]
    liste, _ = _mit_letztem(speicher).aktuelle()
    assert [h.ersatz_aus for h in liste] == [None]


def test_im_ersatzfall_keine_auffrischen_frage_zur_selben_aussage(speicher):
    """Review PR #1086: das Ersatz-Haeppchen ist das der Vorwoche; nicht zugleich auffrischen."""
    vorwoche = MONTAG - timedelta(days=7)
    speicher.daten[(vorwoche, "antworten")] = _mit_masche("antworten", "Angst machen")
    speicher.daten[(vorwoche, "nachfragen")] = _mit_masche("nachfragen", "Strohmann")

    dienst = _mit_letztem(speicher)

    assert {h.art for h in dienst.aktuelle()[0]} == {"antworten", "nachfragen"}
    assert dienst.auffrischen() == []
    # Ohne Ersatz (eigenes Haeppchen dieser Woche) fragt es wie bisher
    speicher.daten[(MONTAG, "einladen")] = STARTINHALT["einladen"]
    assert len(_mit_letztem(speicher).auffrischen()) == 2


# Entscheidung 22.12.2026: nachgerueckte Einreichungen verdraengen den Ersatz nicht
def _mit_eingereichten(speicher, *eingereicht):
    dienst = _mit_letztem(speicher)
    dienst._eingereichte_bis = lambda w: set(eingereicht)
    return dienst


def test_nachgerueckte_uebung_fehlende_arten_weiter_mit_ersatz(speicher):
    vorwoche = date(2026, 11, 30)
    for art in ARTEN:
        speicher.daten[(vorwoche, art)] = STARTINHALT[art]
    speicher.daten[(MONTAG, "nachfragen")] = STARTINHALT["nachfragen"]

    liste, _ = _mit_eingereichten(speicher, (MONTAG, "nachfragen")).aktuelle()

    assert [(h.art, h.woche, h.ersatz_aus, h.eingereicht) for h in liste] == [
        ("antworten", MONTAG, vorwoche, False),
        ("nachfragen", MONTAG, None, True),
        ("einladen", MONTAG, vorwoche, False),
    ]


def test_neben_einem_gepflegten_haeppchen_kein_ersatz(speicher):
    speicher.daten[(date(2026, 11, 30), "antworten")] = STARTINHALT["antworten"]
    speicher.daten[(MONTAG, "nachfragen")] = STARTINHALT["nachfragen"]
    speicher.daten[(MONTAG, "einladen")] = STARTINHALT["einladen"]

    liste, _ = _mit_eingereichten(speicher, (MONTAG, "nachfragen")).aktuelle()

    assert [h.art for h in liste] == ["nachfragen", "einladen"]


def test_ersatz_reicht_ueber_eine_nur_nachgerueckte_woche_zurueck(speicher):
    gepflegt, nachgerueckt = date(2026, 11, 23), date(2026, 11, 30)
    speicher.daten[(date(2026, 11, 16), "einladen")] = STARTINHALT["einladen"]
    speicher.daten[(gepflegt, "antworten")] = STARTINHALT["antworten"]
    speicher.daten[(gepflegt, "nachfragen")] = STARTINHALT["nachfragen"]
    speicher.daten[(nachgerueckt, "antworten")] = _mit_masche("antworten", "Neu")

    liste, _ = _mit_eingereichten(speicher, (nachgerueckt, "antworten")).aktuelle()

    # Je Art das neueste, bis zur letzten gepflegten Woche und nicht weiter
    assert [(h.art, h.ersatz_aus, h.eingereicht) for h in liste] == [
        ("antworten", nachgerueckt, True),
        ("nachfragen", gepflegt, False),
    ]


def test_auffrischen_fragt_nicht_nach_dem_aufgefuellten_ersatz(speicher):
    vorwoche = MONTAG - timedelta(days=7)
    speicher.daten[(vorwoche, "antworten")] = _mit_masche("antworten", "Angst machen")
    speicher.daten[(vorwoche, "nachfragen")] = _mit_masche("nachfragen", "Strohmann")
    speicher.daten[(MONTAG, "nachfragen")] = STARTINHALT["nachfragen"]

    dienst = _mit_eingereichten(speicher, (MONTAG, "nachfragen"))

    assert [f.art for f in dienst.auffrischen()] == ["nachfragen"]
