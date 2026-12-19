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
    SCHALTER,
    SPIELEN,
    TEAMS,
    TEIL_VON,
    VERANSTALTUNG,
    VORAUSSETZUNG,
    ZAEHLEN,
    BereichTeilweiseGesetzt,
    ObergrenzeAus,
    SchalterService,
    UnbekannterBereich,
    UnbekannterSchalter,
    notaus_wirksam,
    oeffentliche_schalter,
    schalter_service_setzen,
    schalter_wirksam,
)

PAKET_NAMEN = {"haeppchen_punkte", "start_einfach"}
EINZEL_NAMEN = {
    "team_live",
    "team_duelle",
    "gegenlesen_ton",
    "spickzettel_konto",
    "punkteflug",
    "update_mail",
    "blockieren",
    "fund_als_herkunft",
    "k_erster_weg",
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
}
HEIKEL = {
    "update_mail",
    # Jura-Texte da (10.12.2026), rechtliche Freigabe durch den Maintainer steht aus
    "team_duelle",
    # Jura 10.12.2026 frei unter Auflagen: erst nach DSE, VVT, LK und DSFA-Satz
    "spickzettel_konto",
    # Blockieren: neue Liste je Konto, Jura-Fragen 10.12.2026
    "blockieren",
    # Fundstueck-Feature: Fund als Herkunft am Beitrag einer anderen Person, Jura-Frage offen
    "fund_als_herkunft",
    # Erster Weg je Kampagnenwort: Jura-Kurzpruefung steht aus (19.12.2026)
    "k_erster_weg",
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


def test_hoechstens_elf_schalter():
    # Ziel max 10 (14.12.2026); k_erster_weg ist der elfte, solange er auf Jura wartet
    # (19.12.2026). Danach Basisfunktion wie k_ankuenfte, dann wieder zehn.
    assert {n for n, a in SCHALTER.items() if a.teile} == PAKET_NAMEN
    assert set(SCHALTER) == PAKET_NAMEN | EINZEL_NAMEN
    assert len(SCHALTER) == 11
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
        "fangkorb_stapel",
    }:
        monkeypatch.setenv(f"SEMANTIC_SEARCH_{name.upper()}_AKTIV", "true")
    Settings()


def test_pakete_behalten_name_feld_und_umgebungsvariable_des_hauptschalters():
    assert {n: SCHALTER[n].teile for n in PAKET_NAMEN} == {
        "haeppchen_punkte": ("haeppchen_punkte", "wochen_serie"),
        "start_einfach": ("start_einfach", "fangkorb_stapel"),
    }
    for name in PAKET_NAMEN:
        art = SCHALTER[name]
        assert art.feld == f"{name}_aktiv"
        assert art.umgebungsvariable == f"SEMANTIC_SEARCH_{name.upper()}_AKTIV"
        assert name in art.teile
        for teil in art.teile:
            if teil != name:
                assert TEIL_VON[teil] == name
                assert f"{teil}_aktiv" not in Settings.model_fields


@pytest.mark.parametrize("teil, paket", sorted(TEIL_VON.items()))
def test_teil_fragt_das_paket(teil, paket):
    dienst, _, _ = _dienst({teil: True})
    an = Settings(**{f"{paket}_aktiv": True})
    assert dienst.wirksam(teil, an) is False
    dienst, _, _ = _dienst({paket: True})
    assert dienst.wirksam(teil, an) is True
    assert dienst.wirksam(teil, Settings()) is False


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


def test_haeppchen_punkte_hinweis_nennt_dsfa_versand_und_serie():
    hinweis = SCHALTER["haeppchen_punkte"].einschalt_hinweis
    assert "#678" in hinweis and "Wochen-Serie" in hinweis


def test_start_einfach_hinweis_nennt_beide_jura_freigaben():
    hinweis = SCHALTER["start_einfach"].einschalt_hinweis
    assert hinweis.count("Jura 13.12.2026") == 2 and "CC0" in hinweis


