"""
Eigene Texte beim Loeschablauf: Vollstaendigkeit je Art, Loeschen je Art, nur eigene,
Merkliste anderer bleibt, Bestaetigung und "Durchsicht noetig".
"""

import json
import typing
import uuid
from datetime import timedelta

import pytest

from domain.content_registry import REGISTRY
from domain.models.meldung import MelderAdresse
from domain.models.reference import ReferenceDbEntry
from domain.models.statement import StatementDbEntry
from services.anzeigename_service import EHEMALIGE_PERSON_KENNUNG
from services.meldung_mitteilen import Entscheidung
from services.eigene_inhalte_service import (
    FELDER,
    LOESCH_FASSUNG,
    OHNE_TEXT,
    FremderInhalt,
    RestNichtBestaetigt,
    StandGeaendert,
    stand_von,
)
from tests.unit.services.eigene_inhalte_helfer import (
    ANDERE,
    AUSSAGE,
    BILD,
    EINREICHUNG,
    EINWURF,
    FREMDE_AUSSAGE,
    FREMDER_KOMMENTAR,
    FREMDER_SATZ,
    HERKUNFT,
    HINTERGRUND,
    JETZT,
    KOMMENTAR,
    PERSON,
    POST,
    SATZ,
    UEBUNG,
    Aufbau,
    nr,
    punkt,
)

pytestmark = [pytest.mark.unit, pytest.mark.asyncio]

WAEHLBARE = [
    ("beitrag", KOMMENTAR),
    ("beitrag", HINTERGRUND),
    ("beitrag", POST),
    ("beitrag", BILD),
    ("aussage", AUSSAGE),
    ("herkunft", HERKUNFT),
    ("satz", SATZ),
    ("uebung", UEBUNG),
]


@pytest.fixture
def aufbau(test_embeddings_manager):
    return Aufbau(test_embeddings_manager)


async def _je_id(aufbau):
    return {e.id: e for e in await aufbau.dienst.liste(PERSON)}


def _texte(eintrag):
    return " | ".join(f.text for f in eintrag.felder)


async def test_liste_enthaelt_jede_art_auch_gesperrt_und_geloescht(aufbau):
    eintraege = await aufbau.dienst.liste(PERSON)

    assert sorted(e.schluessel for e in eintraege if e.waehlbar) == sorted(WAEHLBARE)
    assert {e.schluessel for e in eintraege if not e.waehlbar} == {
        ("einwurf", EINWURF),
        ("einreichung", EINREICHUNG),
    }
    je_id = {e.id: e for e in eintraege}
    assert je_id[HINTERGRUND].zustand == "gesperrt"
    assert je_id[POST].zustand == "geloescht"


@pytest.mark.parametrize(
    "kennung, erwartet",
    [
        (
            KOMMENTAR,
            [
                "Titel Kommentar",
                "Mittel",
                "Kurz",
                "Lang",
                "meine Notiz",
                "https://example.org/quelle",
            ],
        ),
        (HINTERGRUND, ["Titel Hintergrund", "Hintergrundtext"]),
        (
            POST,
            [
                "Posttext",
                "@ich",
                "mastodon",
                "https://example.org/1",
                "Punkt eins",
                "Vorlage",
            ],
        ),
        (BILD, ["Titel Bild", "Unterschrift", "https://example.org/bild.png"]),
        (AUSSAGE, ["Meine Aussage"]),
        (HERKUNFT, ["Notiz an der Herkunft", "https://example.org/quelle"]),
        (SATZ, ["Mein Satz am fremden Einwurf"]),
        (UEBUNG, ["Aussage der Übung", "Antwort A", "Meine Regel"]),
    ],
)
async def test_liste_zeigt_den_vollen_wortlaut(aufbau, kennung, erwartet):
    eintrag = (await _je_id(aufbau))[kennung]
    for text in erwartet:
        assert text in _texte(eintrag)


async def test_lange_texte_werden_nicht_gekuerzt(aufbau):
    lang = "sehr lang " * 2000
    punkt(aufbau.speicher, "commentary", nr(90), title="T", text=lang)

    assert lang in _texte((await _je_id(aufbau))[nr(90)])


