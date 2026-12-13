"""
Schalter mit Obergrenze und Admin-Wert (#708): wirksam nur, wenn beide an sind; ohne
Admin-Wert aus; Einschalten ueber die Obergrenze hinaus abgelehnt; kurzer Cache.

Seit dem Schalter-Umbau (27.11.2026): vier Pakete, acht Einzelschalter (seit 28.11. mit
team_live), vier
Basisfunktionen mit Not-Aus; die uebrigen Basisfunktionen haben keinen Schalter mehr.
"""

import re
from datetime import date
from pathlib import Path

import pytest

from core.config import Settings
from services.schalter_service import (
    BEITRAEGE,
    GRUPPEN,
    NOTAUS,
    SCHALTER,
    SPIELEN,
    TEAMS,
    VERANSTALTUNG,
    ZAEHLEN,
    BereichTeilweiseGesetzt,
    UnbekannterBereich,
    VORAUSSETZUNG,
    ObergrenzeAus,
    SchalterService,
    UnbekannterSchalter,
    notaus_wirksam,
    oeffentliche_schalter,
    schalter_service_setzen,
    schalter_wirksam,
)

PAKET_NAMEN = {"teams", "spielgefuehl_buehne", "wirkungs_echo", "k_begruessung"}
EINZEL_NAMEN = {
    "team_quests",
    "team_live",
    "muster_stimmen",
    "teams_oeffentlich",
    "merkliste",
    "aufrufe_zaehlen",
    "danke_ohne_konto",
    "k_ankuenfte",
    "k_gruss",
    "sortierrunde",
    "gegenlesen_ton",
    "team_stand",
    "satz_feed",
    "haeppchen",
    "detail_netz",
    "detail_netz_gesucht",
    "haeppchen_punkte",
    "rangliste_fortschritt",
    "anregungen",
    "update_mail",
    "probiermodus",
    "wochen_serie",
    "punkteflug",
    "rangliste_einladung_karte",
    "team_duelle",
    "spickzettel_konto",
    "blockieren",
    "fangkorb_stapel",
    "start_einfach",
}
HEIKEL = {
    "update_mail",
    # Jura-Texte da (10.12.2026), rechtliche Freigabe durch den Maintainer steht aus
    "team_duelle",
    # Jura 10.12.2026 frei unter Auflagen: erst nach DSE, VVT, LK und DSFA-Satz
    "spickzettel_konto",
    # Blockieren: neue Liste je Konto, Jura-Fragen 10.12.2026
    "blockieren",
}
# Jura 10.12.2026 frei, Texte mit #1006 auf main
JURA_10_12 = {"punkteflug", "rangliste_einladung_karte"}
# Jura 09.12.2026: haeppchen, team_stand und satz_feed rechtlich frei; ihr Hinweis sagt,
# was beim Einschalten weiter gilt
JURA_09_12 = {"haeppchen", "team_stand", "satz_feed", "wochen_serie"}
# Die 21 Basisfunktionen (Liste Sebastian/Jura 27.11.) und abzeichen_sichtbar sowie
# die frueheren Teile der Pakete: kein Schalter mehr.
BASISFUNKTIONEN = {
    "saison_ziel",
    "gartenansicht",
    "kopiert_erfolg",
    "konter_probe",
    "luecke_zu_gross",
    "einwilligung_im_gewinn",
    "naechster_schritt",
    "null_treffer_anzahl",
    "gepostet",
    "gepostet_ohne_konto",
    "herkunft_pruefen",
    "abkuerzungen",
    "antworten_hinweis",
    "sharepic",
    "meldeweg_sichtbar",
    "bestandszahl_zuwachs",
    "feedback_gestoert",
    "dse_kurzfassung",
    "stimmen_text_verfall",
    "vertrauenszeile",
    "hinweiszeile_kurz",
}
ENTFALLEN = BASISFUNKTIONEN | {
    "abzeichen_sichtbar",
    "punkte",
    "rangliste",
    "team_fortschritt",
    "teamlink_vertrauenssatz",
    "danke_knopf",
    "saal_spruch",
}


class Uhr:
    def __init__(self):
        self.jetzt = 0.0

    def __call__(self):
        return self.jetzt


def _dienst(werte=None, uhr=None, lesen=None):
    werte = {} if werte is None else werte
    gesetzt = []

    def setzen(name, an, admin):
        werte[name] = an
        gesetzt.append((name, an, admin))

    dienst = SchalterService(
        admin_werte_lesen=lesen or (lambda: dict(werte)),
        admin_wert_setzen=setzen,
        uhr=uhr or Uhr(),
    )
    return dienst, werte, gesetzt


