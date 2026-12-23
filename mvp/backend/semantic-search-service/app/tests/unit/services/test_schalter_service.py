"""
Schalter mit Obergrenze und Admin-Wert (#708): wirksam nur, wenn beide an sind; ohne
Admin-Wert aus; Einschalten ueber die Obergrenze hinaus abgelehnt; kurzer Cache.

Seit der Schalter-Diaet (14.12.2026): zwei Pakete und acht Einzelschalter. Was auf Prod an
war und woran Jura keinen eigenen Schalter knuepft, ist Basisfunktion (BASIS, immer an,
weiter von GET /api/v1/funktionen gemeldet); Basisfunktionen mit Not-Aus wie bisher.
"""

import re
from datetime import date
from pathlib import Path

import pytest

from core.config import Settings
from services.schalter_service import (
    BASIS,
    BEITRAEGE,
    GRUPPEN,
    NOTAUS,
    PAKET_SCHALTER,
    SCHALTER,
    SPIELEN,
    TEAMS,
    TEIL_VON,
    VERANSTALTUNG,
    VORAUSSETZUNG,
    ZAEHLEN,
    BereichTeilweiseGesetzt,
    ObergrenzeAus,
    Schalterart,
    SchalterService,
    UnbekannterBereich,
    UnbekannterSchalter,
    notaus_wirksam,
    oeffentliche_schalter,
    schalter_service_setzen,
    schalter_wirksam,
)

