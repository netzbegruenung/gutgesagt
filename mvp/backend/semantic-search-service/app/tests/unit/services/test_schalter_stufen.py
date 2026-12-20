"""
Anteils-Schalter (#1097, #1098): Stufen aus, intern, 50/50, an je Schalter, die
intern-Liste, die Widerspruchsliste (Art. 21), die Gruppe je Konto aus Kennung und Salz, die Person der Anfrage
(PERSON_JETZT, middleware/schalter_person.py) und die Ausgabe je Person in
GET /api/v1/funktionen sowie die Admin-API der Stufen und der beiden Listen.
"""

import asyncio
from datetime import date, datetime, timedelta, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1.funktionen import router as funktionen_router
from api.v1.schalter import router as schalter_router
from core.config import Settings
from dependencies import get_settings
from middleware.schalter_person import SchalterPersonMiddleware, person_aus_scope
from services.schalter_service import (
    AN,
    AUS,
    BISHER,
    HAELFTE,
    INTERN,
    NEU,
    NIEMAND,
    PERSON_JETZT,
    ObergrenzeAus,
    Person,
    SchalterService,
    Stufenwert,
    UnbekannteStufe,
    heute_berlin,
    in_neuer_gruppe,
    schalter_service_setzen,
    schalter_wirksam,
    stufe_wirkt,
    vergleichsgruppe,
)

pytestmark = pytest.mark.unit

AN_GRENZE = Settings(blockieren_aktiv=True, team_duelle_aktiv=True)
ADMIN = Person("admin-1", admin=True)
LISTE = Person("liste-1")
FREMD = Person("fremd-1")
ADMIN_KOEPFE = {"X-User": "admin-1", "X-Is-Admin": "true"}


class Liste:
    """intern-Liste und Widerspruchsliste im Speicher, wie das Repository."""

    def __init__(self, *kennungen, widerspruch=()):
        self.eintraege = {
            k: datetime(2026, 12, 19, tzinfo=timezone.utc) for k in kennungen
        }
        self.widersprueche = {k: date(2026, 12, 19) for k in widerspruch}
        self.gelesen = 0
        self.widerspruch_gelesen = 0

    def widerspruch_kennungen(self):
        self.widerspruch_gelesen += 1
        return frozenset(self.widersprueche)

    def widerspruch_liste(self):
        return sorted(self.widersprueche.items(), key=lambda e: (e[1], e[0]))

    def widerspruch_eintragen(self, kennung, eingegangen_am, admin):
        neu = kennung not in self.widersprueche
        self.widersprueche.setdefault(kennung, eingegangen_am)
        return neu

    def widerspruch_austragen(self, kennung):
        return self.widersprueche.pop(kennung, None) is not None

    def intern_kennungen(self):
        self.gelesen += 1
        return frozenset(self.eintraege)

    def intern_liste(self):
        return sorted(self.eintraege.items())

    def intern_eintragen(self, kennung, admin):
        neu = kennung not in self.eintraege
        self.eintraege.setdefault(kennung, datetime(2026, 12, 19, tzinfo=timezone.utc))
        return neu

    def intern_austragen(self, kennung):
        return self.eintraege.pop(kennung, None) is not None


def _dienst(werte, liste=None):
    verlauf = []

    def speichern(name, stufe, salz, admin):
        werte[name] = Stufenwert(stufe, salz)
        verlauf.append((name, stufe, admin))

    dienst = SchalterService(
        admin_werte_lesen=lambda: dict(werte),
        admin_wert_setzen=lambda n, a, w: werte.__setitem__(n, a),
        stufe_speichern=speichern,
        intern_liste=liste if liste is not None else Liste("liste-1"),
        cache_sekunden=0,
    )
    dienst.verlauf = verlauf
    return dienst


def _kennung_mit(salz, neu):
    for i in range(200):
        if in_neuer_gruppe(salz, f"konto-{i}") is neu:
            return f"konto-{i}"
    raise AssertionError("keine passende Kennung")