ALLE_OBERGRENZEN = Settings(**{art.feld: True for art in SCHALTER.values()})


# --- Bestand nach dem Umbau ----------------------------------------------------


def test_genau_vier_pakete_und_die_einzelschalter():
    assert len(BASISFUNKTIONEN) == 21
    assert {n for n, a in SCHALTER.items() if a.teile} == PAKET_NAMEN
    assert set(SCHALTER) == PAKET_NAMEN | EINZEL_NAMEN
    assert GRUPPEN == (TEAMS, SPIELEN, BEITRAEGE, ZAEHLEN, VERANSTALTUNG)


@pytest.mark.parametrize("name", sorted(ENTFALLEN))
def test_entfallene_schalter_gibt_es_nicht_mehr(name):
    """Kein Eintrag, kein Feld in Settings, Setzen und Fragen wie unbekannt."""
    dienst, _, _ = _dienst()

    assert name not in SCHALTER
    with pytest.raises(UnbekannterSchalter):
        dienst.wirksam(name, Settings())
    with pytest.raises(UnbekannterSchalter):
        dienst.setzen(name, True, "admin-1", Settings())
    if name not in NOTAUS:
        assert f"{name}_aktiv" not in Settings.model_fields


def test_pakete_behalten_name_feld_und_umgebungsvariable_des_hauptschalters():
    teile = {n: SCHALTER[n].teile for n in PAKET_NAMEN}
    assert teile == {
        "teams": ("teams", "team_fortschritt", "teamlink_vertrauenssatz"),
        "spielgefuehl_buehne": ("punkte", "spielgefuehl_buehne", "rangliste"),
        "wirkungs_echo": ("wirkungs_echo", "danke_knopf"),
        "k_begruessung": ("k_begruessung", "saal_spruch"),
    }
    for name in PAKET_NAMEN:
        art = SCHALTER[name]
        assert art.feld == f"{name}_aktiv"
        assert art.umgebungsvariable == f"SEMANTIC_SEARCH_{name.upper()}_AKTIV"
        assert name in art.teile


@pytest.mark.parametrize("name", sorted(PAKET_NAMEN | EINZEL_NAMEN))
def test_obergrenze_von_haus_aus_aus(name):
    assert Settings.model_fields[SCHALTER[name].feld].default is False


def test_rechtlich_freigegeben_und_wartet_auf_recht():
    """Go 27.11.: freigegeben sind Pakete, team_quests und muster_stimmen, seit der
    Jura-Akte 28.11. auch team_live, seit der Jura-Kurzpruefung 01.12. sortierrunde,
    dazu gegenlesen_ton ohne Rechtsfrage (#897), seit der Jura-Akte 08.12. k_ankuenfte
    und k_gruss, seit Jura 09.12. haeppchen, team_stand, satz_feed und
    danke_ohne_konto, seit Jura 10.12. punkteflug und rangliste_einladung_karte, seit
    Jura 13.12. start_einfach; die
    uebrigen heiklen warten auf Recht.
    """
    dienst, _, _ = _dienst()
    stand = {s.name: s for s in dienst.stand(Settings())}

    freigegeben = {n for n, a in SCHALTER.items() if a.rechtlich_freigegeben}
    assert freigegeben == PAKET_NAMEN | {
        "team_quests",
        "muster_stimmen",
        "team_live",
        "sortierrunde",
        "gegenlesen_ton",
        "k_ankuenfte",
        "k_gruss",
        "detail_netz",
        "detail_netz_gesucht",
        # Kein Gate durch Jura, Einschalten entscheidet der Maintainer (08.12.2026)
        "haeppchen_punkte",
        # Jura 08.12.2026: Zahl unter zehn fuer alle Angemeldeten, ab sechs, ohne Namen
        "rangliste_fortschritt",
        # Jura 09.12.2026
        *JURA_09_12,
        # Jura 09.12.2026: Stufe 1 mit den sieben Bedingungen der Akte
        "anregungen",
        # Jura 09.12.2026: gedeckt von der Art.-9-Einwilligung, DSE-Satz
        "merkliste",
        # Jura 09.12.2026: neue Kennung mit dem Widerrufsort im Profilmenue
        "teams_oeffentlich",
        # Jura 09.12.2026, geprueft mit #966 (b07aff8b)
        "probiermodus",
        # Jura 09.12.2026: nur Aufrufe je Seite und Tag, ohne Besucher-Hash
        "aufrufe_zaehlen",
        # Jura 09.12.2026: Variante B (+1 ohne Pruefwert, Beitrag nur im Body)
        "danke_ohne_konto",
        # Jura 10.12.2026, Texte mit #1006 auf main
        *JURA_10_12,
        # Jura 13.12.2026: Formular-Wortlaut direkt ueber „Satz speichern“ traegt
        "fangkorb_stapel",
        # Jura 13.12.2026: frei mit dem Ausblende-Vermerk auf Klick (#1027, 9081c1a)
        "start_einfach",
    }
    assert {n for n, s in stand.items() if s.wartet_auf_recht} == HEIKEL
    for name in HEIKEL:
        assert stand[name].dsfa_hinweis


