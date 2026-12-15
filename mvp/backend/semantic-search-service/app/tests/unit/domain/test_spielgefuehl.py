"""Spielgefuehl in drei Stufen: Regeln und Wortlaut (domain/spielgefuehl.py)."""

from dataclasses import replace
from datetime import datetime, timezone

import pytest

from domain.spielgefuehl import (
    AKTUELLER_WORTLAUT,
    GELTENDE_WORTLAUTE,
    NAMENS_VORBELEGUNG,
    QUEST_WORTLAUTE,
    REIHENFOLGE,
    VERANTWORTLICHER,
    STIMMEN_WORTLAUTE,
    WORTLAUTE,
    Stufe,
    in_rangliste,
    neu_fragen,
    punkte_wirksam,
    quest_einwilligung_seit,
    stimmen_eingewilligt,
)

pytestmark = pytest.mark.unit


@pytest.mark.parametrize(
    "stufe, punkte, rangliste",
    [
        (None, False, False),
        (Stufe.AUS, False, False),
        (Stufe.FUER_MICH, True, False),
        (Stufe.RANGLISTE, True, True),
    ],
)
def test_ableitung_je_stufe(stufe, punkte, rangliste):
    assert punkte_wirksam(stufe) is punkte
    assert in_rangliste(stufe) is rangliste


def test_gemeinschaft_zuerst_alle_stufen_genau_einmal():
    assert REIHENFOLGE[0] is Stufe.RANGLISTE
    assert REIHENFOLGE[-1] is Stufe.AUS
    assert sorted(REIHENFOLGE) == sorted(Stufe)


def test_keine_vorbelegung_des_namens():
    # Jura 26.11.: Vorbelegung "Anzeigename" unzulaessig.
    assert NAMENS_VORBELEGUNG is None


def test_aktueller_wortlaut_gilt_und_ist_vollstaendig():
    assert AKTUELLER_WORTLAUT in GELTENDE_WORTLAUTE
    wortlaut = WORTLAUTE[AKTUELLER_WORTLAUT]
    assert set(wortlaut.stufen) == set(Stufe)
    assert all(t.titel and t.text for t in wortlaut.stufen.values())
    # Name des Verantwortlichen genau wie in der Datenschutzerklaerung
    assert VERANTWORTLICHER in wortlaut.fuss
    # Schutz gegen Absprachen fuer beide Stufen ueber "aus" (Jura zu PR #849)
    assert "Absprachen" in wortlaut.absprachen
    assert "Kennungen beider Konten" in wortlaut.absprachen
    # Ausdrueckliche Einwilligung nach Art. 9 in beiden Stufen ueber "aus"
    for stufe in (Stufe.FUER_MICH, Stufe.RANGLISTE):
        assert "Art. 9 Abs. 2 lit. a DSGVO" in wortlaut.stufen[stufe].text


# --- Wortlaut spielgefuehl-2026-11-28 (juristische Vorgabe vom 27.11.) -------------

VORIGER = "spielgefuehl-2026-11-27"
QUEST_28 = "spielgefuehl-2026-11-28"


def test_eine_fassung_mit_quests_und_zustimmungen():
    assert AKTUELLER_WORTLAUT == "spielgefuehl-2026-12-09"
    assert QUEST_WORTLAUTE == {QUEST_28, AKTUELLER_WORTLAUT}
    assert GELTENDE_WORTLAUTE == {
        "spielgefuehl-2026-11-26",
        "spielgefuehl-2026-11-27",
        "spielgefuehl-2026-11-28",
        "spielgefuehl-2026-12-09",
    }


def test_einleitung_mit_dem_satz_zu_quest_punkten():
    assert WORTLAUTE[AKTUELLER_WORTLAUT].einleitung == (
        "Aus deiner Mitwirkung, also deinen Beiträgen, Einwürfen und Bewertungen und wie "
        "andere deine Beiträge nutzen, können wir Punkte und Meilensteine berechnen. "
        "Bist du in einem Team und speicherst in einer Woche selbst einen Beitrag, "
        "bekommst du dafür auch Quest-Punkte, wenn dein Team sein Wochenziel erreicht. "
        "Dafür zählt nur die Wochensumme des Teams, nicht, wer wie viel beigetragen hat. "
        "Daraus lässt sich schließen, dass und wie stark du dich bei Gut gesagt "
        "engagierst."
    )


