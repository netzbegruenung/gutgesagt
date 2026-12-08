"""
Satz-Feed gegen ein echtes PostgreSQL (domain/satz_feed.py): Freigabe am eigenen Satz,
Aendern nimmt sie zurueck, Bestand erscheint nie, Gemeldetes und Verworfenes nicht.
Wegwerf-Schema aus der Fixture ``datenbank`` von ``test_loeschkommando.py``.
"""

import uuid
from datetime import datetime, timedelta, timezone

import pytest

from domain.satz_feed import MELDE_TYP, Freigabe, feed_auswahl
from infrastructure.database.models import (
    ContentReport,
    Einwurf,
    Satz,
    StartseiteSperre,
    User,
)
from repositories.art9_einwilligung_repository import Art9EinwilligungRepository
from repositories.einwurf_repository import (
    EinwurfRepository,
    startseite_freigaben_entfernen,
)
from repositories.loeschauftrag_repository import LoeschauftragRepository
from services.art9_einwilligung_service import Art9EinwilligungService
from tests.integration.test_cc0_wortlaut import _SitzungWieImDienst
from tests.integration.test_loeschkommando import _loeschen, datenbank  # noqa: F401

pytestmark = pytest.mark.integration

WORTLAUT = "startseite-satz-2026-12-08"


@pytest.fixture
def repository(datenbank):  # noqa: F811
    return EinwurfRepository(_SitzungWieImDienst(datenbank))


def _einwurf(datenbank, status="open", url=None) -> uuid.UUID:  # noqa: F811
    with datenbank.get_session() as s:
        einwurf = Einwurf(content="Fund mit Name", url=url, status=status)
        s.add(einwurf)
        s.flush()
        return einwurf.id


def freigeben(repository, einwurf, person="alice"):
    """Den gespeicherten Satz freigeben, wie die Oberflaeche: mit seinem Text."""
    satz = repository.get_by_id(einwurf, person)["own_draft"]
    return repository.startseite_freigeben(einwurf, person, WORTLAUT, satz)


def _freigabe(datenbank, einwurf, person="alice"):  # noqa: F811
    with datenbank.get_session() as s:
        return (
            s.query(Satz.startseite_freigabe_am, Satz.startseite_wortlaut)
            .filter(Satz.raw_input_id == einwurf, Satz.user_id == person)
            .one()
        )


def _sperren(datenbank):  # noqa: F811
    with datenbank.get_session() as s:
        return [(z.raw_input_id, z.user_id) for z in s.query(StartseiteSperre)]


def _fenster():
    jetzt = datetime.now(timezone.utc)
    return jetzt - timedelta(days=1), jetzt + timedelta(minutes=1)


def _satz_id(datenbank, einwurf_id, person):  # noqa: F811
    with datenbank.get_session() as s:
        return (
            s.query(Satz.id)
            .filter(Satz.raw_input_id == einwurf_id, Satz.user_id == person)
            .scalar()
        )


def test_bestand_ohne_freigabe_erscheint_nie(datenbank, repository):  # noqa: F811
    einwurf = _einwurf(datenbank)
    repository.satz_speichern(einwurf, "alice", "Ein alter Satz ohne Freigabe")

    assert repository.feed_kandidaten(*_fenster()) == []


def test_freigabe_mit_nachweis_und_ohne_link(datenbank, repository):  # noqa: F811
    einwurf = _einwurf(datenbank, url="https://www.instagram.com/p/abc/")
    repository.satz_speichern(einwurf, "alice", "Windkraft schafft Jobs vor Ort")

    assert (
        repository.startseite_freigeben(
            einwurf, "alice", WORTLAUT, "Windkraft schafft Jobs vor Ort"
        )
        is Freigabe.FREIGEGEBEN
    )

    with datenbank.get_session() as s:
        zeile = s.query(Satz).filter(Satz.raw_input_id == einwurf).one()
        # Nachweis: Kennung (user_id), Zeitpunkt, Kennung des Erklaerungstexts
        assert (zeile.user_id, zeile.startseite_wortlaut) == ("alice", WORTLAUT)
        assert zeile.startseite_freigabe_am is not None
    [kandidat] = repository.feed_kandidaten(*_fenster())
    assert kandidat.satz == "Windkraft schafft Jobs vor Ort"
    assert repository.get_by_id(einwurf, "alice")["own_startseite"] is True
    # Fremde sehen nicht, ob ein anderer Satz freigegeben ist
    assert repository.get_by_id(einwurf, "bob")["own_startseite"] is False