@pytest.mark.parametrize("name", sorted(JURA_10_12))
def test_jura_10_12_hinweis_nennt_freigabe_und_texte(name):
    """Der Hinweis nennt die Freigabe vom 10.12. und die Texte von #1006, nichts wartet mehr."""
    hinweis = SCHALTER[name].einschalt_hinweis
    assert hinweis.startswith(
        "Jura 10.12.2026: frei, Texte mit #1006 (b2829b34) auf main"
    )
    assert "Wartet auf Jura" not in hinweis


@pytest.mark.parametrize("name", sorted(JURA_09_12))
def test_jura_09_12_hinweis_sagt_was_weiter_gilt(name):
    """Der Hinweis nennt die Freigabe und die Bedingung, die beim Einschalten weiter gilt."""
    hinweis = SCHALTER[name].einschalt_hinweis
    assert "Jura 09.12.2026" in hinweis
    assert "Vor dem Einschalten" not in hinweis and "Aus lassen" not in hinweis


def test_jura_09_12_bedingungen_im_hinweis():
    assert "haeppchen_punkte" in SCHALTER["haeppchen"].einschalt_hinweis
    assert "#678" in SCHALTER["haeppchen"].einschalt_hinweis
    assert "#678" in SCHALTER["haeppchen_punkte"].einschalt_hinweis
    team_stand = SCHALTER["team_stand"].einschalt_hinweis
    assert "#946" in team_stand and "882abfac" in team_stand
    hinweis = SCHALTER["satz_feed"].einschalt_hinweis
    assert "#940" in hinweis and "abb3ca2b" in hinweis
    assert hinweis == (
        "Jura 09.12.2026: frei, geprüft mit Diff #940 (abb3ca2b). Die Wartezeit vor dem "
        "Erscheinen bleibt; Melden ist bedient, auf Meldungen reagiert jemand binnen "
        "weniger Tage. Eine tägliche Durchsicht der Warteschlange wird empfohlen, ist aber "
        "keine Pflicht (Sebastian 09.12.: ohne Vorabmoderation)."
    )
    # Den Kastentitel gibt es seit #962 nicht mehr
    assert "Im Fangkorb diese Woche" not in SCHALTER["satz_feed"].erklaerung


@pytest.mark.parametrize("name", [])
def test_aus_lassen_laut_jura_26_11(name):
    hinweis = SCHALTER[name].einschalt_hinweis
    assert hinweis.startswith("Aus lassen (Jura 26.11.): ")
    assert len(hinweis) > len("Aus lassen (Jura 26.11.): ") + 10


def test_anregungen_stufe_1_frei_hinweis_nennt_bedingungen():
    art = SCHALTER["anregungen"]
    assert art.rechtlich_freigegeben
    hinweis = art.einschalt_hinweis
    assert hinweis.startswith("Jura 09.12.2026: Stufe 1 frei")
    for teil in (
        "Gepostet von",
        "Melden",
        "Kopierweg",
        "Targeting",
        "Entgelt",
        "Parteiorgan",
    ):
        assert teil in hinweis
    assert "Stufe 2/3" in hinweis


def test_merkliste_frei_hinweis_nennt_bedingungen():
    art = SCHALTER["merkliste"]
    assert art.rechtlich_freigegeben
    hinweis = art.einschalt_hinweis
    assert hinweis.startswith("Jura 09.12.2026: frei")
    assert "Art.-9-Einwilligung" in hinweis and "Widerruf" in hinweis


def test_teams_oeffentlich_frei_mit_neuer_kennung():
    """Jura 09.12.2026: frei mit der Kennung, die den Widerruf im Profilmenue nennt."""
    from domain.teams import OEFFENTLICH_KENNUNG, OEFFENTLICH_WORTLAUTE

    art = SCHALTER["teams_oeffentlich"]
    assert art.rechtlich_freigegeben
    assert art.einschalt_hinweis.startswith("Jura 09.12.2026: frei")
    assert OEFFENTLICH_KENNUNG in art.einschalt_hinweis
    assert "Datenschutz-Einstellungen" in OEFFENTLICH_WORTLAUTE[OEFFENTLICH_KENNUNG]
    # Die alte Fassung bleibt fuer gespeicherte Antworten gueltig
    assert "team-oeffentlich-2026-11-25" in OEFFENTLICH_WORTLAUTE