# --- Gruppe je Konto ---------------------------------------------------------


def test_in_neuer_gruppe_gleich_fuer_gleiches_konto_und_salz():
    assert in_neuer_gruppe("salz", "konto-1") == in_neuer_gruppe("salz", "konto-1")


def test_in_neuer_gruppe_teilt_etwa_haelftig():
    neu = sum(in_neuer_gruppe("salz-a", f"konto-{i}") for i in range(2000))
    assert 850 < neu < 1150


def test_neues_salz_mischt_neu():
    gleich = sum(
        in_neuer_gruppe("salz-a", f"konto-{i}")
        == in_neuer_gruppe("salz-b", f"konto-{i}")
        for i in range(2000)
    )
    assert 850 < gleich < 1150


# --- Stufen je Person --------------------------------------------------------


@pytest.mark.parametrize(
    "stufe, admin, liste, fremd, niemand",
    [
        (AUS, False, False, False, False),
        (INTERN, True, True, False, False),
        (AN, True, True, True, True),
    ],
)
def test_stufe_wirkt(stufe, admin, liste, fremd, niemand):
    intern = frozenset({"liste-1"})
    wert = Stufenwert(stufe)
    assert stufe_wirkt(wert, ADMIN, intern) is admin
    assert stufe_wirkt(wert, LISTE, intern) is liste
    assert stufe_wirkt(wert, FREMD, intern) is fremd
    assert stufe_wirkt(wert, NIEMAND, intern) is niemand
    assert stufe_wirkt(wert, None, intern) is niemand


def test_haelfte_wirkt_fuer_intern_und_die_haelfte_der_konten():
    wert = Stufenwert(HAELFTE, "salz")
    intern = frozenset({"liste-1"})
    assert stufe_wirkt(wert, ADMIN, intern)
    assert stufe_wirkt(wert, LISTE, intern)
    assert stufe_wirkt(wert, Person(_kennung_mit("salz", True)), intern)
    assert not stufe_wirkt(wert, Person(_kennung_mit("salz", False)), intern)
    # Abgemeldete sehen bis "an" den alten Stand
    assert not stufe_wirkt(wert, NIEMAND, intern)
    assert not stufe_wirkt(wert, Person("anonymous"), intern)


def test_haelfte_ohne_salz_nur_intern():
    wert = Stufenwert(HAELFTE, None)
    assert stufe_wirkt(wert, ADMIN, frozenset())
    assert not any(
        stufe_wirkt(wert, Person(f"konto-{i}"), frozenset()) for i in range(50)
    )


def test_widerspruch_sieht_bis_an_den_bisherigen_stand():
    neu = _kennung_mit("salz", True)
    widerspruch = frozenset({neu, "liste-1"})
    intern = frozenset({"liste-1"})
    haelfte = Stufenwert(HAELFTE, "salz")

    assert stufe_wirkt(haelfte, Person(neu), intern)
    assert not stufe_wirkt(haelfte, Person(neu), intern, widerspruch)
    # Widerspruch geht vor der intern-Liste, auch auf intern
    assert not stufe_wirkt(haelfte, LISTE, intern, widerspruch)
    assert not stufe_wirkt(Stufenwert(INTERN), LISTE, intern, widerspruch)
    # Admins sind ausgenommen; "an" gilt fuer alle
    assert stufe_wirkt(haelfte, ADMIN, intern, frozenset({"admin-1"}))
    assert stufe_wirkt(Stufenwert(AN), Person(neu), intern, widerspruch)


def test_vergleichsgruppe_ohne_admins_und_listen():
    neu, alt = _kennung_mit("salz", True), _kennung_mit("salz", False)
    haelfte = Stufenwert(HAELFTE, "salz")
    intern = frozenset({"liste-1"})
    widerspruch = frozenset({"weg-1"})

    def gruppe(person, wert=haelfte):
        return vergleichsgruppe(wert, person, intern, widerspruch)

    assert gruppe(Person(neu)) == NEU
    assert gruppe(Person(alt)) == BISHER
    assert gruppe(ADMIN) is None
    assert gruppe(LISTE) is None
    assert gruppe(Person("weg-1")) is None
    assert gruppe(NIEMAND) is None
    assert gruppe(Person(neu), Stufenwert(AN)) is None
    assert gruppe(Person(neu), Stufenwert(HAELFTE, None)) is None