def test_nur_der_eigene_satz(datenbank, repository):  # noqa: F811
    einwurf = _einwurf(datenbank)
    repository.satz_speichern(einwurf, "alice", "Satz von Alice")

    assert (
        repository.startseite_freigeben(einwurf, "bob", WORTLAUT, "Satz von Alice")
        is Freigabe.KEIN_SATZ
    )
    assert repository.feed_kandidaten(*_fenster()) == []


def test_aendern_nimmt_die_freigabe_zurueck(datenbank, repository):  # noqa: F811
    einwurf = _einwurf(datenbank)
    repository.satz_speichern(einwurf, "alice", "Erste Fassung")
    freigeben(repository, einwurf)

    # Gleicher Text (erneutes Sichern) laesst sie stehen
    repository.satz_speichern(einwurf, "alice", "Erste Fassung")
    assert len(repository.feed_kandidaten(*_fenster())) == 1

    repository.satz_speichern(einwurf, "alice", "Zweite Fassung")
    assert repository.feed_kandidaten(*_fenster()) == []
    assert repository.get_by_id(einwurf, "alice")["own_startseite"] is False


def test_von_der_startseite_nehmen(datenbank, repository):  # noqa: F811
    einwurf = _einwurf(datenbank)
    repository.satz_speichern(einwurf, "alice", "Ein Satz")
    freigeben(repository, einwurf)

    repository.startseite_zuruecknehmen(einwurf, "alice")

    assert repository.feed_kandidaten(*_fenster()) == []


@pytest.mark.parametrize(
    "status, sichtbar",
    [("pending", False), ("reviewed", False), ("dismissed", True)],
)
def test_gemeldet_unsichtbar_bis_abgewiesen(
    datenbank, repository, status, sichtbar  # noqa: F811
):
    einwurf = _einwurf(datenbank)
    repository.satz_speichern(einwurf, "alice", "Ein gemeldeter Satz")
    freigeben(repository, einwurf)
    with datenbank.get_session() as s:
        s.add(
            ContentReport(
                content_id=_satz_id(datenbank, einwurf, "alice"),
                content_type=MELDE_TYP,
                reported_by_session_id="besuch",
                reason="spam",
                status=status,
            )
        )

    assert bool(repository.feed_kandidaten(*_fenster())) is sichtbar


def test_verworfener_einwurf_nicht(datenbank, repository):  # noqa: F811
    einwurf = _einwurf(datenbank)
    repository.satz_speichern(einwurf, "alice", "Ein Satz")
    freigeben(repository, einwurf)
    with datenbank.get_session() as s:
        s.query(Einwurf).filter(Einwurf.id == einwurf).update({"status": "discarded"})

    assert repository.feed_kandidaten(*_fenster()) == []


def test_satz_text(datenbank, repository):  # noqa: F811
    einwurf = _einwurf(datenbank)
    repository.satz_speichern(einwurf, "alice", "Text zum Melden")

    assert (
        repository.satz_text(_satz_id(datenbank, einwurf, "alice")) == "Text zum Melden"
    )
    assert repository.satz_text(uuid.uuid4()) is None