def test_danke_ohne_konto_frei_als_variante_b():
    """Jura 09.12.2026: Variante B, rechtlich frei; der Hinweis nennt die Bedingungen."""
    art = SCHALTER["danke_ohne_konto"]
    assert art.rechtlich_freigegeben
    assert "Jura 09.12.2026" in art.einschalt_hinweis
    assert "Variante B" in art.einschalt_hinweis
    assert "Besuchermerkmal" not in art.erklaerung.replace("ohne Besuchermerkmal", "")


def test_oeffentlich_alle_ausser_gegenlesen_ton():
    # gegenlesen_ton wirkt nur im Server (Gegenlesen, Guete); die App fragt ihn nicht.
    # aufrufe_zaehlen ist seit Jura 09.12.2026 oeffentlich: die DSE blendet ihren Satz ein.
    assert set(oeffentliche_schalter()) == (PAKET_NAMEN | EINZEL_NAMEN) - {
        "gegenlesen_ton",
    }


def test_aufrufe_zaehlen_frei_ohne_besucher():
    art = SCHALTER["aufrufe_zaehlen"]
    assert art.rechtlich_freigegeben
    assert "Jura 09.12.2026" in art.einschalt_hinweis
    assert "Besucher werden nicht erfasst" in art.erklaerung


# --- Wirksam ---------------------------------------------------------------------


@pytest.mark.parametrize(
    "obergrenze, admin, erwartet",
    [
        (False, None, False),
        (True, None, False),
        (False, True, False),
        (True, False, False),
        (True, True, True),
    ],
)
@pytest.mark.parametrize("paket", sorted(PAKET_NAMEN))
def test_paket_wirksam_nur_mit_obergrenze_und_admin_wert(
    paket, obergrenze, admin, erwartet
):
    werte = {} if admin is None else {paket: admin}
    dienst, _, _ = _dienst(werte)

    assert dienst.wirksam(paket, Settings(**{f"{paket}_aktiv": obergrenze})) is erwartet


def test_admin_werte_frueherer_teile_werden_ignoriert():
    """Nur der Admin-Wert des Paketnamens zaehlt; alte Zeilen bleiben stehen."""
    alte_teile = {
        "punkte": True,
        "rangliste": True,
        "team_fortschritt": True,
        "teamlink_vertrauenssatz": True,
        "danke_knopf": True,
        "saal_spruch": True,
        "sharepic": True,
        "abzeichen_sichtbar": True,
    }
    dienst, werte, _ = _dienst(dict(alte_teile))

    for paket in PAKET_NAMEN:
        assert dienst.wirksam(paket, ALLE_OBERGRENZEN) is False
    stand = dienst.stand(ALLE_OBERGRENZEN)
    assert {s.name for s in stand} == PAKET_NAMEN | EINZEL_NAMEN
    # Nichts geloescht
    assert werte == alte_teile


@pytest.mark.parametrize(
    "schalter, paket",
    [
        ("team_quests", "teams"),
        ("team_live", "teams"),
        ("teams_oeffentlich", "teams"),
        ("muster_stimmen", "spielgefuehl_buehne"),
        ("danke_ohne_konto", "wirkungs_echo"),
    ],
)
def test_einzelschalter_nur_mit_seinem_paket(schalter, paket):
    werte = {name: True for name in SCHALTER}
    dienst, _, _ = _dienst(werte)
    assert dienst.wirksam(schalter, ALLE_OBERGRENZEN) is True

    dienst, _, _ = _dienst({**werte, paket: False})
    assert dienst.wirksam(schalter, ALLE_OBERGRENZEN) is False
    stand = {s.name: s for s in dienst.stand(ALLE_OBERGRENZEN)}
    assert stand[schalter].admin_wert is True
    assert stand[schalter].wirksam is False

    ohne_paket_obergrenze = Settings(
        **{art.feld: art.name != paket for art in SCHALTER.values()}
    )
    dienst, _, _ = _dienst(werte)
    assert dienst.wirksam(schalter, ohne_paket_obergrenze) is False


@pytest.mark.parametrize("schalter", ["merkliste", "aufrufe_zaehlen", "k_ankuenfte"])
def test_einzelschalter_ohne_paket(schalter):
    dienst, _, _ = _dienst({schalter: True})
    assert dienst.wirksam(schalter, Settings(**{f"{schalter}_aktiv": True})) is True