async def test_liste_nennt_antworten_anderer_und_fremde_nutzung_der_herkunft(aufbau):
    je_id = await _je_id(aufbau)

    assert "1 Antwort anderer bleibt stehen" in je_id[AUSSAGE].hinweis
    assert "1 Beitrag anderer" in je_id[HERKUNFT].hinweis


@pytest.mark.parametrize(
    "modell",
    [spec.db_entry_model for spec in REGISTRY.values()]
    + [StatementDbEntry, ReferenceDbEntry],
    ids=lambda m: m.__name__,
)
async def test_jedes_textfeld_steht_in_der_liste(modell):
    """Ein neues Textfeld an einem Typ fehlte sonst still in der Liste."""

    def ist_text(typ):
        if typ is str:
            return True
        return any(ist_text(a) for a in typing.get_args(typ))

    felder = {n for n, f in modell.model_fields.items() if ist_text(f.annotation)}

    assert felder - {f for f, _ in FELDER} - OHNE_TEXT == set()


@pytest.mark.parametrize("schluessel", WAEHLBARE, ids=lambda s: s[0])
async def test_loeschen_je_art(aufbau, schluessel):
    ergebnis = await aufbau.dienst.loeschen(PERSON, [schluessel])

    assert (ergebnis.geloescht, ergebnis.fehlgeschlagen) == (1, [])
    assert schluessel[1] not in await _je_id(aufbau)
    # Alles andere bleibt
    uebrig = {e.schluessel for e in await aufbau.dienst.liste(PERSON) if e.waehlbar}
    assert uebrig == set(WAEHLBARE) - {schluessel}


async def test_herkunft_anderer_bleibt_mit_deren_notiz(aufbau):
    vorher = dict(aufbau.daten()[FREMDER_KOMMENTAR])

    ergebnis = await aufbau.dienst.loeschen(PERSON, [("herkunft", HERKUNFT)])

    assert ergebnis.geloescht == 1
    assert aufbau.daten()[FREMDER_KOMMENTAR]["references"] == vorher["references"]
    quelle = aufbau.daten()[HERKUNFT]
    assert quelle["original_author"] == EHEMALIGE_PERSON_KENNUNG
    assert quelle["text"] == quelle["reference_string"]
    assert json.loads(aufbau.daten()[KOMMENTAR]["references"]) == []
    assert ("herkunft", HERKUNFT) not in [
        e.schluessel for e in await aufbau.dienst.liste(PERSON)
    ]


@pytest.mark.parametrize("als_json", [False, True], ids=["liste", "json-altbestand"])
async def test_geteilte_herkunft_traegt_die_kennung_nirgends_mehr(aufbau, als_json):
    wann = "2026-12-02T10:00:00+00:00"
    listen = {
        "authors": [{"name": PERSON}, {"name": ANDERE}],
        "edit_history": [
            {"editor": PERSON, "timestamp": wann},
            {"editor": ANDERE, "timestamp": wann},
        ],
    }
    if als_json:
        listen = {feld: json.dumps(wert) for feld, wert in listen.items()}
    aufbau.speicher._data[HERKUNFT].update(listen, last_modified_by=ANDERE)
    notiz = aufbau.daten()[FREMDER_KOMMENTAR]["references"]

    await aufbau.dienst.loeschen(PERSON, [("herkunft", HERKUNFT)])

    quelle = aufbau.daten()[HERKUNFT]
    assert [a["name"] for a in quelle["authors"]] == [
        EHEMALIGE_PERSON_KENNUNG,
        ANDERE,
    ]
    assert [e["editor"] for e in quelle["edit_history"]] == [
        EHEMALIGE_PERSON_KENNUNG,
        ANDERE,
    ]
    assert quelle["original_author"] == EHEMALIGE_PERSON_KENNUNG
    # Fremde Kennungen und die Notiz der anderen Person bleiben
    assert quelle["last_modified_by"] == ANDERE
    assert aufbau.daten()[FREMDER_KOMMENTAR]["references"] == notiz
    assert aufbau.speicher.vektor_texte[HERKUNFT] == quelle["reference_string"]


