"""
Update-Mail: Adressen erst beim Versand aus dem Realm lesen, nur bestaetigte Adressen
aktiver Konten (Jura-Akte 09.12.2026, Bedingung 3). Keycloak ist eine Attrappe hinter
httpx.MockTransport.
"""

import httpx
import pytest

from infrastructure.keycloak_konten import KeycloakKonten

pytestmark = pytest.mark.unit

BASIS = "https://login.example.org"

KONTEN = {
    "kim-1": {"email": "kim@example.org", "emailVerified": True, "enabled": True},
    "bo-2": {"email": "bo@example.org", "emailVerified": False, "enabled": True},
    "ali-3": {"email": "ali@example.org", "emailVerified": True, "enabled": False},
    "ohne-4": {"emailVerified": True, "enabled": True},
}


def _konten(anfragen):
    def keycloak(request: httpx.Request) -> httpx.Response:
        anfragen.append(request)
        pfad = request.url.path
        if pfad.endswith("/protocol/openid-connect/token"):
            return httpx.Response(200, json={"access_token": "tok"})
        kennung = pfad.rsplit("/", 1)[-1]
        if request.method == "GET" and kennung in KONTEN:
            return httpx.Response(200, json={"id": kennung, **KONTEN[kennung]})
        if kennung == "kaputt-5":
            return httpx.Response(500)
        return httpx.Response(404)

    return KeycloakKonten(
        basis_url=BASIS,
        realm="gutgesagt",
        client_id="gutgesagt-admin",
        client_secret="geheim",
        transport=httpx.MockTransport(keycloak),
    )


def test_nur_bestaetigte_adressen_aktiver_konten():
    anfragen = []
    adressen = _konten(anfragen).bestaetigte_adressen(
        ["kim-1", "bo-2", "ali-3", "ohne-4", "weg-9"]
    )
    assert adressen == {"kim-1": "kim@example.org"}
    # Ein Token fuer alle, je Kennung eine Abfrage, nie die Liste aller Konten
    pfade = [r.url.path for r in anfragen]
    assert pfade.count("/realms/gutgesagt/protocol/openid-connect/token") == 1
    assert "/admin/realms/gutgesagt/users" not in pfade
    assert "/admin/realms/gutgesagt/users/kim-1" in pfade


def test_kennung_wird_nicht_als_pfad_gelesen():
    anfragen = []
    assert _konten(anfragen).bestaetigte_adressen(["../../users?x=1"]) == {}
    assert all("users?" not in str(r.url) for r in anfragen)


def test_fehler_des_realms_wird_gemeldet():
    with pytest.raises(httpx.HTTPStatusError):
        _konten([]).bestaetigte_adressen(["kaputt-5"])


def test_email_bestaetigt():
    konten = _konten([])
    assert konten.email_bestaetigt("kim-1") is True
    assert konten.email_bestaetigt("bo-2") is False
    assert konten.email_bestaetigt("weg-9") is None


def test_leere_liste_fragt_nichts():
    anfragen = []
    assert _konten(anfragen).bestaetigte_adressen([]) == {}
    assert anfragen == []
