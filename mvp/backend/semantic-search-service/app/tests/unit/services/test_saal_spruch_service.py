"""
Saal-Spruch (services/saal_spruch_service.py): Tag in Europe/Berlin, Text
bereinigt, Cache je Tag, Lesefehler gelten als kein Spruch, vergangene Tage gesperrt.
"""

from datetime import date, datetime, timezone

import pytest

from infrastructure.database.models import (
    ANLASS_EMOJI_MAX,
    ANLASS_TEXT_MAX,
    ANLASS_TITEL_MAX,
    SAAL_SPRUCH_MAX,
)
from services.saal_spruch_service import (
    IMPORT_MAX_TAGE,
    IMPORT_MAX_ZEICHEN,
    ImportZeile,
    Inhalt,
    SaalSpruch,
    anlass_bereinigen,
    aus_datei_lesen,
    SaalSpruchService,
    SaalSpruchUngueltig,
    heute_im_saal,
    spruch_bereinigen,
)

pytestmark = pytest.mark.unit

FREITAG = date(2026, 12, 4)
SAMSTAG = date(2026, 12, 5)


class Daten(dict):
    """Ein blosser Text im Test gilt als Aussage ohne Anlass."""

    def __setitem__(self, tag, wert):
        super().__setitem__(tag, wert if isinstance(wert, Inhalt) else Inhalt(wert))


class Speicher:
    def __init__(self):
        self.daten = Daten()
        self.lesungen = 0
        self.fehler = False

    def fuer_tag(self, tag):
        self.lesungen += 1
        if self.fehler:
            raise ConnectionError("weg")
        return self.daten.get(tag)

    def ab(self, tag):
        return {d: t for d, t in sorted(self.daten.items()) if d >= tag}


def _service(speicher, heute=FREITAG, uhr=lambda: 0.0):
    tag = {"wert": heute}
    service = SaalSpruchService(
        fuer_tag=speicher.fuer_tag,
        ab=speicher.ab,
        setzen=lambda t, s, a=None: speicher.daten.__setitem__(t, Inhalt(s, a)),
        loeschen=lambda t: speicher.daten.pop(t, None),
        heute=lambda: tag["wert"],
        uhr=uhr,
    )
    return service, tag


def _text(spruch):
    return None if spruch is None else spruch.text


def test_tag_im_saal_ist_berliner_tag():
    # 23:30 UTC am Freitag ist in Berlin schon Samstag
    assert heute_im_saal(datetime(2026, 12, 4, 23, 30, tzinfo=timezone.utc)) == SAMSTAG
    assert heute_im_saal(datetime(2026, 12, 4, 22, 30, tzinfo=timezone.utc)) == FREITAG


def test_bereinigen():
    assert spruch_bereinigen("  Das  bringt\n doch nichts ") == "Das bringt doch nichts"
    with pytest.raises(SaalSpruchUngueltig):
        spruch_bereinigen("   ")
    with pytest.raises(SaalSpruchUngueltig):
        spruch_bereinigen("a\x00b")
    # Nullbreiten- und Bidi-Steuerzeichen verdrehen das Zitat unsichtbar
    for zeichen in ("\u200b", "\u200f", "\u202e", "\u2066", "\ufeff"):
        with pytest.raises(SaalSpruchUngueltig):
            spruch_bereinigen(f"Das{zeichen} bringt nichts")
    assert spruch_bereinigen("Grüne – „Klima“ ✓") == "Grüne – „Klima“ ✓"
    with pytest.raises(SaalSpruchUngueltig):
        spruch_bereinigen("x" * (SAAL_SPRUCH_MAX + 1))
    assert spruch_bereinigen("x" * SAAL_SPRUCH_MAX) == "x" * SAAL_SPRUCH_MAX


def test_heute_nur_der_saal_spruch_von_heute():
    speicher = Speicher()
    service, tag = _service(speicher)
    service.setzen(SAMSTAG, "Klimaschutz kostet nur")

    assert service.heute() is None
    tag["wert"] = SAMSTAG
    # Neuer Tag: der Cache des Vortags gilt nicht
    assert _text(service.heute()) == "Klimaschutz kostet nur"