# Seit der zweiten Diaet (19.12.2026) kein Paket mehr
PAKET_NAMEN: set = set()
EINZEL_NAMEN = {
    "team_duelle",
    "spickzettel_konto",
    "update_mail",
    "blockieren",
    "fund_als_herkunft",
    "k_erster_weg",
    "uebung_wunsch",
    "uebung_einreichen",
    "wege_monatsdeckel",
    "fortschritt_zeile",
    "formular_reiter",
    "themen_gemeinsam",
    "mehr_auswertung",
}
# Basisfunktionen der Schalter-Diaet 14.12.2026: auf Prod an, kein eigener Jura-Vorbehalt
BASIS_NAMEN = {
    "teams",
    "spielgefuehl_buehne",
    "wirkungs_echo",
    "k_begruessung",
    "detail_netz",
    "team_quests",
    "muster_stimmen",
    "teams_oeffentlich",
    "merkliste",
    "aufrufe_zaehlen",
    "k_ankuenfte",
    "sortierrunde",
    "satz_feed",
    "haeppchen",
    "anregungen",
    "probiermodus",
    "danke_ohne_konto",
    # Zweite Diaet 19.12.2026
    "start_einfach",
    "fangkorb_stapel",
    "punkteflug",
    "gegenlesen_ton",
    "haeppchen_punkte",
    "wochen_serie",
    # v1.8.0 (Sebastian 19.12.2026, Jura 19.12.2026 Weg A)
    "team_live",
}
HEIKEL = {
    "update_mail",
    # Jura-Texte da (10.12.2026), rechtliche Freigabe durch den Maintainer steht aus
    "team_duelle",
    # Fundstueck-Feature: Fund als Herkunft am Beitrag einer anderen Person, Jura-Frage offen
    "fund_als_herkunft",
    # Erster Weg je Kampagnenwort: Jura-Kurzpruefung steht aus (19.12.2026)
    "k_erster_weg",
    # Zahl je Kennung im Arbeitsspeicher (#1148): nur zusammen mit dem DSE-Satz (Jura 22.12.2026)
    "wege_monatsdeckel",
    # Themen gemeinsam zuordnen: Jura 23.12.2026 (KI, mit Zweitreview), Freigabe der Texte offen
    "themen_gemeinsam",
    # Einstiegs-Auswertung (Jura 23.12.2026): Rechtstexte vor Prod freigeben
    "mehr_auswertung",
}
# Frueher Schalter, heute ohne: Basisfunktionen vom 27.11., Teile der Pakete vom 27.11.
# und die Teile, die am 14.12. zuerst in ein Paket gingen.
ENTFALLEN = {
    "saison_ziel",
    "gartenansicht",
    "kopiert_erfolg",
    "konter_probe",
    "luecke_zu_gross",
    "einwilligung_im_gewinn",
    "naechster_schritt",
    "sharepic",
    "abkuerzungen",
    "bestandszahl_zuwachs",
    "meldeweg_sichtbar",
    "gepostet",
    "antworten_hinweis",
    "vertrauenszeile",
    "hinweiszeile_kurz",
    "abzeichen_sichtbar",
    "punkte",
    "rangliste",
    "team_fortschritt",
    "teamlink_vertrauenssatz",
    "danke_knopf",
    "saal_spruch",
    "rangliste_einladung_karte",
    "team_stand",
    "rangliste_fortschritt",
    "k_gruss",
    "detail_netz_gesucht",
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


# --- Bestand nach der Schalter-Diaet ---------------------------------------------


RELEASE_NAMEN = {
    "fund_als_herkunft",
    "themen_gemeinsam",
    "uebung_wunsch",
    "k_erster_weg",
    "wege_monatsdeckel",
    "fortschritt_zeile",
    "formular_reiter",
}
OPTIONEN_NAMEN = {
    "team_duelle",
    "spickzettel_konto",
    "update_mail",
    "blockieren",
    "uebung_einreichen",
    "mehr_auswertung",
}


def test_jeder_schalter_ist_release_schalter_oder_instanz_option():
    zweck = {n: a.zweck for n, a in SCHALTER.items()}
    assert {n for n, z in zweck.items() if z == "release"} == RELEASE_NAMEN
    assert {n for n, z in zweck.items() if z == "option"} == OPTIONEN_NAMEN


def test_bereichsschalter_setzt_nur_einen_zweck():
    # Die Admin-Seite zeigt Release-Schalter und Optionen getrennt: "Alle an" eines
    # Abschnitts darf den anderen nicht mitsetzen
    for gruppe in GRUPPEN:
        zwecke = {
            a.zweck for a in SCHALTER.values() if a.gruppe == gruppe and not a.einzeln
        }
        assert len(zwecke) <= 1, gruppe


def test_hoechstens_zehn_release_schalter():
    # Ziel max 10 (14.12.2026), seit 23.12.2026 nur noch fuer Release-Schalter
    assert len(RELEASE_NAMEN) <= 10
    assert {n for n, a in SCHALTER.items() if a.teile} == PAKET_NAMEN
    assert set(SCHALTER) == PAKET_NAMEN | EINZEL_NAMEN
    assert len(SCHALTER) == 13
    assert set(BASIS) == BASIS_NAMEN
    assert not BASIS & set(SCHALTER)
    assert GRUPPEN == (TEAMS, SPIELEN, BEITRAEGE, ZAEHLEN, VERANSTALTUNG)


@pytest.mark.parametrize("name", sorted(ENTFALLEN))
def test_entfallene_schalter_gibt_es_nicht_mehr(name):
    """Kein Eintrag, kein Feld in Settings, Setzen und Fragen wie unbekannt."""
    dienst, _, _ = _dienst()

    assert name not in SCHALTER and name not in BASIS
    with pytest.raises(UnbekannterSchalter):
        dienst.wirksam(name, Settings())
    with pytest.raises(UnbekannterSchalter):
        dienst.setzen(name, True, "admin-1", Settings())
    assert f"{name}_aktiv" not in Settings.model_fields


@pytest.mark.parametrize("name", sorted(BASIS_NAMEN))
def test_basisfunktion_immer_an_ohne_obergrenze_und_admin_wert(name):
    """Schalter-Diaet: kein Feld, kein Admin-Knopf; ein alter Admin-Wert zaehlt nicht."""
    dienst, werte, _ = _dienst({name: False})

    assert f"{name}_aktiv" not in Settings.model_fields
    assert dienst.wirksam(name, Settings()) is True
    with pytest.raises(UnbekannterSchalter):
        dienst.setzen(name, True, "admin-1", Settings())
    assert name not in {s.name for s in dienst.stand(Settings())}
    # Nichts geloescht
    assert werte == {name: False}


def test_basisfunktion_mit_alter_variable_startet(monkeypatch):
    """Salt setzt die alten Obergrenzen evtl. noch: Settings startet trotzdem."""
    for name in BASIS_NAMEN | {
        "team_stand",
        "k_gruss",
        "wochen_serie",
    }:
        monkeypatch.setenv(f"SEMANTIC_SEARCH_{name.upper()}_AKTIV", "true")
    Settings()


def test_kein_paket_und_kein_teil_mehr():
    """Zweite Diaet (19.12.2026): die letzten Pakete sind Basisfunktionen samt Teilen."""
    assert PAKET_SCHALTER == ()
    assert TEIL_VON == {}


@pytest.mark.parametrize("name", sorted(PAKET_NAMEN | EINZEL_NAMEN))
def test_obergrenze_von_haus_aus_aus(name):
    assert Settings.model_fields[SCHALTER[name].feld].default is False


def test_rechtlich_freigegeben_und_wartet_auf_recht():
    dienst, _, _ = _dienst()
    stand = {s.name: s for s in dienst.stand(Settings())}

    freigegeben = {n for n, a in SCHALTER.items() if a.rechtlich_freigegeben}
    assert freigegeben == (PAKET_NAMEN | EINZEL_NAMEN) - HEIKEL
    assert {n for n, s in stand.items() if s.wartet_auf_recht} == HEIKEL
    for name in HEIKEL:
        assert stand[name].dsfa_hinweis


def test_oeffentlich_alle_dazu_teile_und_basis():
    # gegenlesen_ton war als Schalter nicht oeffentlich; als Basisfunktion meldet
    # GET /api/v1/funktionen ihn wie alle Basisfunktionen als an (19.12.2026).
    # wege_monatsdeckel wirkt nur im Suchdienst, die App fragt ihn nicht.
    assert (
        set(oeffentliche_schalter())
        == (PAKET_NAMEN | EINZEL_NAMEN - {"wege_monatsdeckel"})
        | set(TEIL_VON)
        | BASIS_NAMEN
    )


def test_voraussetzungen_nur_noch_basis():
    """Die uebrigen Schalter haengen nur an Basisfunktionen, die immer an sind."""
    assert VORAUSSETZUNG == {}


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
@pytest.mark.parametrize("name", sorted(PAKET_NAMEN | EINZEL_NAMEN))
def test_wirksam_nur_mit_obergrenze_und_admin_wert(name, obergrenze, admin, erwartet):
    werte = {} if admin is None else {name: admin}
    dienst, _, _ = _dienst(werte)

    assert dienst.wirksam(name, Settings(**{f"{name}_aktiv": obergrenze})) is erwartet


def test_admin_werte_frueherer_teile_werden_ignoriert():
    """Nur der Admin-Wert des Paketnamens zaehlt; alte Zeilen bleiben stehen."""
    alte = {n: True for n in ENTFALLEN | set(TEIL_VON)}
    dienst, werte, _ = _dienst(dict(alte))

    for paket in PAKET_NAMEN:
        assert dienst.wirksam(paket, ALLE_OBERGRENZEN) is False
    assert {s.name for s in dienst.stand(ALLE_OBERGRENZEN)} == set(SCHALTER)
    assert werte == alte


def test_einschalten_ueber_die_obergrenze_abgelehnt_ausschalten_geht():
    dienst, _, gesetzt = _dienst()

    with pytest.raises(ObergrenzeAus):
        dienst.setzen("blockieren", True, "admin-1", Settings())
    dienst.setzen("blockieren", False, "admin-1", Settings())

    assert gesetzt == [("blockieren", False, "admin-1")]


def test_unbekannter_schalter():
    dienst, _, _ = _dienst()

    with pytest.raises(UnbekannterSchalter):
        dienst.setzen("gibtsnicht", False, "admin-1", Settings())
    with pytest.raises(UnbekannterSchalter):
        dienst.wirksam("gibtsnicht", Settings())


AN = Settings(blockieren_aktiv=True)


def test_cache_liest_hoechstens_je_cache_dauer_setzen_gilt_sofort():
    uhr = Uhr()
    gelesen = []
    werte = {"blockieren": False}

    def lesen():
        gelesen.append(1)
        return dict(werte)

    dienst, _, _ = _dienst(werte, uhr=uhr, lesen=lesen)

    assert dienst.wirksam("blockieren", AN) is False
    werte["blockieren"] = True  # anderer Prozess schaltet ein
    assert dienst.wirksam("blockieren", AN) is False
    assert len(gelesen) == 1
    uhr.jetzt = 46
    assert dienst.wirksam("blockieren", AN) is True
    assert len(gelesen) == 2

    dienst.setzen("blockieren", False, "admin-1", AN)
    assert dienst.wirksam("blockieren", AN) is False


def test_stand_frisch_liest_am_cache_vorbei():
    uhr = Uhr()
    werte = {"blockieren": False}
    dienst, _, _ = _dienst(werte, uhr=uhr)
    assert dienst.wirksam("blockieren", AN) is False

    werte["blockieren"] = True  # andere Replika schaltet ein
    stand = {s.name: s for s in dienst.stand(AN, frisch=True)}

    assert stand["blockieren"].admin_wert is True
    assert stand["blockieren"].wirksam is True
    assert dienst.wirksam("blockieren", AN) is True


def test_ohne_obergrenze_liest_wirksam_die_datenbank_nicht():
    gelesen = []

    def lesen():
        gelesen.append(1)
        return {"blockieren": True}

    dienst, _, _ = _dienst(lesen=lesen)

    assert dienst.wirksam("blockieren", Settings()) is False
    assert dienst.wirksam("teams", Settings()) is True
    assert gelesen == []


def test_datenbank_nicht_erreichbar_gilt_aus_basis_bleibt_an():
    def kaputt():
        raise RuntimeError("weg")

    dienst, _, _ = _dienst(lesen=kaputt)

    assert dienst.wirksam("blockieren", AN) is False
    assert dienst.wirksam("merkliste", AN) is True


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

    assert schalter_wirksam("blockieren", Settings()) is False
    assert schalter_wirksam("teams", Settings()) is True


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
    sorted(
        set(re.findall(r"\.(?:an|laeuft)\('([a-z_]+)'\)", _DSE_KOMPONENTE.read_text()))
    )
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


def test_update_mail_code_frei_recht_erst_mit_avv():
    """Jura 09.12.2026: Code frei, rechtlich_freigegeben erst, wenn der AVV den Versand deckt."""
    art = SCHALTER["update_mail"]
    assert not art.rechtlich_freigegeben
    hinweis = art.einschalt_hinweis
    assert "Code frei (#965, 4f68561d)" in hinweis and "Opt-in" in hinweis
    assert "AVV" in hinweis and "SPF/DKIM" in hinweis and "Secrets" in hinweis


# --- Bereiche und Bereichsschalter (09.12.2026) ------------------------------------

ZUORDNUNG = {
    TEAMS: {"team_duelle"},
    SPIELEN: {
        "spickzettel_konto",
        "uebung_wunsch",
        "uebung_einreichen",
        "fortschritt_zeile",
    },
    BEITRAEGE: {
        "blockieren",
        "fund_als_herkunft",
        "formular_reiter",
        "themen_gemeinsam",
    },
    ZAEHLEN: {"update_mail", "k_erster_weg", "wege_monatsdeckel", "mehr_auswertung"},
    # Seit v1.8.0 ohne Schalter, nur die Einstellungen zur Veranstaltung
    VERANSTALTUNG: set(),
}


def test_jeder_schalter_in_genau_einem_bereich_mit_titel():
    for bereich, namen in ZUORDNUNG.items():
        assert {n for n, a in SCHALTER.items() if a.gruppe == bereich} == namen
    assert all(a.titel for a in SCHALTER.values())
    assert len({a.titel for a in SCHALTER.values()}) == len(SCHALTER)


def test_einzeln():
    # update_mail und team_duelle warten auf Recht, spickzettel_konto schaltet der
    # Maintainer selbst ein, fund_als_herkunft, k_erster_weg und
    # wege_monatsdeckel warten auf Jura oder ihren Satz in der DSE,
    # fortschritt_zeile auf den Maintainer: Der
    # Bereichsschalter setzt sie nie mit.
    assert {n for n, a in SCHALTER.items() if a.einzeln} == {
        "fund_als_herkunft",
        "k_erster_weg",
        "wege_monatsdeckel",
        "mehr_auswertung",
        "update_mail",
        "team_duelle",
        "spickzettel_konto",
        "uebung_wunsch",
        "uebung_einreichen",
        "fortschritt_zeile",
        # Wann er angeht, entscheidet der Maintainer
        "formular_reiter",
        # Die Themen gelten fuer alle gleich; Einschalten erst mit dem Wortlaut
        "themen_gemeinsam",
    }


def test_stand_traegt_titel_paket_und_einzeln():
    dienst, _, _ = _dienst()
    stand = {s.name: s for s in dienst.stand(Settings())}
    assert not any(s.paket for s in stand.values())
    assert stand["blockieren"].titel == "Personen blockieren"
    assert stand["team_duelle"].voraussetzung is None
    assert stand["update_mail"].einzeln is True


def test_bereich_an_setzt_alle_mit_obergrenze_ausser_einzelnen():
    dienst, werte, gesetzt = _dienst()
    obergrenzen = Settings(**{SCHALTER[n].feld: True for n in ZUORDNUNG[BEITRAEGE]})

    geaendert = dienst.bereich_setzen(BEITRAEGE, True, "admin-1", obergrenzen)

    # fund_als_herkunft einzeln
    assert set(geaendert) == {"blockieren"}
    assert all(admin == "admin-1" and an for _, an, admin in gesetzt)
    assert "fund_als_herkunft" not in werte


def test_bereich_an_laesst_schon_gesetzte_unveraendert():
    dienst, _, gesetzt = _dienst({"blockieren": True})
    obergrenzen = Settings(**{SCHALTER[n].feld: True for n in ZUORDNUNG[BEITRAEGE]})

    assert dienst.bereich_setzen(BEITRAEGE, True, "admin-1", obergrenzen) == []
    assert gesetzt == []


def test_bereich_aus_setzt_alle_ausser_einzelnen_auch_ohne_obergrenze():
    an = {n: True for n in ZUORDNUNG[BEITRAEGE]}
    dienst, werte, _ = _dienst(dict(an))

    geaendert = dienst.bereich_setzen(BEITRAEGE, False, "admin-1", Settings())

    assert set(geaendert) == {"blockieren"}
    assert werte["fund_als_herkunft"] is True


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
        dienst.bereich_setzen(BEITRAEGE, False, "admin-1", Settings())
    assert gesetzt == []


def test_bereich_teilfehler_nennt_gesetzte_und_vergisst_den_cache(monkeypatch):
    # Seit der zweiten Diaet (19.12.2026) hat kein Bereich zwei gemeinsame Schalter;
    # ein zweiter fuer den Test, damit der Fehler nach dem ersten Setzen kommt.
    import services.schalter_service as modul

    zweiter = Schalterart(
        name="test_zweiter",
        feld="blockieren_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_TEST_ZWEITER_AKTIV",
        erklaerung="Nur fuer den Test",
        gruppe=BEITRAEGE,
        titel="Zweiter Testschalter",
        zweck="option",
    )
    monkeypatch.setattr(modul, "SCHALTER", {**SCHALTER, zweiter.name: zweiter})
    werte = {"blockieren": True, "test_zweiter": True}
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
        dienst.bereich_setzen(BEITRAEGE, False, "admin-1", Settings())
    assert fehler.value.geaendert == gesetzt and len(gesetzt) == 1
    # Kein Cache mit dem alten Stand
    assert dienst.admin_wert(gesetzt[0]) is False


def test_bereich_an_laesst_admin_wert_ohne_obergrenze_an():
    dienst, werte, gesetzt = _dienst({"blockieren": True})
    dienst.bereich_setzen(BEITRAEGE, True, "admin-1", Settings())
    assert werte["blockieren"] is True
    assert gesetzt == []


def test_spickzettel_konto_aus_einzeln():
    """Spickzettel im Konto (Jura 10.12.2026): Standard aus und einzeln; rechtlich frei,
    seit DSE, VVT, LK und DSFA-Satz auf main sind (19.12.2026); oeffentlich fuer App und DSE.
    """
    art = SCHALTER["spickzettel_konto"]
    assert art.gruppe == SPIELEN
    assert art.einzeln is True
    assert art.rechtlich_freigegeben is True
    assert art.oeffentlich is True
    assert Settings().spickzettel_konto_aktiv is False
