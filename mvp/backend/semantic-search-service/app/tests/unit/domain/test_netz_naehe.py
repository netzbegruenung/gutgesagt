"""
Naehe im Netz (domain/netz_naehe.py, GLOSSARY "Naehe"): eine reine Rechnung aus Vektor,
Themen und direkter Verknuepfung, ohne Abfrage und ohne Speicher.
"""

import math
import uuid

import pytest

from core.config import (
    NAEHE_BONUS_DIREKT,
    NAEHE_GEWICHT_KOSINUS,
    NAEHE_GEWICHT_THEMEN,
    NAEHE_KOSINUS_SPANNE,
    NAEHE_PAAR_AB,
    NAEHE_PAARE_HOECHSTENS,
)
from domain.netz_naehe import (
    GRUNDNAEHE,
    NaeheKnoten,
    gestreckt,
    jaccard,
    naehe_im_netz,
)

pytestmark = pytest.mark.unit

UNTEN, OBEN = NAEHE_KOSINUS_SPANNE[2]
MITTE = uuid.UUID(int=0)


def _id(n: int) -> uuid.UUID:
    return uuid.UUID(int=n)


def _vektor(kosinus_zu_x: float):
    """Ein Einheitsvektor, dessen Kosinus zu (1, 0) genau kosinus_zu_x ist."""
    return [kosinus_zu_x, math.sqrt(max(0.0, 1 - kosinus_zu_x**2))]


X = [1.0, 0.0]


def naehe(a: NaeheKnoten, b: NaeheKnoten, kante=None):
    """
    Die Naehe zweier Knoten ueber den Weg, den der Dienst nimmt; ohne Kante ueber
    "aehnlich" (kein Zuschlag, gleich der Naehe eines Paars).
    """
    kanten, _ = naehe_im_netz([a, b], [(a.id, b.id, kante or "aehnlich")], mitte=MITTE)
    return kanten.get((a.id, b.id))


def test_gestreckt_bildet_die_spanne_auf_null_bis_eins_ab():
    assert gestreckt(UNTEN) == 0
    assert gestreckt(OBEN) == 1
    assert gestreckt(0.1) == 0
    assert gestreckt(0.999) == 1
    assert gestreckt((UNTEN + OBEN) / 2) == pytest.approx(0.5)


def test_gestreckt_je_paarart():
    # Aussage ("query: ") zu Beitrag ("passage: ") hat eine eigene, tiefere Spanne
    unten, oben = NAEHE_KOSINUS_SPANNE[1]
    assert gestreckt(unten, 1) == 0
    assert gestreckt(oben, 1) == 1
    a = NaeheKnoten(_id(1), X, frozenset())
    beitrag = NaeheKnoten(_id(2), _vektor(oben), frozenset(), aussage=False)
    aussage = NaeheKnoten(_id(3), _vektor(oben), frozenset())
    assert naehe(a, beitrag) == 1
    assert naehe(a, aussage) < 1


def test_jaccard_nur_wenn_beide_themen_haben():
    assert jaccard(frozenset({"klima"}), frozenset({"klima"})) == 1
    assert jaccard(frozenset({"klima", "verkehr"}), frozenset({"klima"})) == 0.5
    assert jaccard(frozenset({"klima"}), frozenset({"energie"})) == 0
    # Unbekannt ist nicht fern: ohne Themen faellt der Anteil weg
    assert jaccard(frozenset(), frozenset({"klima"})) is None


def test_naehe_mischt_kosinus_und_themen_nach_gewicht():
    a = NaeheKnoten(_id(1), X, frozenset({"klima"}))
    b = NaeheKnoten(_id(2), _vektor(OBEN), frozenset({"klima"}))
    c = NaeheKnoten(_id(3), _vektor(OBEN), frozenset({"energie"}))
    assert naehe(a, b) == pytest.approx(NAEHE_GEWICHT_KOSINUS + NAEHE_GEWICHT_THEMEN)
    assert naehe(a, c) == pytest.approx(NAEHE_GEWICHT_KOSINUS, abs=0.01)


def test_ohne_themen_zaehlt_der_kosinus_allein():
    a = NaeheKnoten(_id(1), X, frozenset())
    b = NaeheKnoten(_id(2), _vektor(OBEN), frozenset({"klima"}))
    assert naehe(a, b) == pytest.approx(1)


def test_ohne_vektor_zaehlen_die_themen_allein():
    a = NaeheKnoten(_id(1), None, frozenset({"klima"}))
    b = NaeheKnoten(_id(2), X, frozenset({"klima", "verkehr"}))
    assert naehe(a, b) == pytest.approx(0.5)