def test_heute_mit_cache_und_nach_dem_setzen_frisch():
    speicher = Speicher()
    zeit = {"t": 0.0}
    service, _ = _service(speicher, uhr=lambda: zeit["t"])

    assert service.heute() is None
    assert service.heute() is None
    assert speicher.lesungen == 1

    service.setzen(FREITAG, "Spruch")
    assert _text(service.heute()) == "Spruch"

    speicher.daten[FREITAG] = "anders, an der App vorbei"
    assert _text(service.heute()) == "Spruch"
    zeit["t"] = 61.0
    assert _text(service.heute()) == "anders, an der App vorbei"


def test_lesefehler_heisst_kein_spruch():
    speicher = Speicher()
    speicher.fehler = True
    service, _ = _service(speicher)

    assert service.heute() is None


def test_vergangene_tage_gesperrt_heute_und_spaeter_frei():
    speicher = Speicher()
    service, _ = _service(speicher)

    with pytest.raises(SaalSpruchUngueltig):
        service.setzen(date(2026, 12, 3), "zu spät")
    assert service.setzen(FREITAG, " heute ") == "heute"
    service.setzen(SAMSTAG, "morgen")

    assert [(s.datum, s.text) for s in service.kommende()] == [
        (FREITAG, "heute"),
        (SAMSTAG, "morgen"),
    ]


def test_loeschen():
    speicher = Speicher()
    service, _ = _service(speicher)
    service.setzen(FREITAG, "weg damit")
    assert _text(service.heute()) == "weg damit"

    service.loeschen(FREITAG)

    assert service.heute() is None
    assert service.kommende() == []


# Aussage der Woche (Rueckkehr-Rundgang 07.12.2026, Hebel 2): ausserhalb eines Anlasses gilt
# der juengste Spruch seit Montag, nicht nur der von heute.
MONTAG = date(2026, 11, 30)
VORWOCHE_SONNTAG = date(2026, 11, 29)


def test_diese_woche_juengster_spruch_seit_montag():
    speicher = Speicher()
    speicher.daten[VORWOCHE_SONNTAG] = "aus der Vorwoche"
    speicher.daten[MONTAG] = "vom Montag"
    speicher.daten[date(2026, 12, 2)] = "vom Mittwoch"
    # Ein Spruch fuer spaeter gilt noch nicht
    speicher.daten[SAMSTAG] = "erst Samstag"
    service, _ = _service(speicher)

    assert _text(service.diese_woche()) == "vom Mittwoch"


def test_diese_woche_heute_geht_vor_und_vorwoche_gilt_nicht():
    speicher = Speicher()
    speicher.daten[VORWOCHE_SONNTAG] = "aus der Vorwoche"
    service, tag = _service(speicher)

    assert service.diese_woche() is None

    speicher.daten[MONTAG] = "vom Montag"
    speicher.daten[FREITAG] = "von heute"
    service.loeschen(date(2000, 1, 1))  # leert den Cache wie jede Pflege
    assert _text(service.diese_woche()) == "von heute"

    # Am naechsten Montag beginnt eine neue Woche
    tag["wert"] = date(2026, 12, 7)
    assert service.diese_woche() is None


def test_diese_woche_mit_cache_und_lesefehler():
    speicher = Speicher()
    speicher.daten[MONTAG] = "vom Montag"
    zeit = {"t": 0.0}
    aufrufe = {"n": 0}
    ab = speicher.ab

    def zaehlendes_ab(t):
        aufrufe["n"] += 1
        if speicher.fehler:
            raise ConnectionError("weg")
        return ab(t)

    speicher.ab = zaehlendes_ab
    service, _ = _service(speicher, uhr=lambda: zeit["t"])

    assert _text(service.diese_woche()) == "vom Montag"
    assert _text(service.diese_woche()) == "vom Montag"
    assert aufrufe["n"] == 1

    speicher.fehler = True
    zeit["t"] = 61.0
    assert service.diese_woche() is None


# Aktionen (v1.1.2): Anlass-Titel je Tag und Import aus einer Aktionen-Datei