def test_stufen_nennen_quest_punkte():
    neu, alt = WORTLAUTE[AKTUELLER_WORTLAUT], WORTLAUTE[VORIGER]
    assert neu.stufen[Stufe.FUER_MICH].text == (
        "Ich willige ausdrücklich ein, dass aus meiner Mitwirkung, einschließlich "
        "Quest-Punkten, Punkte und Meilensteine berechnet werden, die nur ich sehe "
        "(Art. 9 Abs. 2 lit. a DSGVO)."
    )
    assert neu.stufen[Stufe.RANGLISTE].text.startswith(
        "Ich willige ausdrücklich ein, dass aus meiner Mitwirkung, einschließlich "
        "Quest-Punkten, Punkte und Meilensteine berechnet werden und dass ich in der "
        "Rangliste der laufenden Saison erscheine,"
    )
    # Sonst wortgleich
    assert (
        neu.stufen[Stufe.RANGLISTE].text.replace(", einschließlich Quest-Punkten,", "")
        == alt.stufen[Stufe.RANGLISTE].text
    )
    assert neu.stufen[Stufe.AUS] == alt.stufen[Stufe.AUS]
    for stufe in Stufe:
        assert neu.stufen[stufe].titel == alt.stufen[stufe].titel


def test_absatz_absprachen():
    assert WORTLAUTE[AKTUELLER_WORTLAUT].absprachen == (
        "Für ‚Nur für mich‘ und ‚In der Saison-Rangliste mitspielen‘ willige ich außerdem "
        "ein: Damit Punkte nicht durch Absprachen entstehen, prüft Gut gesagt, ob sich "
        "zwei Konten auffällig oft gegenseitig nutzen und, sobald diese Prüfung "
        "eingeschaltet ist, auch ob sie einander zustimmen. Fällt das auf, sehen die "
        "Administratorinnen und Administratoren einen Hinweis mit den Anzeigenamen und "
        "Kennungen beider Konten; an Punkten und Rangliste ändert das nichts."
    )


def test_rest_wortgleich():
    neu, alt = WORTLAUTE[QUEST_28], WORTLAUTE[VORIGER]
    assert neu.ueberschrift == alt.ueberschrift
    assert neu.fuss == alt.fuss
    assert neu.namenswahl_frage == alt.namenswahl_frage
    assert neu.namenswahl_anzeigename == alt.namenswahl_anzeigename
    assert neu.namenswahl_zufallsname == alt.namenswahl_zufallsname
    assert neu.namenswahl_tipp == alt.namenswahl_tipp


# --- Wortlaut spielgefuehl-2026-12-09 (Jura 09.12.: der richtige Ort) -------------
# Umgestellt wird in den Datenschutz-Einstellungen im Profilmenue, nicht in "Meine
# Beitraege". Nur Tipp und Fuss aendern sich; die Zwecke bleiben, -11-28 gilt
# gleichwertig weiter und wird nicht neu gefragt.

ORT = "im Profilmenü unter „Datenschutz-Einstellungen“"


def test_minus_12_09_nennt_den_richtigen_ort():
    neu = WORTLAUTE[AKTUELLER_WORTLAUT]
    assert neu.namenswahl_tipp == (
        "Datenschutz-Tipp: Mit dem Zufallsnamen bleibst du in der Rangliste "
        f"unerkannter. Beides kannst du jederzeit {ORT} umstellen, den "
        "Zufallsnamen dort auch neu würfeln."
    )
    assert neu.fuss == (
        f"Verantwortlich ist {VERANTWORTLICHER}. Du kannst deine Wahl jederzeit "
        f"{ORT} ändern oder ausschalten. Das wirkt sofort; was bis dahin geschah, "
        "bleibt rechtmäßig. Mehr dazu in der Datenschutzerklärung."
    )


