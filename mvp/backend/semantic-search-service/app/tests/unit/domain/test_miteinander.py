"""Rangliste miteinander (domain/miteinander.py): Listen, Abstand, Auswahl, Wortlaute."""

from datetime import date

import pytest

from domain.miteinander import (
    AB_PERSONEN,
    AKTUELL,
    KANDIDATEN_MAX,
    WORTLAUTE,
    ZIEL,
    Freigabe,
    adresse_fuer,
    geschafft,
    kandidaten,
    kleine_liste,
    team_liste,
    wortlaut_pruefen,
)
from domain.rangliste import UnbekannterWortlaut

pytestmark = pytest.mark.unit

VIER = {"otter": 80, "amsel": 55, "ich": 45, "eule": 20}
NAMEN = {k: f"Name {k}" for k in (*VIER, "x5", "x6", "x7")}


def test_kleine_liste_mit_abstand_wie_im_entwurf():
    liste = kleine_liste(VIER, NAMEN, "ich", set(VIER))

    assert [(p.platz, p.punkte, p.ich) for p in liste.rangliste.oben] == [
        (1, 80, False),
        (2, 55, False),
        (3, 45, True),
        (4, 20, False),
    ]
    assert (liste.eigene_punkte, liste.abstand, liste.naechster_platz) == (45, 10, 2)
    assert liste.mitspielende == 4


def test_kleine_liste_zeigt_nur_zugestimmte_und_verraet_die_uebrigen_nicht():
    liste = kleine_liste(VIER, NAMEN, "ich", {"ich", "eule", "amsel"})

    assert [p.name for p in liste.rangliste.oben] == [
        "Name amsel",
        "Name ich",
        "Name eule",
    ]
    assert liste.naechster_platz == 1
    # Vier spielen mit, drei sind zu sehen: Die Zahl bliebe unter sechs verborgen
    assert liste.mitspielende is None


def test_zahl_der_mitspielenden_ab_sechs_wie_im_fortschritt():
    sechs = {**VIER, "x5": 1, "x6": 1}

    assert kleine_liste(sechs, NAMEN, "ich", {"ich", "x5", "x6"}).mitspielende == 6


def test_gleiche_punkte_zaehlen_nicht_als_naechster_platz():
    liste = kleine_liste(
        {"ich": 5, "eule": 5, "amsel": 9}, NAMEN, "ich", {"ich", "eule", "amsel"}
    )

    assert (liste.abstand, liste.naechster_platz) == (4, 1)


def test_unter_drei_sichtbaren_keine_liste():
    zwei = {"ich": 5, "eule": 3}
    drei = {**zwei, "amsel": 1}

    assert AB_PERSONEN == 3
    assert kleine_liste(VIER, NAMEN, "ich", set(zwei)) is None
    assert kleine_liste(VIER, NAMEN, "ich", set(drei)) is not None
    assert team_liste(zwei, NAMEN, "ich") is None
    assert team_liste(drei, NAMEN, "ich") is not None


def test_ohne_eigenes_ja_keine_kleine_liste():
    assert kleine_liste(VIER, NAMEN, "ich", {"otter", "amsel"}) is None


def test_ab_zehn_gilt_die_rangliste_wie_bisher():
    zehn = {f"p{i}": i for i in range(9)} | {"ich": 3}

    assert kleine_liste(zehn, {}, "ich", set(zehn)) is None


def test_team_liste_summe_nur_ueber_die_gezeigten():
    liste = team_liste({"a": 6, "ich": 5, "b": 3, "c": 0}, NAMEN, "ich")

    assert liste.gemeinsam == 14
    assert liste.ziel == 20
    assert [p.punkte for p in liste.rangliste.oben] == [6, 5, 3, 0]


def test_team_liste_ueber_zehn_verraet_keine_ungezeigte_zahl():
    zwoelf = {f"p{i:02}": 50 - i for i in range(11)} | {"ich": 1}

    vorn = team_liste(zwoelf, {}, "p00")
    hinten = team_liste(zwoelf, {}, "ich")

    assert vorn.gemeinsam == sum(p.punkte for p in vorn.rangliste.oben)
    assert vorn.ziel == 50
    assert hinten.gemeinsam == vorn.gemeinsam + 1 and hinten.ziel == 55


def test_adresse_je_betrachter_und_woche_anders():
    woche = date(2026, 12, 21)
    adresse = adresse_fuer("ich", "geheim", woche)

    assert adresse == adresse_fuer("ich", "geheim", woche)
    assert "geheim" not in adresse and "ich" not in adresse
    assert adresse != adresse_fuer("eule", "geheim", woche)
    assert adresse != adresse_fuer("ich", "geheim", date(2026, 12, 28))


def test_team_liste_nur_wer_selbst_darin_steht():
    assert team_liste({"a": 6, "b": 1, "c": 1}, NAMEN, "ich") is None


def test_kandidaten_begrenzt_stabil_und_ohne_kennung():
    adressen = {f"k{i}": f"adresse-{i}" for i in range(30)}
    namen = {k: f"Name {k}" for k in adressen}
    woche = date(2026, 12, 21)

    auswahl = kandidaten(adressen, namen, woche)

    assert len(auswahl) == KANDIDATEN_MAX
    assert auswahl == kandidaten(adressen, namen, woche)
    assert auswahl != kandidaten(adressen, namen, date(2026, 12, 28))
    assert all(adresse.startswith("adresse-") for adresse, _ in auswahl)


def test_geschafft_zaehlt_verschiedene_fragen_der_liste_bis_zum_ziel():
    fragen = ["a", "b", "c", "d"]

    assert geschafft(fragen, ["a", "a", "fremd"]) == 1
    assert geschafft(fragen, fragen) == ZIEL


@pytest.mark.parametrize("art", list(Freigabe))
def test_wortlaut_nennt_den_widerruf_und_ja_nur_zum_aktuellen(art):
    kennung = AKTUELL[art]
    text = WORTLAUTE[art][kennung]

    assert "Art. 9 Abs. 2 lit. a DSGVO" in text and "widerrufen" in text
    wortlaut_pruefen(art, kennung, True)
    with pytest.raises(UnbekannterWortlaut):
        wortlaut_pruefen(art, "gibt-es-nicht", False)