def test_anlass_bereinigen():
    assert anlass_bereinigen(None) is None
    assert anlass_bereinigen("   ") is None
    assert anlass_bereinigen(" ❄️  Eis am\nWindrad ") == "❄️ Eis am Windrad"
    # Das Emoji vorn zaehlt nicht mit, auch mit Verbinder und Hautfarbe
    assert anlass_bereinigen("❄️ " + "x" * ANLASS_TEXT_MAX) == "❄️ " + "x" * 30
    assert anlass_bereinigen("👩🏽‍🔧 Handwerk") == "👩🏽‍🔧 Handwerk"
    assert anlass_bereinigen("🇩🇪 Ohne Emoji-Pflicht") == "🇩🇪 Ohne Emoji-Pflicht"
    assert anlass_bereinigen("Ohne Emoji") == "Ohne Emoji"
    with pytest.raises(SaalSpruchUngueltig):
        anlass_bereinigen("❄️ " + "x" * (ANLASS_TEXT_MAX + 1))
    with pytest.raises(SaalSpruchUngueltig):
        anlass_bereinigen("❄" * (ANLASS_EMOJI_MAX + 1) + " zu viel Emoji")
    # Langes Emoji und voller Text zusammen: nicht laenger als die Spalte
    assert len(anlass_bereinigen("❄" * 9 + " " + "x" * 30)) == ANLASS_TITEL_MAX
    with pytest.raises(SaalSpruchUngueltig):
        anlass_bereinigen("❄" * ANLASS_EMOJI_MAX + " " + "x" * 30)
    for boese in ("Eis‮am", "a\x00b", "Eis https://x.de", "www.x.de"):
        with pytest.raises(SaalSpruchUngueltig):
            anlass_bereinigen(boese)


def test_setzen_mit_anlass_und_kommende():
    speicher = Speicher()
    service, _ = _service(speicher)

    service.setzen(
        FREITAG, "Im Winter fliegt doch Eis vom Windrad!", " ❄️ Eis am Windrad"
    )
    service.setzen(SAMSTAG, "ohne Anlass", "")

    assert service.kommende() == [
        SaalSpruch(
            FREITAG, "Im Winter fliegt doch Eis vom Windrad!", "❄️ Eis am Windrad"
        ),
        SaalSpruch(SAMSTAG, "ohne Anlass", None),
    ]
    assert service.heute().anlass_titel == "❄️ Eis am Windrad"
    with pytest.raises(SaalSpruchUngueltig):
        service.setzen(SAMSTAG, "ok", "❄️ " + "x" * 31)
    # Ein ungueltiger Anlass speichert auch die Aussage nicht
    assert speicher.daten[SAMSTAG] == Inhalt("ohne Anlass", None)


def test_diese_woche_nennt_das_datum_des_eintrags():
    speicher = Speicher()
    speicher.daten[MONTAG] = Inhalt("vom Montag", "❄️ Eis am Windrad")
    service, _ = _service(speicher)

    spruch = service.diese_woche()

    # Die API zeigt den Anlass-Titel nur, wenn das Datum heute ist
    assert spruch == SaalSpruch(MONTAG, "vom Montag", "❄️ Eis am Windrad")


DATEI = """
# Kommentar
themen:
  eis:
    anlass: ❄️ Eis am Windrad
    aussage: Im Winter fliegt doch Eis vom Windrad!
    link: https://example.org/result?searchQuery=Eis
  strom:
    anlass: 💶 Strompreis
    aussage: Die Energiewende macht den Strom teurer.
teamlink_vorgaben:
  plaetze: 1000
tage:
- datum: '2026-12-07'
  thema: eis
  aktion: true
  gruppen:
  - name: Eine Gruppe
    text: |-
      Langer Kanaltext mit Link https://example.org
  instagram:
    sharepic: {titel: x}
- datum: '2026-12-08'
  teamlink: ohne Aktion
- datum: 2026-12-09
  thema: strom
  aktion: true
- datum: '2026-12-10'
  thema: strom
  aktion: false
"""


def test_datei_lesen_nur_tage_mit_aktion_und_nur_anlass_und_aussage():
    zeilen = aus_datei_lesen(DATEI)

    assert zeilen == [
        ImportZeile(
            date(2026, 12, 7),
            "Im Winter fliegt doch Eis vom Windrad!",
            "❄️ Eis am Windrad",
            "neu",
        ),
        ImportZeile(
            date(2026, 12, 9),
            "Die Energiewende macht den Strom teurer.",
            "💶 Strompreis",
            "neu",
        ),
    ]


def test_datei_unmoegliches_datum_und_fremde_typen_nur_als_zeile_oder_ungueltig():
    zeilen = aus_datei_lesen(
        """
themen:
  gut: {aussage: Gute Aussage}
tage:
- {datum: 2026-02-30, thema: gut, aktion: true}
- {datum: 2026-13-01, thema: gut, aktion: true}
- {datum: 2026-12-07, thema: gut, aktion: true}
"""
    )
    assert [(z.datum, z.stand) for z in zeilen] == [
        (date(2026, 12, 7), "neu"),
        (None, "fehler"),
        (None, "fehler"),
    ]
    with pytest.raises(SaalSpruchUngueltig):
        aus_datei_lesen('tage: [!!int "zz"]')