def test_minus_12_09_aendert_nur_tipp_und_fuss():
    neu, alt = WORTLAUTE[AKTUELLER_WORTLAUT], WORTLAUTE[QUEST_28]
    assert replace(neu, namenswahl_tipp=alt.namenswahl_tipp, fuss=alt.fuss) == alt


def test_minus_11_28_bleibt_wortgleich():
    # Der gespeicherte Nachweis muss zum gezeigten Text passen (Art. 7 Abs. 1 DSGVO).
    alt = WORTLAUTE[QUEST_28]
    assert "unter „Meine Beiträge“ umstellen" in alt.namenswahl_tipp
    assert "unter „Meine Beiträge“ ändern oder ausschalten" in alt.fuss


def test_kein_aktueller_wortlaut_nennt_meine_beitraege_als_ort():
    neu = WORTLAUTE[AKTUELLER_WORTLAUT]
    assert "Meine Beiträge" not in neu.namenswahl_tipp
    assert "Meine Beiträge" not in neu.fuss


@pytest.mark.parametrize("wortlaut", [QUEST_28, "spielgefuehl-2026-12-09"])
@pytest.mark.parametrize("stufe", [Stufe.FUER_MICH, Stufe.RANGLISTE])
def test_minus_11_28_und_12_09_gleichwertig(wortlaut, stufe):
    # Gleiche Zwecke: eine Antwort zu -11-28 wird nicht neu gefragt.
    assert neu_fragen(wortlaut, stufe) is False
    assert wortlaut in GELTENDE_WORTLAUTE
    assert wortlaut in STIMMEN_WORTLAUTE
    assert stimmen_eingewilligt(wortlaut, stufe) is True
    assert quest_einwilligung_seit([(wortlaut, stufe, _t(30))]) == _t(30)


@pytest.mark.parametrize("wortlaut", ["spielgefuehl-2026-11-26", VORIGER])
def test_fruehere_fassungen_ohne_quests_werden_weiter_neu_gefragt(wortlaut):
    assert neu_fragen(wortlaut, Stufe.FUER_MICH) is True
    assert neu_fragen(wortlaut, Stufe.AUS) is False


def test_wechsel_von_11_28_auf_12_09_unterbricht_quest_einwilligung_nicht():
    antworten = [
        (AKTUELLER_WORTLAUT, Stufe.RANGLISTE, _t(30)),
        (QUEST_28, Stufe.FUER_MICH, _t(28)),
    ]
    assert quest_einwilligung_seit(antworten) == _t(28)


def _t(tag: int, stunde: int = 12) -> datetime:
    return datetime(2026, 11, tag, stunde, tzinfo=timezone.utc)


AKTUELL = AKTUELLER_WORTLAUT


@pytest.mark.parametrize(
    "antworten, erwartet",
    [
        ([], None),
        ([(AKTUELL, Stufe.FUER_MICH, _t(28))], _t(28)),
        ([(AKTUELL, Stufe.AUS, _t(28))], None),
        # -27 traegt keine Quest-Punkte
        ([(VORIGER, Stufe.RANGLISTE, _t(28))], None),
        # Wechsel der Stufe oder neuer Zufallsname unterbrechen nicht
        (
            [
                (AKTUELL, Stufe.FUER_MICH, _t(30)),
                (AKTUELL, Stufe.RANGLISTE, _t(29)),
                (AKTUELL, Stufe.FUER_MICH, _t(28)),
                (VORIGER, Stufe.FUER_MICH, _t(27)),
            ],
            _t(28),
        ),
        # Nach "aus" zaehlt erst die neue Einwilligung
        (
            [
                (AKTUELL, Stufe.FUER_MICH, _t(30)),
                (AKTUELL, Stufe.AUS, _t(29)),
                (AKTUELL, Stufe.FUER_MICH, _t(28)),
            ],
            _t(30),
        ),
        # Juengste Antwort ohne Einwilligung: keine
        (
            [
                (AKTUELL, Stufe.AUS, _t(29)),
                (AKTUELL, Stufe.FUER_MICH, _t(28)),
            ],
            None,
        ),
    ],
)
def test_quest_einwilligung_seit(antworten, erwartet):
    assert quest_einwilligung_seit(antworten) == erwartet