async def test_herkunft_ohne_andere_ist_ganz_weg(aufbau):
    await aufbau.speicher.delete_by_id(FREMDER_KOMMENTAR)

    await aufbau.dienst.loeschen(PERSON, [("herkunft", HERKUNFT)])

    assert HERKUNFT not in aufbau.daten()


async def test_geloeschte_herkunft_entwertet_die_bestaetigung_nicht(aufbau):
    await _bestaetigen(aufbau, [("herkunft", HERKUNFT)])

    assert (await aufbau.dienst.pruefstand(PERSON, "widerruf")).gilt


async def test_aussage_loeschen_laesst_fremde_antworten_stehen(aufbau):
    await aufbau.dienst.loeschen(PERSON, [("aussage", AUSSAGE)])

    assert FREMDER_KOMMENTAR in aufbau.daten()
    assert ("aussage", AUSSAGE) in aufbau.repository.reste


async def test_geloeschter_beitrag_verschwindet_aus_fremden_aussagen(aufbau):
    await aufbau.dienst.loeschen(PERSON, [("beitrag", KOMMENTAR)])

    assert json.loads(aufbau.daten()[FREMDE_AUSSAGE]["replysuggestions"]) == []


async def test_merkliste_anderer_behaelt_den_eintrag_als_platzhalter(aufbau):
    await aufbau.dienst.loeschen(PERSON, [("beitrag", KOMMENTAR)])

    aufbau.merkliste.loeschen_fuer_beitrag.assert_not_called()


@pytest.mark.parametrize(
    "schluessel", [("beitrag", KOMMENTAR), ("aussage", AUSSAGE)], ids=lambda s: s[0]
)
async def test_mail_an_meldende_nennt_den_geloeschten_text_nicht(aufbau, schluessel):
    def offene_meldung(**angaben):
        angaben["melder_adressen"].append(
            MelderAdresse(uuid.UUID(schluessel[1]), "melder@example.org")
        )
        return 1

    aufbau.meldungen.update_reports_by_content_id.side_effect = offene_meldung

    await aufbau.dienst.loeschen(PERSON, [schluessel])

    aufbau.mitteilung.entscheidung_mitteilen.assert_called_once_with(
        "melder@example.org", Entscheidung.NICHT_MEHR_DA, None, None
    )


@pytest.mark.parametrize(
    "fremd",
    [
        ("beitrag", FREMDER_KOMMENTAR),
        ("aussage", FREMDE_AUSSAGE),
        ("herkunft", FREMDER_KOMMENTAR),
        ("satz", FREMDER_SATZ),
        ("beitrag", "keine-id"),
    ],
)
async def test_fremde_id_wird_abgelehnt_und_nichts_geloescht(aufbau, fremd):
    vorher = aufbau.daten()

    with pytest.raises(FremderInhalt):
        await aufbau.dienst.loeschen(PERSON, [("beitrag", KOMMENTAR), fremd])

    assert aufbau.daten().keys() == vorher.keys()
    assert FREMDER_SATZ in aufbau.repository.satz_liste


async def test_fremde_uebung_wird_abgelehnt(aufbau):
    with pytest.raises(FremderInhalt):
        await aufbau.dienst.loeschen(ANDERE, [("uebung", UEBUNG)])

    assert UEBUNG in aufbau.einreichungen.zeilen


async def test_zweiter_versuch_nach_fehler_raeumt_fertig_auf(aufbau):
    echt = aufbau.moderation.moderation_repo.entfernen
    aufbau.moderation.moderation_repo.entfernen = _scheitert

    ergebnis = await aufbau.dienst.loeschen(PERSON, [("beitrag", KOMMENTAR)])
    assert ergebnis.fehlgeschlagen == [("beitrag", KOMMENTAR)]
    assert KOMMENTAR in await _je_id(aufbau)

    aufbau.moderation.moderation_repo.entfernen = echt
    ergebnis = await aufbau.dienst.loeschen(
        PERSON, [("beitrag", KOMMENTAR), ("beitrag", nr(99))]
    )
    assert (ergebnis.geloescht, ergebnis.fehlgeschlagen) == (1, [])