def test_anlass_zaehlt_nur_symbole_als_emoji():
    with pytest.raises(SaalSpruchUngueltig):
        anlass_bereinigen("^^^^^ " + "x" * 29)


@pytest.mark.parametrize(
    "inhalt",
    [
        "tage: [unvollstaendig",
        "nur ein Text",
        "themen: {}",
        "tage: keine Liste",
        "[" * 5000 + "]" * 5000,
        "x" * (IMPORT_MAX_ZEICHEN + 1),
        "tage:\n" + "- {}\n" * (IMPORT_MAX_TAGE + 1),
        # Objekte baut safe_load nicht
        "tage: !!python/object/apply:os.system ['true']",
    ],
)
def test_datei_kaputt_ist_ungueltig(inhalt):
    with pytest.raises(SaalSpruchUngueltig):
        aus_datei_lesen(inhalt)


def test_datei_fehlerhafte_tage_einzeln_statt_alles():
    zeilen = aus_datei_lesen(
        """
themen:
  gut: {anlass: ❄️ Eis, aussage: Gute Aussage}
  link: {aussage: 'Siehe https://example.org'}
  lang: {anlass: '❄️ viel zu langer Anlass mit mehr als dreissig Zeichen', aussage: ok}
  leer: {aussage: '   '}
  kein_anlass: {aussage: Ohne Anlass}
  zahl: {anlass: 5, aussage: ok}
tage:
- {datum: '2026-12-07', thema: gut, aktion: true}
- {datum: '2026-12-07', thema: gut, aktion: true}
- {datum: 'Montag', thema: gut, aktion: true}
- {datum: '2026-12-08', thema: fehlt, aktion: true}
- {datum: '2026-12-09', thema: link, aktion: true}
- {datum: '2026-12-10', thema: lang, aktion: true}
- {datum: '2026-12-11', thema: leer, aktion: true}
- {datum: '2026-12-12', thema: kein_anlass, aktion: true}
- {datum: '2026-12-13', thema: zahl, aktion: true}
- {datum: '2026-12-14', thema: gut, aktion: 'true'}
- nur ein Text
"""
    )

    stand = [(z.datum, z.stand) for z in zeilen]
    assert stand == [
        (date(2026, 12, 7), "neu"),
        (date(2026, 12, 7), "fehler"),
        (date(2026, 12, 8), "fehler"),
        (date(2026, 12, 9), "fehler"),
        (date(2026, 12, 10), "fehler"),
        (date(2026, 12, 11), "fehler"),
        (date(2026, 12, 12), "neu"),
        (date(2026, 12, 13), "fehler"),
        (None, "fehler"),
    ]
    assert all(z.hinweis for z in zeilen if z.stand == "fehler")
    assert all(z.text is None for z in zeilen if z.stand == "fehler")
    assert zeilen[6].anlass_titel is None


def test_import_vorschau_und_uebernehmen():
    speicher = Speicher()
    # FREITAG ist heute; der 07.12. liegt danach, der 03.12. davor
    speicher.daten[date(2026, 12, 7)] = Inhalt("alt", None)
    speicher.daten[date(2026, 12, 9)] = Inhalt(
        "Die Energiewende macht den Strom teurer.", "💶 Strompreis"
    )
    service, _ = _service(speicher)
    datei = DATEI.replace("'2026-12-08'", "'2026-12-03'").replace(
        "- datum: '2026-12-10'\n  thema: strom\n  aktion: false",
        "- datum: '2026-12-03'\n  thema: eis\n  aktion: true",
    )

    vorschau = service.import_vorschau(datei)

    assert [(z.datum, z.stand) for z in vorschau] == [
        (date(2026, 12, 3), "vergangen"),
        (date(2026, 12, 7), "ersetzt"),
        (date(2026, 12, 9), "gleich"),
    ]
    assert speicher.daten[date(2026, 12, 7)] == Inhalt("alt", None)

    zeilen, uebernommen = service.importieren(datei)

    assert uebernommen == 1
    assert [z.stand for z in zeilen] == ["vergangen", "ersetzt", "gleich"]
    assert speicher.daten[date(2026, 12, 7)] == Inhalt(
        "Im Winter fliegt doch Eis vom Windrad!", "❄️ Eis am Windrad"
    )
    assert date(2026, 12, 3) not in speicher.daten