@pytest.mark.parametrize("paket", sorted(PAKET_NAMEN))
def test_pakete_haengen_an_keinem_anderen_schalter(paket):
    dienst, _, _ = _dienst({paket: True})
    assert dienst.wirksam(paket, Settings(**{f"{paket}_aktiv": True})) is True


def test_einschalten_ueber_die_obergrenze_abgelehnt_ausschalten_geht():
    dienst, _, gesetzt = _dienst()

    with pytest.raises(ObergrenzeAus):
        dienst.setzen("spielgefuehl_buehne", True, "admin-1", Settings())
    dienst.setzen("spielgefuehl_buehne", False, "admin-1", Settings())

    assert gesetzt == [("spielgefuehl_buehne", False, "admin-1")]


def test_unbekannter_schalter():
    dienst, _, _ = _dienst()

    with pytest.raises(UnbekannterSchalter):
        dienst.setzen("gibtsnicht", False, "admin-1", Settings())
    with pytest.raises(UnbekannterSchalter):
        dienst.wirksam("gibtsnicht", Settings())


def test_cache_liest_hoechstens_je_cache_dauer_setzen_gilt_sofort():
    uhr = Uhr()
    gelesen = []
    werte = {"teams": False}

    def lesen():
        gelesen.append(1)
        return dict(werte)

    dienst, _, _ = _dienst(werte, uhr=uhr, lesen=lesen)
    settings = Settings(teams_aktiv=True)

    assert dienst.wirksam("teams", settings) is False
    werte["teams"] = True  # anderer Prozess schaltet ein
    assert dienst.wirksam("teams", settings) is False
    assert len(gelesen) == 1
    uhr.jetzt = 46
    assert dienst.wirksam("teams", settings) is True
    assert len(gelesen) == 2

    dienst.setzen("teams", False, "admin-1", settings)
    assert dienst.wirksam("teams", settings) is False


def test_stand_frisch_liest_am_cache_vorbei():
    uhr = Uhr()
    werte = {"teams": False}
    dienst, _, _ = _dienst(werte, uhr=uhr)
    settings = Settings(teams_aktiv=True)
    assert dienst.wirksam("teams", settings) is False

    werte["teams"] = True  # andere Replika schaltet ein
    stand = {s.name: s for s in dienst.stand(settings, frisch=True)}

    assert stand["teams"].admin_wert is True
    assert stand["teams"].wirksam is True
    assert dienst.wirksam("teams", settings) is True


def test_ohne_obergrenze_liest_wirksam_die_datenbank_nicht():
    gelesen = []

    def lesen():
        gelesen.append(1)
        return {"spielgefuehl_buehne": True}

    dienst, _, _ = _dienst(lesen=lesen)

    assert dienst.wirksam("spielgefuehl_buehne", Settings()) is False
    assert gelesen == []


def test_datenbank_nicht_erreichbar_gilt_aus():
    def kaputt():
        raise RuntimeError("weg")

    dienst, _, _ = _dienst(lesen=kaputt)

    assert dienst.wirksam("teams", Settings(teams_aktiv=True)) is False


def test_stand_nach_gruppen_geordnet():
    dienst, _, _ = _dienst()
    stand = dienst.stand(Settings())

    assert {s.name for s in stand} == set(SCHALTER)
    reihenfolge = [GRUPPEN.index(s.gruppe) for s in stand]
    assert reihenfolge == sorted(reihenfolge)
    assert all(s.erklaerung for s in stand)


def test_schalter_wirksam_nimmt_den_globalen_dienst():
    dienst, _, _ = _dienst()
    schalter_service_setzen(dienst)

    assert schalter_wirksam("teams", Settings(teams_aktiv=True)) is False


# --- Not-Aus -----------------------------------------------------------------------


def test_notaus_genau_diese():
    assert set(NOTAUS) == {
        "feedback_gestoert",
        "gepostet_ohne_konto",
        "null_treffer_anzahl",
        "herkunft_pruefen",
        "suche_rueckmeldung",
    }


@pytest.mark.parametrize("name", sorted(NOTAUS))
def test_notaus_standard_an_false_schaltet_ab_ohne_admin_wert(name, monkeypatch):
    feld = NOTAUS[name]
    assert Settings.model_fields[feld].default is True
    assert notaus_wirksam(name, Settings()) is True
    assert notaus_wirksam(name, Settings(**{feld: False})) is False
    # Aus der Umgebung, wie Salt es setzt
    monkeypatch.setenv(f"SEMANTIC_SEARCH_{name.upper()}_AKTIV", "false")
    assert notaus_wirksam(name, Settings()) is False
    # Kein Admin-Knopf
    assert name not in SCHALTER