def test_direkte_verknuepfung_bekommt_zuschlag_bis_hoechstens_eins():
    a = NaeheKnoten(_id(1), X, frozenset())
    mittel = NaeheKnoten(_id(2), _vektor(UNTEN), frozenset())
    gleich = NaeheKnoten(_id(3), X, frozenset())
    assert naehe(a, mittel, "antwort") == pytest.approx(NAEHE_BONUS_DIREKT)
    assert naehe(a, mittel, "variante") == pytest.approx(NAEHE_BONUS_DIREKT)
    # aehnlich und thema sind keine direkte Verknuepfung
    assert naehe(a, mittel, "aehnlich") == pytest.approx(0)
    assert naehe(a, gleich, "antwort") == 1


def test_ohne_jeden_anhalt_gilt_die_grundnaehe_der_kante():
    a = NaeheKnoten(_id(1), None, frozenset())
    b = NaeheKnoten(_id(2), None, frozenset({"klima"}))
    assert naehe(a, b, "variante") == GRUNDNAEHE["variante"]
    assert naehe(a, b, "antwort") == GRUNDNAEHE["antwort"]
    # Ohne Kante und ohne Anhalt gibt es kein Paar
    _, paare = naehe_im_netz([a, b], [], mitte=MITTE)
    assert paare == []


def test_naehe_im_netz_gibt_jeder_kante_eine_naehe():
    m = NaeheKnoten(_id(1), X, frozenset({"klima"}))
    n = NaeheKnoten(_id(2), _vektor(0.84), frozenset({"klima"}))
    w = NaeheKnoten(_id(3), None, frozenset())
    kanten, _ = naehe_im_netz(
        [m, n, w], [(m.id, n.id, "aehnlich"), (n.id, w.id, "antwort")], mitte=m.id
    )
    assert 0 < kanten[(m.id, n.id)] < 1
    assert kanten[(n.id, w.id)] == GRUNDNAEHE["antwort"]


def test_starke_paare_nur_zwischen_nachbarn_ohne_kante_und_ab_der_schwelle():
    m = NaeheKnoten(_id(1), X, frozenset({"klima"}))
    a = NaeheKnoten(_id(2), X, frozenset({"klima"}))
    b = NaeheKnoten(_id(3), X, frozenset({"klima"}))
    fern = NaeheKnoten(_id(4), _vektor(0.5), frozenset({"energie"}))
    verbunden = NaeheKnoten(_id(5), X, frozenset({"klima"}))
    _, paare = naehe_im_netz(
        [m, a, b, fern, verbunden],
        [
            (m.id, a.id, "aehnlich"),
            (m.id, b.id, "aehnlich"),
            (m.id, fern.id, "thema"),
            (a.id, verbunden.id, "antwort"),
        ],
        mitte=m.id,
    )
    gefunden = {(p.a, p.b) for p in paare}
    assert (a.id, b.id) in gefunden
    # Die Mitte steht in keinem Paar, schon Verbundenes auch nicht, Fernes nicht
    assert all(m.id not in (p.a, p.b) for p in paare)
    assert (a.id, verbunden.id) not in gefunden
    assert all(fern.id not in (p.a, p.b) for p in paare)
    assert all(p.naehe >= NAEHE_PAAR_AB for p in paare)


def test_starke_paare_gedeckelt_und_stabil_geordnet():
    m = NaeheKnoten(_id(1), X, frozenset())
    viele = [NaeheKnoten(_id(10 + i), X, frozenset()) for i in range(12)]
    kanten = [(m.id, k.id, "aehnlich") for k in viele]
    _, paare = naehe_im_netz([m, *viele], kanten, mitte=m.id)
    _, nochmal = naehe_im_netz([m, *reversed(viele)], kanten, mitte=m.id)
    assert len(paare) == NAEHE_PAARE_HOECHSTENS
    assert paare == nochmal
    assert all(str(p.a) < str(p.b) for p in paare)


def test_abweichende_vektorlaenge_wirft_nur_sich_selbst_hinaus():
    kurz = NaeheKnoten(_id(1), [1.0], frozenset())
    a = NaeheKnoten(_id(2), X, frozenset())
    b = NaeheKnoten(_id(3), X, frozenset())
    _, paare = naehe_im_netz([kurz, a, b], [], mitte=MITTE)
    assert [(p.a, p.b) for p in paare] == [(a.id, b.id)]


def test_unbekannte_knoten_in_kanten_bleiben_ohne_naehe():
    m = NaeheKnoten(_id(1), X, frozenset())
    kanten, paare = naehe_im_netz([m], [(m.id, _id(99), "aehnlich")], mitte=m.id)
    assert kanten == {}
    assert paare == []