def test_freigabe_nur_fuer_den_gesehenen_text(datenbank, repository):  # noqa: F811
    """Ein zweiter Tab hat inzwischen anders gespeichert: keine Freigabe (Race)."""
    einwurf = _einwurf(datenbank)
    repository.satz_speichern(einwurf, "alice", "Neue Fassung aus dem zweiten Tab")

    assert (
        repository.startseite_freigeben(einwurf, "alice", WORTLAUT, "Alte Fassung")
        is Freigabe.ANDERER_TEXT
    )
    assert _freigabe(datenbank, einwurf) == (None, None)


def test_admin_sperre_haelt_auch_einen_neu_geschriebenen_satz_heraus(
    datenbank, repository  # noqa: F811
):
    einwurf = _einwurf(datenbank)
    repository.satz_speichern(einwurf, "alice", "Ein heikler Satz")
    freigeben(repository, einwurf)

    assert (
        repository.startseite_sperren(
            _satz_id(datenbank, einwurf, "alice"), "personendaten_dritter"
        )
        == "Ein heikler Satz"
    )
    assert repository.feed_kandidaten(*_fenster()) == []
    assert _freigabe(datenbank, einwurf) == (None, None)

    # Leeren loescht die Zeile, neu schreiben gibt eine neue Satz-ID
    repository.satz_speichern(einwurf, "alice", "")
    repository.satz_speichern(einwurf, "alice", "Derselbe heikle Satz, neu")
    assert freigeben(repository, einwurf) is Freigabe.GESPERRT
    assert repository.feed_kandidaten(*_fenster()) == []
    # Im Fangkorb bleibt er, andere am selben Einwurf sind nicht gesperrt
    assert repository.get_by_id(einwurf, "alice")["own_draft"]
    repository.satz_speichern(einwurf, "bob", "Satz von Bob")
    assert freigeben(repository, einwurf, "bob") is Freigabe.FREIGEGEBEN


def test_sperre_ohne_satz(datenbank, repository):  # noqa: F811
    assert repository.startseite_sperren(uuid.uuid4(), "rechtswidrig") is None
    assert _sperren(datenbank) == []


def test_admin_liste_und_melden_nur_freigegebene(datenbank, repository):  # noqa: F811
    einwurf = _einwurf(datenbank)
    repository.satz_speichern(einwurf, "alice", "Freigegeben")
    repository.satz_speichern(einwurf, "bob", "Nicht freigegeben")
    freigeben(repository, einwurf)

    [satz] = repository.freigegebene_saetze()
    assert satz.satz == "Freigegeben"
    assert repository.satz_freigegeben(_satz_id(datenbank, einwurf, "alice"))
    assert not repository.satz_freigegeben(_satz_id(datenbank, einwurf, "bob"))


def test_widerruf_der_einwilligung_hebt_freigaben_auf(
    datenbank, repository  # noqa: F811
):
    """Willigt die Person spaeter neu ein, erscheint nichts ohne neuen Klick."""
    einwurf = _einwurf(datenbank)
    repository.satz_speichern(einwurf, "alice", "Ein Satz")
    freigeben(repository, einwurf)
    dienst = Art9EinwilligungService(
        Art9EinwilligungRepository(datenbank),
        startseite_freigaben=startseite_freigaben_entfernen,
    )
    dienst.einwilligen("alice", "2026-11-19")

    dienst.widerrufen("alice")

    assert _freigabe(datenbank, einwurf) == (None, None)


def test_loeschauftrag_hebt_freigabe_und_sperre_auf(
    datenbank, repository  # noqa: F811
):
    fremd = _einwurf(datenbank)
    repository.satz_speichern(fremd, "alice", "Satz an einem fremden Einwurf")
    freigeben(repository, fremd)
    anderer = _einwurf(datenbank)
    repository.satz_speichern(anderer, "alice", "Gesperrter Satz")
    repository.startseite_sperren(_satz_id(datenbank, anderer, "alice"), "rechtswidrig")
    with datenbank.get_session() as s:
        s.add(User(user_id="alice", anzeigename="Anna B."))
    auftraege = LoeschauftragRepository(datenbank)
    auftraege.anlegen("alice")
    (auftrag,) = auftraege.offene()

    auftraege.ausfuehren(auftrag)

    with datenbank.get_session() as s:
        assert (
            s.query(Satz).filter(Satz.startseite_freigabe_am.isnot(None)).count() == 0
        )
    assert _sperren(datenbank) == []
    assert repository.feed_kandidaten(*_fenster()) == []