def test_notaus_unbekannt():
    with pytest.raises(UnbekannterSchalter):
        notaus_wirksam("sharepic", Settings())


@pytest.mark.parametrize(
    "heute, erwartet",
    [
        (date(2026, 12, 30), True),
        (date(2026, 12, 31), False),
        (date(2027, 1, 5), False),
    ],
)
def test_gestoert_knopf_endet_am_stichtag_ohne_schalter(heute, erwartet):
    from services.feedback_service import gestoert_knopf_an

    assert gestoert_knopf_an(Settings(), heute=heute) is erwartet
    assert (
        gestoert_knopf_an(Settings(feedback_gestoert_aktiv=False), heute=heute) is False
    )


# --- Datenschutzerklaerung -------------------------------------------------------

# Schalter, an denen die Datenschutzerklaerung einen Absatz oder Satz haengt, gelesen
# aus datenschutz.component.ts (jedes ``.an('<name>')``). Grundsatz Jura 26.11.: kein
# Schalter ohne seinen Absatz. Das Frontend kennt nur, was GET /api/v1/funktionen
# meldet; ein nicht gemeldeter Name liesse den Absatz auch eingeschaltet weg.
_DSE_KOMPONENTE = (
    Path(__file__).resolve().parents[6]
    / "frontend/gutgesagt-frontend/src/app/datenschutz/datenschutz.component.ts"
)
DSE_SCHALTER = tuple(
    sorted(set(re.findall(r"\.an\('([a-z_]+)'\)", _DSE_KOMPONENTE.read_text())))
)


def test_dse_schalter_aus_der_komponente_gelesen():
    # Faellt das Lesen still aus, waere der Test darunter leer
    assert {"spielgefuehl_buehne", "wirkungs_echo", "teams"} <= set(DSE_SCHALTER)


@pytest.mark.parametrize("name", DSE_SCHALTER)
def test_schalter_der_datenschutzerklaerung_meldet_funktionen(name):
    from api.v1.funktionen import NOTAUS_OEFFENTLICH

    gemeldet = set(oeffentliche_schalter()) | set(NOTAUS_OEFFENTLICH)
    gemeldet.add("feedback_gestoert")
    assert name in gemeldet


def test_probiermodus_von_haus_aus_aus_und_oeffentlich():
    """Probiermodus (Jura-Akte 09.12.2026): Obergrenze aus, die App fragt ihn ohne
    Anmeldung (GET /api/v1/funktionen), der Hinweis nennt die Jura-Pruefung."""
    art = SCHALTER["probiermodus"]
    assert art.umgebungsvariable == "SEMANTIC_SEARCH_PROBIERMODUS_AKTIV"
    assert Settings().probiermodus_aktiv is False
    assert art.oeffentlich is True
    assert art.rechtlich_freigegeben
    assert "Jura 09.12.2026: frei" in art.einschalt_hinweis


def test_update_mail_code_frei_recht_erst_mit_avv():
    """Jura 09.12.2026: Code frei, rechtlich_freigegeben erst, wenn der AVV den Versand deckt."""
    art = SCHALTER["update_mail"]
    assert not art.rechtlich_freigegeben
    hinweis = art.einschalt_hinweis
    assert "Code frei (#965, 4f68561d)" in hinweis and "Opt-in" in hinweis
    assert "AVV" in hinweis and "SPF/DKIM" in hinweis and "Secrets" in hinweis


def test_wochen_serie_nur_mit_haeppchen_punkte():
    """Wochen-Serie (ADR 0004, Ergaenzung 09.12.2026; Jura 09.12.2026: Weg c frei): Obergrenze
    aus, oeffentlich fuer Startseite und DSE, wirkt nur mit haeppchen_punkte, der Hinweis
    nennt den DSFA-Versand (#678)."""
    art = SCHALTER["wochen_serie"]
    assert art.umgebungsvariable == "SEMANTIC_SEARCH_WOCHEN_SERIE_AKTIV"
    assert Settings().wochen_serie_aktiv is False
    assert art.oeffentlich is True
    assert art.rechtlich_freigegeben is True
    assert VORAUSSETZUNG["wochen_serie"] == "haeppchen_punkte"
    assert "haeppchen_punkte" in art.einschalt_hinweis
    assert "#678" in art.einschalt_hinweis


