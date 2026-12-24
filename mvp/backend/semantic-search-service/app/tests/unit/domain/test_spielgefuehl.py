"""Spielgefuehl in drei Stufen: Regeln und Wortlaut (domain/spielgefuehl.py)."""

from dataclasses import replace
from datetime import datetime, timezone

import pytest

from domain.spielgefuehl import (
    AKTUELLER_WORTLAUT,
    GELTENDE_WORTLAUTE,
    GLEICHE_ZWECKE,
    NAMENS_VORBELEGUNG,
    QUEST_WORTLAUTE,
    REIHENFOLGE,
    VERANTWORTLICHER,
    STIMMEN_WORTLAUTE,
    THEMEN_WORTLAUTE,
    UEBUNGEN_WORTLAUTE,
    WORTLAUTE,
    Stufe,
    in_rangliste,
    neu_fragen,
    punkte_wirksam,
    quest_einwilligung_seit,
    uebungen_eingewilligt,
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
    assert "Kennung beider Konten" in wortlaut.absprachen
    # Ausdrueckliche Einwilligung nach Art. 9 einmal im Fuss, bezogen auf die gewaehlte
    # Stufe und den Absatz zu Absprachen (Jura 17.12., J1)
    assert "ausdrücklich" in wortlaut.fuss
    assert "Art. 9 Abs. 2 lit. a DSGVO" in wortlaut.fuss
    # Satz ueber "Speichern" und Warnung an der Namenswahl gehoeren zum Wortlaut (J2, J10)
    assert wortlaut.speichern_satz
    assert wortlaut.namenswahl_warnung


# --- Wortlaut spielgefuehl-2026-11-28 (juristische Vorgabe vom 27.11.) -------------

VORIGER = "spielgefuehl-2026-11-27"
QUEST_28 = "spielgefuehl-2026-11-28"


ORT_09 = "spielgefuehl-2026-12-09"
KURZ = "spielgefuehl-2026-12-18"
UEBUNGEN = "spielgefuehl-2026-12-23"


def test_jede_kennung_hat_ihren_eigenen_text():
    # Eine Kennung nie fuer einen anderen Text: -12-09 bleibt neben -12-18 stehen.
    assert WORTLAUTE[ORT_09] != WORTLAUTE[KURZ]
    assert (
        "Ich willige ausdrücklich ein" in WORTLAUTE[ORT_09].stufen[Stufe.FUER_MICH].text
    )


def test_kennungen_und_mengen():
    # Jura 17.12. (b3) und 23.12.: Quest und Stimmen eigens aufgezaehlt, nur
    # GLEICHE_ZWECKE neu
    assert AKTUELLER_WORTLAUT == UEBUNGEN
    assert QUEST_WORTLAUTE == {QUEST_28, ORT_09, KURZ, UEBUNGEN}
    assert STIMMEN_WORTLAUTE == {VORIGER, QUEST_28, ORT_09, KURZ, UEBUNGEN}
    assert GLEICHE_ZWECKE == {UEBUNGEN}
    assert THEMEN_WORTLAUTE == {UEBUNGEN}
    assert GELTENDE_WORTLAUTE == {
        "spielgefuehl-2026-11-26",
        "spielgefuehl-2026-11-27",
        "spielgefuehl-2026-11-28",
        "spielgefuehl-2026-12-09",
        "spielgefuehl-2026-12-18",
        "spielgefuehl-2026-12-23",
    }


@pytest.mark.parametrize("stufe", list(Stufe))
@pytest.mark.parametrize("wortlaut", sorted(WORTLAUTE))
def test_eingereichte_uebungen_nur_mit_fassung_die_sie_nennt(wortlaut, stufe):
    """Jura 23.12.: Jede Fassung mit Uebungen in der Einleitung zaehlt sie, keine andere."""
    nennt = "Übungen" in WORTLAUTE[wortlaut].einleitung
    assert (wortlaut in UEBUNGEN_WORTLAUTE) is nennt
    assert uebungen_eingewilligt(wortlaut, stufe) is (nennt and stufe is not Stufe.AUS)


def test_einleitung_mit_dem_satz_zu_quest_punkten():
    assert WORTLAUTE[ORT_09].einleitung == (
        "Aus deiner Mitwirkung, also deinen Beiträgen, Einwürfen und Bewertungen und wie "
        "andere deine Beiträge nutzen, können wir Punkte und Meilensteine berechnen. "
        "Bist du in einem Team und speicherst in einer Woche selbst einen Beitrag, "
        "bekommst du dafür auch Quest-Punkte, wenn dein Team sein Wochenziel erreicht. "
        "Dafür zählt nur die Wochensumme des Teams, nicht, wer wie viel beigetragen hat. "
        "Daraus lässt sich schließen, dass und wie stark du dich bei Gut gesagt "
        "engagierst."
    )


def test_stufen_nennen_quest_punkte():
    neu, alt = WORTLAUTE[ORT_09], WORTLAUTE[VORIGER]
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
    assert WORTLAUTE[ORT_09].absprachen == (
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
    neu = WORTLAUTE[ORT_09]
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
    neu, alt = WORTLAUTE[ORT_09], WORTLAUTE[QUEST_28]
    assert replace(neu, namenswahl_tipp=alt.namenswahl_tipp, fuss=alt.fuss) == alt


def test_minus_11_28_bleibt_wortgleich():
    # Der gespeicherte Nachweis muss zum gezeigten Text passen (Art. 7 Abs. 1 DSGVO).
    alt = WORTLAUTE[QUEST_28]
    assert "unter „Meine Beiträge“ umstellen" in alt.namenswahl_tipp
    assert "unter „Meine Beiträge“ ändern oder ausschalten" in alt.fuss


def test_kein_aktueller_wortlaut_nennt_meine_beitraege_als_ort():
    neu = WORTLAUTE[AKTUELLER_WORTLAUT]
    for feld in (neu.namenswahl_tipp, neu.fuss, neu.einleitung, neu.absprachen):
        assert "Meine Beiträge" not in feld


@pytest.mark.parametrize("wortlaut", [QUEST_28, ORT_09, KURZ, UEBUNGEN])
@pytest.mark.parametrize("stufe", [Stufe.FUER_MICH, Stufe.RANGLISTE])
def test_quest_und_stimmen_bleiben_bis_zur_neuen_antwort(wortlaut, stufe):
    # Jura 17.12. (b3) und 23.12.: -11-28 bis -12-18 werden weich neu gefragt, behalten
    # aber bis dahin Quest-Punkte und Zustimmungen.
    assert neu_fragen(wortlaut, stufe) is (wortlaut != UEBUNGEN)
    assert wortlaut in GELTENDE_WORTLAUTE
    assert wortlaut in STIMMEN_WORTLAUTE
    assert stimmen_eingewilligt(wortlaut, stufe) is True
    assert quest_einwilligung_seit([(wortlaut, stufe, _t(30))]) == _t(30)


@pytest.mark.parametrize("wortlaut", ["spielgefuehl-2026-11-26", VORIGER])
def test_fruehere_fassungen_ohne_quests_werden_weiter_neu_gefragt(wortlaut):
    assert neu_fragen(wortlaut, Stufe.FUER_MICH) is True
    assert neu_fragen(wortlaut, Stufe.AUS) is False


@pytest.mark.parametrize("wortlaut", [QUEST_28, ORT_09, KURZ, UEBUNGEN])
def test_aus_wird_nie_neu_gefragt(wortlaut):
    assert neu_fragen(wortlaut, Stufe.AUS) is False


def test_wechsel_innerhalb_der_quest_wortlaute_unterbricht_nicht():
    antworten = [
        (UEBUNGEN, Stufe.FUER_MICH, _t(30, 13)),
        (KURZ, Stufe.FUER_MICH, _t(30)),
        (ORT_09, Stufe.RANGLISTE, _t(29)),
        (QUEST_28, Stufe.FUER_MICH, _t(28)),
    ]
    assert quest_einwilligung_seit(antworten) == _t(28)


# --- Wortlaut spielgefuehl-2026-12-18 (Jura 17.12., kurze Fassung) ---------------


def test_minus_12_18_wortlaut_von_jura():
    w = WORTLAUTE[KURZ]
    assert w.ueberschrift == "Spielgefühl: Wie möchtest du mitspielen?"
    # Einleitung: J3 (Zustimmen und Ablehnen statt Bewertungen), J4 (Quest-Bedingung),
    # MUSS "dass und wie stark du dich bei Gut gesagt engagierst"
    assert w.einleitung == (
        "Aus deinen Antworten und Fundstücken, deinem Zustimmen und Ablehnen und wie "
        "andere deine Antworten nutzen und ihnen zustimmen, berechnen wir Punkte und "
        "Meilensteine, im Team auch Quest-Punkte, wenn das Team sein Wochenziel schafft "
        "und du in der Woche selbst eine Antwort gespeichert hast; dafür zählt nur die "
        "Summe des Teams. Daran lässt sich ablesen, dass und wie stark du dich bei Gut "
        "gesagt engagierst."
    )
    assert w.stufen[Stufe.RANGLISTE].text == (
        "Dazu stehst du in der Rangliste der laufenden Saison, mit dem Namen, den du "
        "unten wählst, Platz, Punkten und Abzeichen. Sie sehen nur Angemeldete, die "
        "selbst mitspielen, erst ab zehn. Angemeldet sind nicht nur Mitglieder, "
        "Screenshots sind möglich. Mit deinem Anzeigenamen sehen die anderen, dass und "
        "wie stark gerade du dich engagierst; ein Zufallsname schützt nicht sicher "
        "davor, erkannt zu werden."
    )
    assert (
        w.stufen[Stufe.FUER_MICH].text == "Punkte und Meilensteine, die nur du siehst."
    )
    assert w.stufen[Stufe.AUS].text == "Wir berechnen nichts und zeigen nichts."
    assert w.absprachen == (
        "Für „Nur für mich“ und die Rangliste willige ich außerdem ein, dass wir gegen "
        "Absprachen prüfen, ob sich zwei Konten auffällig oft gegenseitig nutzen oder "
        "einander zustimmen. Dann sehen Admins einen Hinweis mit Anzeigename und Kennung "
        "beider Konten; Punkte und Rangliste bleiben, wie sie sind."
    )
    assert w.namenswahl_tipp == (
        "Tipp: Mit dem Zufallsnamen bleibst du unerkannter. Umstellen und neu würfeln "
        "jederzeit in den Datenschutz-Einstellungen."
    )
    assert w.namenswahl_warnung == (
        "Ein Zufallsname schützt nicht sicher davor, erkannt zu werden."
    )
    assert w.fuss == (
        "Mit „Speichern“ willige ich ausdrücklich in das ein, was bei der gewählten "
        "Stufe und im Absatz zu Absprachen steht (Art. 9 Abs. 2 lit. a DSGVO). "
        "Verantwortlich: NETZBEGRÜNUNG — Verein für grüne Netzkultur e. V. Ändern oder "
        f"ausschalten jederzeit {ORT}; das wirkt sofort, Früheres bleibt rechtmäßig."
    )
    assert w.speichern_satz == (
        "Mit „Speichern“ willige ich in die gewählte Stufe ein (Art. 9 DSGVO). "
        "Jederzeit änderbar."
    )
    # J7: die sichtbaren Kurzzeilen je Stufe, Text und Reihenfolge im Wortlaut
    assert w.kurzzeilen == {
        Stufe.RANGLISTE: (
            "Punkte und Meilensteine",
            "Mitspielende sehen Name, Platz, Punkte und Abzeichen (ab zehn)",
            "Anzeige- oder Zufallsname",
        ),
        Stufe.FUER_MICH: ("Punkte und Meilensteine", "Nur du siehst sie"),
        Stufe.AUS: ("Nichts wird berechnet",),
    }


def test_minus_12_18_titel_und_namenswahl_wie_vorher():
    # DSE und Absprachen-Satz zitieren die Stufentitel
    neu, alt = WORTLAUTE[KURZ], WORTLAUTE[ORT_09]
    for stufe in Stufe:
        assert neu.stufen[stufe].titel == alt.stufen[stufe].titel
    assert neu.namenswahl_frage == alt.namenswahl_frage
    assert neu.namenswahl_anzeigename == alt.namenswahl_anzeigename
    assert neu.namenswahl_zufallsname == alt.namenswahl_zufallsname


def test_fruehere_fassungen_ohne_speichern_satz_und_warnung():
    # Gespeicherte Nachweise bleiben wortgleich: die neuen Felder sind dort leer.
    for kennung, wortlaut in WORTLAUTE.items():
        if kennung not in (KURZ, UEBUNGEN):
            assert wortlaut.speichern_satz == ""
            assert wortlaut.namenswahl_warnung == ""
            assert wortlaut.kurzzeilen == {}


# --- Wortlaut spielgefuehl-2026-12-23 (Jura 23.12.: Uebungen in der Einleitung) ---


def test_minus_12_23_nennt_uebungen_und_themen_sonst_wortgleich():
    neu, alt = WORTLAUTE[UEBUNGEN], WORTLAUTE[KURZ]
    assert neu.einleitung == (
        "Aus deinen Antworten, Fundstücken und Übungen, deinem Zustimmen und Ablehnen "
        "und wie andere deine Antworten nutzen und ihnen zustimmen, berechnen wir Punkte "
        "und Meilensteine, im Team auch Quest-Punkte, wenn das Team sein Wochenziel "
        "schafft und du in der Woche selbst eine Antwort gespeichert hast; dafür zählt "
        "nur die Summe des Teams. Gibst du Aussagen Themen, vergleichen wir deine Wahl "
        "mit der anderer und geben dir Punkte, wenn ihr dasselbe wählt. Daran lässt sich "
        "ablesen, dass und wie stark du dich bei Gut gesagt engagierst."
    )
    assert replace(neu, einleitung=alt.einleitung) == alt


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


def test_themen_punkte_nur_mit_fassung_die_sie_nennt():
    """Jura 23.12.: Der Zweck steht in der Einleitung genau der THEMEN_WORTLAUTE."""
    satz = "geben dir Punkte, wenn ihr dasselbe wählt"
    assert {k for k, w in WORTLAUTE.items() if satz in w.einleitung} == set(
        THEMEN_WORTLAUTE
    )