def test_wirksam_mit_widerspruchsliste():
    neu = _kennung_mit("salz", True)
    liste = Liste("liste-1", widerspruch=(neu,))
    dienst = _dienst({"blockieren": Stufenwert(HAELFTE, "salz")}, liste)

    assert not dienst.wirksam("blockieren", AN_GRENZE, Person(neu))
    assert dienst.wirksam("blockieren", AN_GRENZE, ADMIN)
    # Fuer Admins und auf "an" wird die Liste nicht gelesen
    gelesen = liste.widerspruch_gelesen
    dienst.wirksam("blockieren", AN_GRENZE, ADMIN)
    assert liste.widerspruch_gelesen == gelesen


def test_kaputte_widerspruchsliste_zeigt_allen_den_bisherigen_stand():
    class Kaputt(Liste):
        def widerspruch_kennungen(self):
            raise RuntimeError("weg")

    neu = _kennung_mit("salz", True)
    dienst = _dienst({"blockieren": Stufenwert(HAELFTE, "salz")}, Kaputt("liste-1"))

    assert not dienst.wirksam("blockieren", AN_GRENZE, Person(neu))
    assert not dienst.wirksam("blockieren", AN_GRENZE, LISTE)
    assert dienst.wirksam("blockieren", AN_GRENZE, ADMIN)


def test_wirksam_je_person_mit_obergrenze():
    dienst = _dienst({"blockieren": Stufenwert(INTERN)})

    assert dienst.wirksam("blockieren", AN_GRENZE, ADMIN)
    assert dienst.wirksam("blockieren", AN_GRENZE, LISTE)
    assert not dienst.wirksam("blockieren", AN_GRENZE, FREMD)
    assert not dienst.wirksam("blockieren", AN_GRENZE)
    # Die Obergrenze gilt fuer jede Stufe
    assert not dienst.wirksam("blockieren", Settings(), ADMIN)


def test_liste_nur_gelesen_wenn_die_stufe_sie_braucht():
    liste = Liste("liste-1")
    dienst = _dienst({"blockieren": Stufenwert(AN)}, liste)

    assert dienst.wirksam("blockieren", AN_GRENZE, FREMD)
    assert dienst.wirksam("blockieren", AN_GRENZE, ADMIN)
    assert liste.gelesen == 0


def test_kaputte_liste_gilt_als_leer():
    class Kaputt(Liste):
        def intern_kennungen(self):
            raise RuntimeError("weg")

    dienst = _dienst({"blockieren": Stufenwert(INTERN)}, Kaputt())

    assert not dienst.wirksam("blockieren", AN_GRENZE, LISTE)
    assert dienst.wirksam("blockieren", AN_GRENZE, ADMIN)


def test_nicht_gestaffelt_kennt_nur_aus_und_an():
    # team_duelle paart Teams ohne Person: eine gespeicherte Stufe intern zaehlt als aus
    dienst = _dienst({"team_duelle": Stufenwert(INTERN)})

    assert not dienst.wirksam("team_duelle", AN_GRENZE, ADMIN)
    with pytest.raises(UnbekannteStufe):
        dienst.stufe_setzen("team_duelle", INTERN, "admin-1", AN_GRENZE)
    stand = {s.name: s for s in dienst.stand(AN_GRENZE)}
    assert stand["team_duelle"].gestaffelt is False
    assert stand["team_duelle"].stufe == AUS
    assert stand["blockieren"].gestaffelt is True