def test_oeffentlich_alle_ausser_gegenlesen_ton_dazu_teile_und_basis():
    # gegenlesen_ton wirkt nur im Server (Gegenlesen, Guete); die App fragt ihn nicht.
    assert (
        set(oeffentliche_schalter())
        == ((PAKET_NAMEN | EINZEL_NAMEN) - {"gegenlesen_ton"})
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
@pytest.mark.parametrize("name", sorted(PAKET_NAMEN | EINZEL_NAMEN - {"team_live"}))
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
    SPIELEN: {"haeppchen_punkte", "punkteflug", "spickzettel_konto"},
    BEITRAEGE: {"start_einfach", "gegenlesen_ton", "blockieren", "fund_als_herkunft"},
    ZAEHLEN: {"update_mail", "k_erster_weg"},
    VERANSTALTUNG: {"team_live"},
}


def test_jeder_schalter_in_genau_einem_bereich_mit_titel():
    for bereich, namen in ZUORDNUNG.items():
        assert {n for n, a in SCHALTER.items() if a.gruppe == bereich} == namen
    assert all(a.titel for a in SCHALTER.values())
    assert len({a.titel for a in SCHALTER.values()}) == len(SCHALTER)


def test_einzeln():
    # Jura knuepft an haeppchen_punkte eine Frist, update_mail und team_duelle warten auf
    # Recht, spickzettel_konto auf Texte, punkteflug nur mit Ankuendigung, start_einfach
    # baut die Startseite um, fund_als_herkunft und k_erster_weg warten auf Jura: Der Bereichsschalter
    # setzt sie nie mit.
    assert {n for n, a in SCHALTER.items() if a.einzeln} == {
        "fund_als_herkunft",
        "k_erster_weg",
        "haeppchen_punkte",
        "update_mail",
        "punkteflug",
        "team_duelle",
        "spickzettel_konto",
        "start_einfach",
    }


def test_stand_traegt_titel_paket_und_einzeln():
    dienst, _, _ = _dienst()
    stand = {s.name: s for s in dienst.stand(Settings())}
    assert stand["start_einfach"].paket is True and stand["blockieren"].paket is False
    assert stand["start_einfach"].titel == "Einfach: Startseite und Fangkorb-Stapel"
    assert stand["team_duelle"].voraussetzung is None
    assert stand["update_mail"].einzeln is True


def test_bereich_an_setzt_alle_mit_obergrenze_ausser_einzelnen():
    dienst, werte, gesetzt = _dienst({"gegenlesen_ton": True})
    obergrenzen = Settings(**{SCHALTER[n].feld: True for n in ZUORDNUNG[BEITRAEGE]})

    geaendert = dienst.bereich_setzen(BEITRAEGE, True, "admin-1", obergrenzen)

    # gegenlesen_ton war schon an, start_einfach einzeln
    assert set(geaendert) == {"blockieren"}
    assert all(admin == "admin-1" and an for _, an, admin in gesetzt)
    assert "start_einfach" not in werte


def test_bereich_aus_setzt_alle_ausser_einzelnen_auch_ohne_obergrenze():
    an = {n: True for n in ZUORDNUNG[BEITRAEGE]}
    dienst, werte, _ = _dienst(dict(an))

    geaendert = dienst.bereich_setzen(BEITRAEGE, False, "admin-1", Settings())

    assert set(geaendert) == {"gegenlesen_ton", "blockieren"}
    assert werte["start_einfach"] is True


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


def test_bereich_teilfehler_nennt_gesetzte_und_vergisst_den_cache():
    werte = {"gegenlesen_ton": True, "blockieren": True}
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
    """Spickzettel im Konto (Jura 10.12.2026): Standard aus, nicht rechtlich freigegeben,
    bis DSE, VVT, LK und DSFA-Satz gemergt sind; oeffentlich fuer App und DSE."""
    art = SCHALTER["spickzettel_konto"]
    assert art.gruppe == SPIELEN
    assert art.einzeln is True
    assert art.rechtlich_freigegeben is False
    assert art.oeffentlich is True
    assert Settings().spickzettel_konto_aktiv is False


def test_punkteflug_aus_freigegeben():
    art = SCHALTER["punkteflug"]
    assert art.gruppe == SPIELEN
    assert Settings().punkteflug_aktiv is False
    assert art.oeffentlich is True
    assert art.rechtlich_freigegeben is True
    assert "Jura 10.12.2026" in art.einschalt_hinweis