def test_loeschkommando_hebt_freigabe_und_sperre_auf(
    datenbank, repository  # noqa: F811
):
    fremd = _einwurf(datenbank)
    repository.satz_speichern(fremd, "alice", "Satz an einem fremden Einwurf")
    freigeben(repository, fremd)
    anderer = _einwurf(datenbank)
    repository.satz_speichern(anderer, "alice", "Gesperrter Satz")
    repository.startseite_sperren(_satz_id(datenbank, anderer, "alice"), "rechtswidrig")

    _loeschen(datenbank, "alice")

    with datenbank.get_session() as s:
        assert (
            s.query(Satz).filter(Satz.startseite_freigabe_am.isnot(None)).count() == 0
        )
        assert s.query(Satz).filter(Satz.user_id == "alice").count() == 0
    assert _sperren(datenbank) == []


def test_satz_aus_dem_hinweis_nicht_freigebbar_und_nie_im_feed(
    datenbank, repository  # noqa: F811
):
    """Jura 08.12.2026 MUSS: unveraenderter Vorschlag aus dem Hinweis."""
    einwurf = _einwurf(datenbank)  # Hinweis "Fund mit Name"
    repository.satz_speichern(einwurf, "alice", "Fund mit Name.")

    assert freigeben(repository, einwurf) is Freigabe.AUS_DEM_HINWEIS
    assert _freigabe(datenbank, einwurf) == (None, None)

    # Auch eine Freigabe von vorher (Hinweis spaeter gleich) erscheint nicht
    with datenbank.get_session() as s:
        s.query(Satz).filter(Satz.raw_input_id == einwurf).update(
            {
                "startseite_freigabe_am": datetime.now(timezone.utc),
                "startseite_wortlaut": WORTLAUT,
            }
        )
    [kandidat] = repository.feed_kandidaten(*_fenster())
    assert kandidat.hinweis == "Fund mit Name"
    assert (
        feed_auswahl(
            [kandidat],
            {"alice"},
            kandidat.freigegeben_am + timedelta(days=2),
            timedelta(hours=24),
        )
        == []
    )


def test_autorin_sieht_sperrgrund_und_meldung(datenbank, repository):  # noqa: F811
    """Art. 17 DSA: Grund am eigenen Satz; fremde sehen davon nichts."""
    einwurf = _einwurf(datenbank)
    repository.satz_speichern(einwurf, "alice", "Ein eigener Satz")
    freigeben(repository, einwurf)
    with datenbank.get_session() as s:
        s.add(
            ContentReport(
                content_id=_satz_id(datenbank, einwurf, "alice"),
                content_type=MELDE_TYP,
                reported_by_session_id="besuch",
                reason="spam",
                status="pending",
            )
        )

    stand = repository.get_by_id(einwurf, "alice")
    assert (stand["own_startseite_gemeldet"], stand["own_startseite_gesperrt"]) == (
        True,
        None,
    )

    repository.startseite_sperren(
        _satz_id(datenbank, einwurf, "alice"), "personendaten_dritter"
    )

    assert (
        repository.get_by_id(einwurf, "alice")["own_startseite_gesperrt"]
        == "personendaten_dritter"
    )
    assert repository.startseite_sperrgrund(einwurf, "alice") == "personendaten_dritter"
    fremd = repository.get_by_id(einwurf, "bob")
    assert (fremd["own_startseite_gesperrt"], fremd["own_startseite_gemeldet"]) == (
        None,
        False,
    )