def test_bestand_als_wahrheitswert_bleibt_gueltig():
    dienst = SchalterService(
        admin_werte_lesen=lambda: {"blockieren": True},
        admin_wert_setzen=lambda n, a, w: None,
    )

    assert dienst.wirksam("blockieren", AN_GRENZE)
    stand = {s.name: s for s in dienst.stand(AN_GRENZE)}
    assert stand["blockieren"].stufe == AN
    assert stand["blockieren"].admin_wert is True


def test_ohne_stufe_speichern_nur_an_und_aus():
    dienst = SchalterService(
        admin_werte_lesen=lambda: {}, admin_wert_setzen=lambda n, a, w: None
    )

    dienst.stufe_setzen("blockieren", AN, "admin-1", AN_GRENZE)
    with pytest.raises(UnbekannteStufe):
        dienst.stufe_setzen("blockieren", INTERN, "admin-1", AN_GRENZE)


# --- Stufe setzen ------------------------------------------------------------


def test_salz_entsteht_bei_haelfte_bleibt_und_geht():
    werte = {}
    dienst = _dienst(werte)

    dienst.stufe_setzen("blockieren", INTERN, "admin-1", AN_GRENZE)
    assert werte["blockieren"] == Stufenwert(INTERN, None)

    dienst.stufe_setzen("blockieren", HAELFTE, "admin-1", AN_GRENZE)
    salz = werte["blockieren"].salz
    assert salz and len(salz) == 32

    dienst.stufe_setzen("blockieren", HAELFTE, "admin-1", AN_GRENZE)
    assert werte["blockieren"].salz == salz

    dienst.stufe_setzen("blockieren", AN, "admin-1", AN_GRENZE)
    assert werte["blockieren"] == Stufenwert(AN, None)

    dienst.stufe_setzen("blockieren", HAELFTE, "admin-1", AN_GRENZE)
    assert werte["blockieren"].salz != salz
    assert [v[1] for v in dienst.verlauf] == [INTERN, HAELFTE, HAELFTE, AN, HAELFTE]


def test_stufe_ueber_obergrenze_und_unbekannt():
    dienst = _dienst({})

    with pytest.raises(ObergrenzeAus):
        dienst.stufe_setzen("blockieren", INTERN, "admin-1", Settings())
    dienst.stufe_setzen("blockieren", AUS, "admin-1", Settings())
    with pytest.raises(UnbekannteStufe):
        dienst.stufe_setzen("blockieren", "zehn", "admin-1", AN_GRENZE)


def test_bereichsschalter_hebt_intern_auf_an():
    werte = {"blockieren": Stufenwert(INTERN)}
    dienst = _dienst(werte)

    geaendert = dienst.bereich_setzen("beitraege", True, "admin-1", AN_GRENZE)

    assert "blockieren" in geaendert
    assert werte["blockieren"].stufe == AN


def test_intern_liste_pflegen_gilt_sofort():
    liste = Liste()
    werte = {"blockieren": Stufenwert(INTERN)}
    dienst = SchalterService(
        admin_werte_lesen=lambda: dict(werte),
        admin_wert_setzen=lambda n, a, w: None,
        intern_liste=liste,
    )

    assert not dienst.wirksam("blockieren", AN_GRENZE, LISTE)
    assert dienst.intern_eintragen("liste-1", "admin-1") is True
    assert dienst.intern_eintragen("liste-1", "admin-1") is False
    assert dienst.wirksam("blockieren", AN_GRENZE, LISTE)
    assert dienst.intern_austragen("liste-1") is True
    assert not dienst.wirksam("blockieren", AN_GRENZE, LISTE)


# --- Person der Anfrage ------------------------------------------------------


def test_schalter_wirksam_nimmt_die_person_der_anfrage():
    schalter_service_setzen(_dienst({"blockieren": Stufenwert(INTERN)}))
    try:
        assert not schalter_wirksam("blockieren", AN_GRENZE)
        marke = PERSON_JETZT.set(ADMIN)
        try:
            assert schalter_wirksam("blockieren", AN_GRENZE)
            # Ausdruecklich fuer alle
            assert not schalter_wirksam("blockieren", AN_GRENZE, fuer=NIEMAND)
        finally:
            PERSON_JETZT.reset(marke)
        assert not schalter_wirksam("blockieren", AN_GRENZE)
    finally:
        schalter_service_setzen(None)


