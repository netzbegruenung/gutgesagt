"""
Eigene Texte (GET /api/v1/konto/inhalte, POST .../loeschen) und dieselben Texte am
Loeschauftrag und Loeschantrag fuer Admins: Berechtigung, fehlende Bestaetigung.
"""

import uuid
from dataclasses import replace
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1 import loeschauftraege as api_modul
from api.v1.eigene_inhalte import router as eigene_router
from api.v1.loeschauftraege import (
    BLEIBT_AN_DER_PERSON,
    DURCHSICHT_FEHLT,
    router as auftrag_router,
)
from repositories import eigene_inhalte_repository as repository_modul
from repositories import loeschantrag_repository as antrag_modul
from repositories.loeschantrag_repository import Loeschantrag
from repositories.loeschauftrag_repository import Loeschauftrag, PostgresBericht
from services import eigene_inhalte_service as eigene_modul
from services import loeschauftrag_service as auftrag_modul
from services.eigene_inhalte_service import LOESCH_FASSUNG
from services.loeschauftrag_service import (
    AnonymisierteBeitraege,
    LoeschauftragService,
)
from tests.unit.services.eigene_inhalte_helfer import (
    FREMDER_KOMMENTAR,
    JETZT,
    KOMMENTAR,
    PERSON,
    Aufbau,
    nr,
    punkt,
)

pytestmark = [pytest.mark.unit, pytest.mark.api]

EIGENE = "/api/v1/konto/inhalte"
ADMIN_BASIS = "/api/v1/moderation/loeschauftraege"
ICH = {"X-User": PERSON}
ADMIN = {"X-User": "admin-1", "X-Is-Admin": "true"}
AUFTRAG = uuid.UUID(nr(50))
ANTRAG = uuid.UUID(nr(51))
NEU = nr(93)


@pytest.fixture
def aufbau(test_embeddings_manager, monkeypatch):
    aufbau = Aufbau(test_embeddings_manager)
    monkeypatch.setattr(eigene_modul, "_service", aufbau.dienst)
    monkeypatch.setattr(repository_modul, "_repository", aufbau.repository)

    auftrag = Loeschauftrag(
        id=AUFTRAG,
        user_id=PERSON,
        angelegt_am=JETZT - timedelta(days=1),
        frist=JETZT + timedelta(days=6),
        erledigt_am=None,
        widerrufen_am=JETZT - timedelta(days=1),
    )
    auftraege = MagicMock()
    auftraege.offene.return_value = [auftrag]
    auftraege.laden.side_effect = lambda i: auftrag if i == AUFTRAG else None
    auftraege.ausfuehren.return_value = PostgresBericht(einwuerfe=0, saetze=0)
    aufbau.auftraege = auftraege
    monkeypatch.setattr(
        auftrag_modul,
        "_service",
        LoeschauftragService(auftraege, lambda *a: AnonymisierteBeitraege(0)),
    )
    antraege = MagicMock()
    antraege.offene.return_value = [
        Loeschantrag(ANTRAG, PERSON, JETZT, JETZT + timedelta(days=30))
    ]
    antraege.erledigen.return_value = True
    aufbau.antraege = antraege
    monkeypatch.setattr(antrag_modul, "_repository", antraege)
    monkeypatch.setattr(api_modul, "_anzeigenamen", lambda kennungen: {})
    return aufbau


@pytest.fixture
def client(aufbau):
    app = FastAPI()
    app.include_router(eigene_router, prefix="/api/v1/konto")
    app.include_router(auftrag_router, prefix=ADMIN_BASIS)
    return TestClient(app, raise_server_exceptions=False)


def _anfrage(client, auswahl=(), haken=True, anlass="widerruf", **mehr):
    stand = client.get(EIGENE, headers=ICH).json()["stand"]
    return {
        "anlass": anlass,
        "stand": stand,
        "fassung": LOESCH_FASSUNG,
        "auswahl": [{"art": a, "id": i} for a, i in auswahl],
        "rest_bestaetigt": haken,
        **mehr,
    }


@pytest.mark.parametrize("kopf", [{}, {"X-User": "anonymous"}])
def test_ohne_anmeldung_401(client, kopf):
    assert client.get(EIGENE, headers=kopf).status_code == 401
    anfrage = {"anlass": "widerruf", "stand": "x", "fassung": LOESCH_FASSUNG}
    assert (
        client.post(f"{EIGENE}/loeschen", json=anfrage, headers=kopf).status_code == 401
    )


