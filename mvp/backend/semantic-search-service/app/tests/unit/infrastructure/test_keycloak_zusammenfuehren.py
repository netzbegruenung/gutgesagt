"""
Konten zusammenfuehren, Teil Realm (infrastructure/keycloak_konten.py): Konto per
Adresse oder Kennung finden, Verknuepfungen mit Identity Providern umziehen, die Quelle
stilllegen. Keycloak ist eine Attrappe hinter httpx.MockTransport, mit Konten und
Verknuepfungen im Speicher.
"""

import json

import httpx
import pytest

from domain.interfaces.konten_im_realm import KontoImRealm
from infrastructure.keycloak_konten import KeycloakKonten

pytestmark = pytest.mark.unit

BASIS = "https://login.example.org"
ADMIN = "/admin/realms/gutgesagt/users"


class Realm:
    def __init__(self):
        self.konten = {
            "ziel-1": {"email": "privat@example.org", "enabled": True},
            "quelle-2": {"email": "verein@example.org", "enabled": True},
            "ziel-3": {"email": "dritte@example.org", "enabled": True},
        }
        self.verknuepft = {
            "ziel-1": [],
            "quelle-2": [
                {
                    "identityProvider": "netzbegruenung",
                    "userId": "nb-alt",
                    "userName": "verein@example.org",
                }
            ],
            "ziel-3": [
                {
                    "identityProvider": "netzbegruenung",
                    "userId": "nb-andere",
                    "userName": "dritte@example.org",
                }
            ],
        }
        self.anfragen = []
        self.post_scheitert = False
        self.abgemeldet = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.anfragen.append(request)
        pfad = request.url.path
        if pfad.endswith("/protocol/openid-connect/token"):
            return httpx.Response(200, json={"access_token": "tok"})
        assert pfad.startswith(ADMIN)
        teile = pfad[len(ADMIN) :].strip("/").split("/")
        if teile == [""]:
            adresse = request.url.params.get("email", "").lower()
            return httpx.Response(
                200,
                json=[
                    {"id": k, "email": v["email"]}
                    for k, v in self.konten.items()
                    if v["email"] == adresse
                ],
            )
        kennung = teile[0]
        if kennung not in self.konten:
            return httpx.Response(404)
        if len(teile) == 1 and request.method == "GET":
            return httpx.Response(200, json={"id": kennung, **self.konten[kennung]})
        if len(teile) == 1 and request.method == "PUT":
            self.konten[kennung].update(json.loads(request.content))
            return httpx.Response(204)
        if teile[1:] == ["logout"]:
            self.abgemeldet.append(kennung)
            return httpx.Response(204)
        if teile[1] == "federated-identity":
            if len(teile) == 2:
                return httpx.Response(200, json=self.verknuepft[kennung])
            alias = teile[2]
            if request.method == "DELETE":
                self.verknuepft[kennung] = [
                    v
                    for v in self.verknuepft[kennung]
                    if v["identityProvider"] != alias
                ]
                return httpx.Response(204)
            if request.method == "POST":
                if self.post_scheitert and kennung.startswith("ziel"):
                    return httpx.Response(500)
                self.verknuepft[kennung].append(json.loads(request.content))
                return httpx.Response(204)
        return httpx.Response(400)


@pytest.fixture
def realm():
    return Realm()


@pytest.fixture
def konten(realm):
    return KeycloakKonten(
        basis_url=BASIS,
        realm="gutgesagt",
        client_id="gutgesagt-admin",
        client_secret="geheim",
        transport=httpx.MockTransport(realm),
    )


class TestKontoFinden:
    def test_per_adresse_ohne_gross_und_klein(self, konten):
        assert konten.konto_finden(" Verein@Example.org ") == KontoImRealm(
            kennung="quelle-2",
            email="verein@example.org",
            aktiv=True,
            identity_provider=("netzbegruenung",),
        )

    def test_per_kennung(self, konten):
        konto = konten.konto_finden("ziel-1")
        assert konto.kennung == "ziel-1"
        assert konto.identity_provider == ()

    def test_unbekannt_ist_none(self, konten):
        assert konten.konto_finden("niemand@example.org") is None
        assert konten.konto_finden("weg-9") is None

    def test_kennung_wird_nicht_als_pfad_gelesen(self, konten, realm):
        assert konten.konto_finden("../../clients") is None
        assert all("clients" not in r.url.path for r in realm.anfragen)


class TestVerknuepfungenUmziehen:
    def test_zieht_ans_ziel_um(self, konten, realm):
        assert konten.verknuepfungen_umziehen("quelle-2", "ziel-1") == [
            "netzbegruenung"
        ]
        assert realm.verknuepft["quelle-2"] == []
        assert realm.verknuepft["ziel-1"] == [
            {
                "identityProvider": "netzbegruenung",
                "userId": "nb-alt",
                "userName": "verein@example.org",
            }
        ]

    def test_ziel_mit_demselben_provider_behaelt_seine(self, konten, realm):
        assert konten.verknuepfungen_umziehen("quelle-2", "ziel-3") == []
        assert realm.verknuepft["quelle-2"][0]["userId"] == "nb-alt"
        assert realm.verknuepft["ziel-3"][0]["userId"] == "nb-andere"

    def test_scheitert_das_anlegen_kommt_sie_zurueck(self, konten, realm):
        realm.post_scheitert = True
        with pytest.raises(httpx.HTTPStatusError):
            konten.verknuepfungen_umziehen("quelle-2", "ziel-1")
        assert realm.verknuepft["quelle-2"][0]["userId"] == "nb-alt"
        assert realm.verknuepft["ziel-1"] == []


class TestStilllegen:
    def test_deaktiviert_und_meldet_ab(self, konten, realm):
        konten.konto_stilllegen("quelle-2")

        assert realm.konten["quelle-2"]["enabled"] is False
        # Nur enabled geht hinaus; die Adresse bleibt am Konto
        put = [r for r in realm.anfragen if r.method == "PUT"]
        assert json.loads(put[0].content) == {"enabled": False}
        assert realm.konten["quelle-2"]["email"] == "verein@example.org"
        assert realm.abgemeldet == ["quelle-2"]

    def test_ungueltige_kennung(self, konten):
        with pytest.raises(ValueError):
            konten.konto_stilllegen("../x")