def test_person_aus_den_koepfen():
    def scope(*koepfe):
        return {"type": "http", "headers": [(k, v) for k, v in koepfe]}

    assert person_aus_scope(scope((b"x-user", b"p-1"))) == Person("p-1")
    assert person_aus_scope(
        scope((b"x-user", b"p-1"), (b"x-is-admin", b"True"))
    ) == Person("p-1", admin=True)
    # Admin-Kopf ohne Anmeldung zaehlt nicht
    assert (
        person_aus_scope(scope((b"x-user", b"anonymous"), (b"x-is-admin", b"true")))
        == Person()
    )
    assert person_aus_scope(scope()) == Person()


def test_middleware_setzt_und_raeumt_auf():
    gesehen = []

    async def app(scope, receive, send):
        gesehen.append(PERSON_JETZT.get())

    mw = SchalterPersonMiddleware(app)
    scope = {"type": "http", "headers": [(b"x-user", b"p-1")]}
    asyncio.run(mw(scope, None, None))

    assert gesehen == [Person("p-1")]
    assert PERSON_JETZT.get() is None


# --- GET /api/v1/funktionen je Person ----------------------------------------


@pytest.fixture
def stufen():
    werte = {
        "blockieren": Stufenwert(INTERN),
        "spickzettel_konto": Stufenwert(HAELFTE, "s"),
    }
    schalter_service_setzen(_dienst(werte))
    yield werte
    schalter_service_setzen(None)


def _funktionen(headers=None):
    app = FastAPI()
    app.include_router(funktionen_router, prefix="/api/v1/funktionen")
    app.dependency_overrides[get_settings] = lambda: Settings(
        blockieren_aktiv=True, spickzettel_konto_aktiv=True
    )
    return TestClient(app).get("/api/v1/funktionen", headers=headers or {})


def test_funktionen_ohne_anmeldung_wie_bisher(stufen):
    antwort = _funktionen()

    assert antwort.status_code == 200
    assert antwort.json()["funktionen"]["blockieren"] is False
    assert antwort.json()["funktionen"]["spickzettel_konto"] is False
    assert antwort.headers["cache-control"] == "private, no-store"


def test_funktionen_laeuft_fuer_alle_gleich(stufen):
    # Fuer die Datenschutzerklaerung: ab "intern", auch ohne Anmeldung und fuer "bisher"
    for koepfe in (None, {"X-User": _kennung_mit("s", False)}, ADMIN_KOEPFE):
        laeuft = _funktionen(koepfe).json()["laeuft"]
        assert laeuft["blockieren"] is True
        assert laeuft["spickzettel_konto"] is True
        assert laeuft["update_mail"] is False


def test_laeuft_irgendwo():
    dienst = _dienst(
        {
            "blockieren": Stufenwert(INTERN),
            "spickzettel_konto": Stufenwert(AUS),
            "team_duelle": Stufenwert(AN),
        }
    )

    assert dienst.laeuft_irgendwo("blockieren", AN_GRENZE)
    assert dienst.laeuft_irgendwo("team_duelle", AN_GRENZE)
    assert not dienst.laeuft_irgendwo(
        "spickzettel_konto", Settings(spickzettel_konto_aktiv=True)
    )
    # Ohne Obergrenze nicht, auch auf intern
    assert not dienst.laeuft_irgendwo("blockieren", Settings())