async def _scheitert(_):
    raise RuntimeError("Qdrant weg")


async def _bestaetigen(aufbau, auswahl, haken=True, anlass="widerruf"):
    stand = stand_von(await aufbau.dienst.liste(PERSON))
    return await aufbau.dienst.bestaetigen(PERSON, anlass, stand, auswahl, haken)


async def test_bestaetigen_loescht_und_vermerkt(aufbau):
    ergebnis = await _bestaetigen(aufbau, [("beitrag", KOMMENTAR)])

    assert ergebnis.bestaetigt
    zeile = aufbau.repository.bestaetigungen[(PERSON, "widerruf")]
    assert (zeile.fassung, zeile.geloescht, zeile.behalten) == (
        LOESCH_FASSUNG,
        1,
        len(WAEHLBARE) - 1,
    )
    pruef = await aufbau.dienst.pruefstand(PERSON, "widerruf")
    assert pruef.gilt and pruef.geloescht == 1


async def test_ohne_haekchen_wird_nichts_geloescht(aufbau):
    with pytest.raises(RestNichtBestaetigt):
        await _bestaetigen(aufbau, [("beitrag", KOMMENTAR)], haken=False)

    assert KOMMENTAR in aufbau.daten()
    assert not (await aufbau.dienst.pruefstand(PERSON, "widerruf")).gilt


async def test_alles_loeschen_braucht_kein_haekchen(aufbau):
    ergebnis = await _bestaetigen(aufbau, WAEHLBARE, haken=False)

    assert ergebnis.bestaetigt and ergebnis.geloescht == len(WAEHLBARE)


async def test_veralteter_stand_wird_abgelehnt(aufbau):
    stand = stand_von(await aufbau.dienst.liste(PERSON))
    punkt(aufbau.speicher, "commentary", nr(91), title="neu", text="neu")

    with pytest.raises(StandGeaendert):
        await aufbau.dienst.bestaetigen(PERSON, "widerruf", stand, [], True)


async def test_ohne_bestaetigung_ist_durchsicht_noetig(aufbau):
    pruef = await aufbau.dienst.pruefstand(PERSON, "widerruf")

    assert pruef.bestaetigt_am is None and not pruef.gilt


async def test_teilweise_gescheitert_gilt_nicht_als_bestaetigt(aufbau):
    aufbau.moderation.moderation_repo.entfernen = _scheitert

    ergebnis = await _bestaetigen(aufbau, [("beitrag", KOMMENTAR)])

    assert not ergebnis.bestaetigt
    assert not (await aufbau.dienst.pruefstand(PERSON, "widerruf")).gilt


async def test_text_nach_der_bestaetigung_gilt_nicht_als_bestaetigt(aufbau):
    await _bestaetigen(aufbau, [])
    punkt(
        aufbau.speicher,
        "commentary",
        nr(92),
        title="neu",
        text="neu",
        created="2027-01-05T10:00:00+00:00",
    )

    pruef = await aufbau.dienst.pruefstand(PERSON, "widerruf")
    assert (pruef.neu, pruef.gilt) == (1, False)
    # Ab der neuen Einwilligung bleibt er ohnehin an der Person
    pruef = await aufbau.dienst.pruefstand(PERSON, "widerruf", vor=JETZT)
    assert pruef.gilt


async def test_bestaetigung_von_vor_dem_widerruf_gilt_nicht(aufbau):
    await _bestaetigen(aufbau, [])
    am = aufbau.repository.bestaetigungen[(PERSON, "widerruf")].bestaetigt_am

    pruef = await aufbau.dienst.pruefstand(
        PERSON, "widerruf", seit=am + timedelta(seconds=1)
    )
    assert not pruef.gilt


async def test_ohne_texte_ist_die_liste_leer(aufbau):
    assert await aufbau.dienst.liste("niemand") == []