def test_liste_nur_die_eigenen(client):
    eintraege = client.get(EIGENE, headers=ICH).json()["eintraege"]

    assert KOMMENTAR in {e["id"] for e in eintraege}
    assert FREMDER_KOMMENTAR not in {e["id"] for e in eintraege}


def test_fremde_id_403_und_nichts_geloescht(client, aufbau):
    anfrage = _anfrage(client, [("beitrag", KOMMENTAR), ("beitrag", FREMDER_KOMMENTAR)])

    antwort = client.post(f"{EIGENE}/loeschen", json=anfrage, headers=ICH)

    assert antwort.status_code == 403
    assert {KOMMENTAR, FREMDER_KOMMENTAR} <= aufbau.daten().keys()


@pytest.mark.parametrize(
    "aenderung, status",
    [
        ({"rest_bestaetigt": False}, 422),
        ({"stand": "alt"}, 409),
        ({"fassung": "2000-01-01"}, 409),
    ],
)
def test_ohne_haekchen_stand_oder_fassung_abgelehnt(client, aufbau, aenderung, status):
    anfrage = {**_anfrage(client, [("beitrag", KOMMENTAR)]), **aenderung}

    antwort = client.post(f"{EIGENE}/loeschen", json=anfrage, headers=ICH)

    assert antwort.status_code == status
    assert KOMMENTAR in aufbau.daten()


def test_loeschen_und_bestaetigen(client, aufbau):
    antwort = client.post(
        f"{EIGENE}/loeschen",
        json=_anfrage(client, [("beitrag", KOMMENTAR)]),
        headers=ICH,
    )

    assert antwort.json() == {
        "geloescht": 1,
        "fehlgeschlagen": [],
        "bestaetigt": True,
    }
    assert KOMMENTAR not in aufbau.daten()


@pytest.mark.parametrize(
    "pfad",
    [
        f"/{AUFTRAG}/inhalte",
        f"/antraege/{ANTRAG}/inhalte",
    ],
)
def test_texte_am_auftrag_nur_fuer_admins(client, aufbau, pfad):
    assert client.get(ADMIN_BASIS + pfad, headers=ICH).status_code == 403
    assert client.get(ADMIN_BASIS + pfad).status_code == 401
    eintraege = client.get(ADMIN_BASIS + pfad, headers=ADMIN).json()["eintraege"]
    assert KOMMENTAR in {e["id"] for e in eintraege}

    fremd = {"art": "beitrag", "id": FREMDER_KOMMENTAR}
    ziel = f"{ADMIN_BASIS}{pfad}/loeschen"
    assert client.post(ziel, json=fremd, headers=ADMIN).status_code == 403
    eigen = {"art": "beitrag", "id": KOMMENTAR}
    assert client.post(ziel, json=eigen, headers=ICH).status_code == 403
    assert client.post(ziel, json=eigen, headers=ADMIN).status_code == 204
    assert KOMMENTAR not in aufbau.daten()
    assert FREMDER_KOMMENTAR in aufbau.daten()


def _auftrag_aus_liste(client):
    return client.get(ADMIN_BASIS, headers=ADMIN).json()["auftraege"][0]


def test_ohne_bestaetigung_erst_durchsehen(client, aufbau):
    assert _auftrag_aus_liste(client)["bestaetigt_am"] is None

    antwort = client.post(f"{ADMIN_BASIS}/{AUFTRAG}/ausfuehren", headers=ADMIN)

    assert antwort.status_code == 409
    assert antwort.json()["detail"] == DURCHSICHT_FEHLT
    aufbau.auftraege.ausfuehren.assert_not_called()


def test_durchgesehen_fuehrt_aus_und_vermerkt_ohne_person(client, aufbau):
    client.post(
        f"{ADMIN_BASIS}/{AUFTRAG}/inhalte/loeschen",
        json={"art": "beitrag", "id": KOMMENTAR},
        headers=ADMIN,
    )

    antwort = client.post(
        f"{ADMIN_BASIS}/{AUFTRAG}/ausfuehren",
        json={"durchgesehen": True},
        headers=ADMIN,
    )

    assert antwort.status_code == 200
    assert aufbau.repository.vermerke == [("widerruf", "durchgesehen", 1)]