# --- Bereiche und Bereichsschalter (Schalter zusammenlegen, 09.12.2026) -------------

ZUORDNUNG = {
    TEAMS: {"teams", "team_quests", "team_stand", "teams_oeffentlich", "team_duelle"},
    SPIELEN: {
        "spielgefuehl_buehne",
        "rangliste_fortschritt",
        "rangliste_einladung_karte",
        "muster_stimmen",
        "haeppchen",
        "haeppchen_punkte",
        "wochen_serie",
        "punkteflug",
        "spickzettel_konto",
    },
    BEITRAEGE: {
        "wirkungs_echo",
        "danke_ohne_konto",
        "satz_feed",
        "anregungen",
        "merkliste",
        "detail_netz",
        "detail_netz_gesucht",
        "sortierrunde",
        "gegenlesen_ton",
        "probiermodus",
        "blockieren",
        "fangkorb_stapel",
        "start_einfach",
    },
    ZAEHLEN: {"aufrufe_zaehlen", "k_ankuenfte", "update_mail"},
    VERANSTALTUNG: {"k_begruessung", "k_gruss", "team_live"},
}


def test_jeder_schalter_in_genau_einem_bereich_mit_titel():
    for bereich, namen in ZUORDNUNG.items():
        assert {n for n, a in SCHALTER.items() if a.gruppe == bereich} == namen
    assert all(a.titel for a in SCHALTER.values())
    assert len({a.titel for a in SCHALTER.values()}) == len(SCHALTER)


def test_einzeln_haeppchen_punkte_update_mail_punkteflug_einladungskarte_duelle():
    # Fest (Sebastian 09.12.2026): Update-Mail wartet auf Recht, an haeppchen_punkte
    # knuepft Jura eine Frist; der Bereichsschalter setzt sie nie mit. Punkteflug und
    # Einladungskarte sind seit Jura 10.12.2026 frei und bleiben trotzdem einzeln;
    # team_duelle (10.12.2026) wartet auf die Freigabe.
    assert {n for n, a in SCHALTER.items() if a.einzeln} == {
        "haeppchen_punkte",
        "update_mail",
        "punkteflug",
        "rangliste_einladung_karte",
        "team_duelle",
        "spickzettel_konto",
        "fangkorb_stapel",
        "start_einfach",
    }
    assert SCHALTER["update_mail"].rechtlich_freigegeben is False
    assert SCHALTER["punkteflug"].rechtlich_freigegeben is True
    assert SCHALTER["rangliste_einladung_karte"].rechtlich_freigegeben is True
    assert SCHALTER["team_duelle"].rechtlich_freigegeben is False


def test_team_duelle_nur_mit_teams():
    from services.schalter_service import VORAUSSETZUNG

    assert VORAUSSETZUNG["team_duelle"] == "teams"
    assert SCHALTER["team_duelle"].umgebungsvariable == (
        "SEMANTIC_SEARCH_TEAM_DUELLE_AKTIV"
    )


def test_punkteflug_aus_freigegeben_und_nur_mit_spielgefuehl():
    """Punkteflug und Level (#564, Sebastian 09.12.2026): Standard aus, seit Jura 10.12.2026
    rechtlich frei (Wortlaut der Einwilligung deckt das Level), oeffentlich fuer die App,
    wirkt nur mit dem Paket Spielgefuehl."""
    art = SCHALTER["punkteflug"]
    assert art.gruppe == SPIELEN
    assert art.umgebungsvariable == "SEMANTIC_SEARCH_PUNKTEFLUG_AKTIV"
    assert Settings().punkteflug_aktiv is False
    assert art.oeffentlich is True
    assert VORAUSSETZUNG["punkteflug"] == "spielgefuehl_buehne"
    assert art.rechtlich_freigegeben is True
    assert "Jura 10.12.2026" in art.einschalt_hinweis


def test_stand_traegt_titel_paket_und_voraussetzung():
    dienst, _, _ = _dienst()
    stand = {s.name: s for s in dienst.stand(Settings())}
    assert stand["teams"].paket is True and stand["team_quests"].paket is False
    assert stand["team_quests"].voraussetzung == "teams"
    assert stand["merkliste"].voraussetzung is None
    assert stand["update_mail"].einzeln is True
    assert stand["satz_feed"].titel == "Sätze auf der Startseite"