def test_funktionen_je_person(stufen):
    admin = _funktionen(ADMIN_KOEPFE).json()["funktionen"]
    liste = _funktionen({"X-User": "liste-1"}).json()["funktionen"]
    neu = _funktionen({"X-User": _kennung_mit("s", True)}).json()["funktionen"]
    alt = _funktionen({"X-User": _kennung_mit("s", False)}).json()["funktionen"]

    assert admin["blockieren"] and admin["spickzettel_konto"]
    assert liste["blockieren"] and liste["spickzettel_konto"]
    assert not neu["blockieren"] and neu["spickzettel_konto"]
    assert not alt["blockieren"] and not alt["spickzettel_konto"]
    # Teile und Basisfunktionen bleiben, wie sie waren
    assert admin["teams"] is True


def test_funktionen_admin_kopf_ohne_kennung_zaehlt_nicht(stufen):
    antwort = _funktionen({"X-Is-Admin": "true"}).json()["funktionen"]
    assert antwort["blockieren"] is False


# --- Admin-API ---------------------------------------------------------------


@pytest.fixture
def admin_dienst():
    werte = {}
    liste = Liste()
    dienst = _dienst(werte, liste)
    schalter_service_setzen(dienst)
    yield werte, liste
    schalter_service_setzen(None)


def _admin(**obergrenzen):
    app = FastAPI()
    app.include_router(schalter_router, prefix="/api/v1/moderation/schalter")
    app.dependency_overrides[get_settings] = lambda: Settings(**obergrenzen)
    return TestClient(app)


URL = "/api/v1/moderation/schalter"


def test_stufe_setzen_api(admin_dienst):
    werte, _ = admin_dienst
    client = _admin(blockieren_aktiv=True)

    antwort = client.put(
        f"{URL}/blockieren/stufe", json={"stufe": "haelfte"}, headers=ADMIN_KOEPFE
    )

    assert antwort.status_code == 200
    stand = {s["name"]: s for s in antwort.json()["schalter"]}
    assert stand["blockieren"]["stufe"] == "haelfte"
    assert stand["blockieren"]["admin_wert"] is False
    assert stand["blockieren"]["wirksam"] is False
    assert werte["blockieren"].salz
    # Das Salz geht nicht an die Admin-Seite
    assert "salz" not in stand["blockieren"]


@pytest.mark.parametrize(
    "name, stufe, obergrenzen, code",
    [
        ("blockieren", "zehn", {"blockieren_aktiv": True}, 422),
        ("team_duelle", "intern", {"team_duelle_aktiv": True}, 422),
        ("blockieren", "intern", {}, 409),
        ("gibtsnicht", "an", {}, 404),
    ],
)
def test_stufe_setzen_api_fehler(admin_dienst, name, stufe, obergrenzen, code):
    client = _admin(**obergrenzen)
    antwort = client.put(
        f"{URL}/{name}/stufe", json={"stufe": stufe}, headers=ADMIN_KOEPFE
    )
    assert antwort.status_code == code


def test_stufe_nur_fuer_admins(admin_dienst):
    client = _admin(blockieren_aktiv=True)
    antwort = client.put(
        f"{URL}/blockieren/stufe", json={"stufe": "an"}, headers={"X-User": "p-1"}
    )
    assert antwort.status_code == 403
    assert (
        client.post(
            f"{URL}/intern", json={"kennung": "x"}, headers={"X-User": "p-1"}
        ).status_code
        == 403
    )
    assert (
        client.delete(f"{URL}/intern/x", headers={"X-User": "p-1"}).status_code == 403
    )


def test_intern_liste_api(admin_dienst):
    _, liste = admin_dienst
    client = _admin()

    antwort = client.post(
        f"{URL}/intern", json={"kennung": " liste-1 "}, headers=ADMIN_KOEPFE
    )
    assert antwort.status_code == 200
    assert [e["kennung"] for e in antwort.json()["intern"]] == ["liste-1"]
    assert "liste-1" in liste.eintraege

    assert (
        client.post(
            f"{URL}/intern", json={"kennung": "anonymous"}, headers=ADMIN_KOEPFE
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"{URL}/intern", json={"kennung": ""}, headers=ADMIN_KOEPFE
        ).status_code
        == 422
    )

    antwort = client.delete(f"{URL}/intern/liste-1", headers=ADMIN_KOEPFE)
    assert antwort.status_code == 200
    assert antwort.json()["intern"] == []