def test_mit_bestaetigung_ohne_durchsicht(client, aufbau, monkeypatch):
    client.post(
        f"{EIGENE}/loeschen",
        json=_anfrage(client, [("beitrag", KOMMENTAR)]),
        headers=ICH,
    )

    auftrag = _auftrag_aus_liste(client)
    assert auftrag["bestaetigt_am"] is not None
    assert (auftrag["neu_seit_bestaetigung"], auftrag["geloescht"]) == (0, 1)
    antwort = client.post(f"{ADMIN_BASIS}/{AUFTRAG}/ausfuehren", headers=ADMIN)
    assert antwort.status_code == 200
    assert aufbau.repository.vermerke == [("widerruf", "bestaetigt", 1)]


def test_antrag_ohne_bestaetigung_nur_durchgesehen(client, aufbau):
    ziel = f"{ADMIN_BASIS}/antraege/{ANTRAG}/erledigt"

    assert client.post(ziel, headers=ADMIN).status_code == 409
    aufbau.antraege.erledigen.assert_not_called()
    antwort = client.post(ziel, json={"durchgesehen": True}, headers=ADMIN)
    assert antwort.status_code == 204


def test_bestaetigung_widerruf_gilt_nicht_fuer_den_antrag(client):
    client.post(f"{EIGENE}/loeschen", json=_anfrage(client), headers=ICH)

    antrag = client.get(ADMIN_BASIS, headers=ADMIN).json()["loeschantraege"][0]

    assert antrag["bestaetigt_am"] is None


def test_bestaetigung_lange_vor_dem_antrag_gilt_nicht(client, aufbau):
    client.post(
        f"{EIGENE}/loeschen", json=_anfrage(client, anlass="konto"), headers=ICH
    )
    antrag = client.get(ADMIN_BASIS, headers=ADMIN).json()["loeschantraege"][0]
    assert antrag["bestaetigt_am"] is not None

    spaeter = datetime.now(timezone.utc) + timedelta(days=200)
    aufbau.antraege.offene.return_value = [
        Loeschantrag(ANTRAG, PERSON, spaeter, spaeter + timedelta(days=30))
    ]
    antrag = client.get(ADMIN_BASIS, headers=ADMIN).json()["loeschantraege"][0]
    assert antrag["bestaetigt_am"] is None


def test_zweiter_widerruf_zaehlt_die_geloeschten_des_ersten_nicht_erneut(
    client, aufbau
):
    client.post(
        f"{EIGENE}/loeschen",
        json=_anfrage(client, [("beitrag", KOMMENTAR)]),
        headers=ICH,
    )
    client.post(f"{ADMIN_BASIS}/{AUFTRAG}/ausfuehren", headers=ADMIN)
    # Neu eingewilligt, erneut widerrufen, Auswahl uebersprungen
    widerruf = datetime.now(timezone.utc) + timedelta(hours=1)
    auftrag = replace(aufbau.auftraege.offene.return_value[0], widerrufen_am=widerruf)
    aufbau.auftraege.offene.return_value = [auftrag]
    aufbau.auftraege.laden.side_effect = lambda i: auftrag

    assert _auftrag_aus_liste(client)["geloescht"] == 0
    client.post(
        f"{ADMIN_BASIS}/{AUFTRAG}/ausfuehren",
        json={"durchgesehen": True},
        headers=ADMIN,
    )
    assert aufbau.repository.vermerke == [
        ("widerruf", "bestaetigt", 1),
        ("widerruf", "durchgesehen", 0),
    ]


def test_admin_loescht_nichts_von_nach_der_neuen_einwilligung(client, aufbau):
    punkt(
        aufbau.speicher,
        "commentary",
        NEU,
        title="Neu",
        text="Nach der neuen Einwilligung",
        created=(JETZT + timedelta(days=1)).isoformat(),
    )
    auftrag = replace(aufbau.auftraege.offene.return_value[0], obergrenze=JETZT)
    aufbau.auftraege.laden.side_effect = lambda i: auftrag
    ziel = f"{ADMIN_BASIS}/{AUFTRAG}/inhalte/loeschen"

    antwort = client.post(ziel, json={"art": "beitrag", "id": NEU}, headers=ADMIN)

    assert (antwort.status_code, antwort.json()["detail"]) == (
        409,
        BLEIBT_AN_DER_PERSON,
    )
    assert NEU in aufbau.daten()
    frueher = {"art": "beitrag", "id": KOMMENTAR}
    assert client.post(ziel, json=frueher, headers=ADMIN).status_code == 204
    assert KOMMENTAR not in aufbau.daten()
