"""
/post/addPost mit Kniff, Lernpunkten und Kopiervorlage (Anregungen Stufe 1, #804):
gespeichert nur mit dem Schalter anregungen; ohne ihn faellt alles Neue weg
(Datenminimierung, Jura-Ampel 09.12.2026).
"""

import pytest
from fastapi.testclient import TestClient

from core.config import Settings
from dependencies import get_settings
from services.schalter_service import SchalterService, schalter_service_setzen
from tests.unit.api.test_add_post_bild_antwort import (  # noqa: F401 - Fixture
    HEADERS,
    _post,
    app,
    dienste,
)

pytestmark = pytest.mark.unit

URL = "/api/v1/post/addPost"
ANREGUNG = {
    "kniffe": ["vorher_nachher"],
    "lernpunkte": ["Zwei Bilder sagen mehr als ein Absatz"],
    "kopiervorlage": "So sah [Hier dein Ort] vorher aus …",
}


@pytest.fixture
def schalter_an():
    schalter_service_setzen(
        SchalterService(lambda: {"anregungen": True}, lambda *a: None)
    )
    yield
    schalter_service_setzen(None)


def _anfrage():
    anfrage = _post()
    anfrage["post"].update(ANREGUNG)
    return anfrage


def _gespeichert(dienst):
    return dienst.add.await_args.args[0]


def test_mit_schalter_gespeichert(dienste, schalter_an):
    client = TestClient(app)
    app.dependency_overrides[get_settings] = lambda: Settings(anregungen_aktiv=True)
    assert client.post(URL, json=_anfrage(), headers=HEADERS).status_code == 200

    eintrag = _gespeichert(dienste[0])
    assert eintrag.kniffe == ["vorher_nachher"]
    assert eintrag.lernpunkte == ["Zwei Bilder sagen mehr als ein Absatz"]
    assert eintrag.kopiervorlage == "So sah [Hier dein Ort] vorher aus …"


def test_ohne_schalter_faellt_alles_neue_weg(dienste, schalter_an):
    client = TestClient(app)
    app.dependency_overrides[get_settings] = lambda: Settings(anregungen_aktiv=False)
    assert client.post(URL, json=_anfrage(), headers=HEADERS).status_code == 200

    eintrag = _gespeichert(dienste[0])
    assert (eintrag.kniffe, eintrag.lernpunkte, eintrag.kopiervorlage) == ([], [], None)
    assert eintrag.title == "So erklaert man das Heizungsgesetz"