def test_bereich_an_setzt_alle_mit_obergrenze_ausser_einzelnen():
    dienst, werte, gesetzt = _dienst({"haeppchen": True})
    obergrenzen = Settings(**{SCHALTER[n].feld: True for n in ZUORDNUNG[SPIELEN]})
    obergrenzen = obergrenzen.model_copy(update={"muster_stimmen_aktiv": False})

    geaendert = dienst.bereich_setzen(SPIELEN, True, "admin-1", obergrenzen)

    # haeppchen war schon an, muster_stimmen ohne Obergrenze, haeppchen_punkte einzeln
    assert set(geaendert) == {
        "spielgefuehl_buehne",
        "rangliste_fortschritt",
        "wochen_serie",
    }
    assert all(admin == "admin-1" and an for _, an, admin in gesetzt)
    assert "haeppchen_punkte" not in werte
    assert dienst.admin_wert("spielgefuehl_buehne") is True


def test_bereich_aus_setzt_alle_ausser_einzelnen_auch_ohne_obergrenze():
    an = {n: True for n in ZUORDNUNG[ZAEHLEN]}
    dienst, werte, _ = _dienst(dict(an))

    geaendert = dienst.bereich_setzen(ZAEHLEN, False, "admin-1", Settings())

    assert set(geaendert) == {"aufrufe_zaehlen", "k_ankuenfte"}
    assert werte["update_mail"] is True


def test_bereich_ohne_aenderung_schreibt_nichts():
    dienst, _, gesetzt = _dienst()
    assert dienst.bereich_setzen(TEAMS, False, "admin-1", Settings()) == []
    assert gesetzt == []


def test_unbekannter_bereich():
    dienst, _, _ = _dienst()
    with pytest.raises(UnbekannterBereich):
        dienst.bereich_setzen("pakete", True, "admin-1", Settings())


def test_bereich_lesefehler_wirft_statt_nichts_zu_tun():
    def kaputt():
        raise RuntimeError("db weg")

    dienst, _, gesetzt = _dienst(lesen=kaputt)
    with pytest.raises(RuntimeError):
        dienst.bereich_setzen(ZAEHLEN, False, "admin-1", Settings())
    assert gesetzt == []


def test_bereich_teilfehler_nennt_gesetzte_und_vergisst_den_cache():
    werte = {"teams": True, "team_quests": True, "team_stand": True}
    gesetzt = []

    def setzen(name, an, admin):
        if len(gesetzt) == 1:
            raise RuntimeError("db weg")
        werte[name] = an
        gesetzt.append(name)

    dienst = SchalterService(
        admin_werte_lesen=lambda: dict(werte), admin_wert_setzen=setzen, uhr=Uhr()
    )
    dienst.admin_werte()
    with pytest.raises(BereichTeilweiseGesetzt) as fehler:
        dienst.bereich_setzen(TEAMS, False, "admin-1", Settings())
    assert fehler.value.geaendert == gesetzt and len(gesetzt) == 1
    # Kein Cache mit dem alten Stand
    assert dienst.admin_wert(gesetzt[0]) is False


def test_bereich_an_laesst_admin_wert_ohne_obergrenze_an():
    dienst, werte, gesetzt = _dienst({"merkliste": True})
    dienst.bereich_setzen(BEITRAEGE, True, "admin-1", Settings())
    assert werte["merkliste"] is True
    assert gesetzt == []


def test_spickzettel_konto_aus_einzeln_nur_mit_haeppchen():
    """Spickzettel im Konto (Jura 10.12.2026): Standard aus, nicht rechtlich freigegeben,
    bis DSE, VVT, LK und DSFA-Satz gemergt sind; oeffentlich fuer App und DSE."""
    art = SCHALTER["spickzettel_konto"]
    assert art.gruppe == SPIELEN
    assert art.einzeln is True
    assert art.rechtlich_freigegeben is False
    assert art.oeffentlich is True
    assert art.umgebungsvariable == "SEMANTIC_SEARCH_SPICKZETTEL_KONTO_AKTIV"
    assert Settings().spickzettel_konto_aktiv is False
    assert VORAUSSETZUNG["spickzettel_konto"] == "haeppchen"


def test_fangkorb_stapel_von_haus_aus_aus_und_oeffentlich():
    """Fangkorb als Stapel (13.12.2026): Obergrenze aus, die App fragt ihn ueber
    GET /api/v1/funktionen; Jura 13.12.2026 frei, der Hinweis sagt es."""
    art = SCHALTER["fangkorb_stapel"]
    assert art.umgebungsvariable == "SEMANTIC_SEARCH_FANGKORB_STAPEL_AKTIV"
    assert Settings().fangkorb_stapel_aktiv is False
    assert art.oeffentlich is True
    assert art.rechtlich_freigegeben is True
    assert "Jura 13.12.2026" in art.einschalt_hinweis