# --- Ganzer Weg durch die App (Middleware, BaseHTTPMiddleware, Threadpool) ---------


def test_person_erreicht_endpunkte_hinter_der_app_middleware():
    """main.app: Middleware aussen, synchrone Endpunkte im Threadpool sehen die Person."""
    from main import app

    werte = {"blockieren": Stufenwert(INTERN)}
    schalter_service_setzen(_dienst(werte))
    app.dependency_overrides[get_settings] = lambda: AN_GRENZE
    try:
        client = TestClient(app)
        liste = client.get("/api/v1/funktionen", headers={"X-User": "liste-1"})
        fremd = client.get("/api/v1/funktionen", headers={"X-User": "fremd-1"})
        assert liste.json()["funktionen"]["blockieren"] is True
        assert fremd.json()["funktionen"]["blockieren"] is False
    finally:
        app.dependency_overrides.pop(get_settings, None)
        schalter_service_setzen(None)


def test_middleware_kontext_in_sync_abhaengigkeit_und_basehttpmiddleware():
    from fastapi import Depends
    from starlette.middleware.base import BaseHTTPMiddleware

    mini = FastAPI()

    def abhaengig() -> bool:
        return schalter_wirksam("blockieren", AN_GRENZE)

    @mini.get("/x")
    def x(wirkt: bool = Depends(abhaengig)):
        return {"wirkt": wirkt, "direkt": schalter_wirksam("blockieren", AN_GRENZE)}

    async def durch(request, call_next):
        return await call_next(request)

    mini.add_middleware(BaseHTTPMiddleware, dispatch=durch)
    mini.add_middleware(SchalterPersonMiddleware)
    schalter_service_setzen(_dienst({"blockieren": Stufenwert(INTERN)}))
    try:
        client = TestClient(mini)
        assert client.get("/x", headers=ADMIN_KOEPFE).json() == {
            "wirkt": True,
            "direkt": True,
        }
        assert client.get("/x").json() == {"wirkt": False, "direkt": False}
    finally:
        schalter_service_setzen(None)


def test_widerspruch_api(admin_dienst):
    _, liste = admin_dienst
    client = _admin()

    antwort = client.post(
        f"{URL}/widerspruch",
        json={"kennung": " weg-1 ", "eingegangen_am": "2026-12-18"},
        headers=ADMIN_KOEPFE,
    )
    assert antwort.status_code == 200
    assert antwort.json()["widerspruch"] == [
        {"kennung": "weg-1", "anzeigename": None, "eingegangen_am": "2026-12-18"}
    ]
    # Ohne Tag: heute
    client.post(f"{URL}/widerspruch", json={"kennung": "weg-2"}, headers=ADMIN_KOEPFE)
    assert liste.widersprueche["weg-2"] == heute_berlin()

    morgen = (heute_berlin() + timedelta(days=1)).isoformat()
    for falsch in (
        {"kennung": "anonymous"},
        {"kennung": ""},
        {"kennung": "weg-3", "eingegangen_am": morgen},
    ):
        assert (
            client.post(
                f"{URL}/widerspruch", json=falsch, headers=ADMIN_KOEPFE
            ).status_code
            == 422
        )

    antwort = client.delete(f"{URL}/widerspruch/weg-1", headers=ADMIN_KOEPFE)
    assert antwort.status_code == 200
    assert [e["kennung"] for e in antwort.json()["widerspruch"]] == ["weg-2"]


def test_widerspruch_nur_fuer_admins(admin_dienst):
    client = _admin()
    koepfe = {"X-User": "p-1"}
    assert (
        client.post(
            f"{URL}/widerspruch", json={"kennung": "x"}, headers=koepfe
        ).status_code
        == 403
    )
    assert client.delete(f"{URL}/widerspruch/x", headers=koepfe).status_code == 403
