"""
Gegenlesen ohne KI (#358): feste Regeln über spaCy-Lemmata und CharSplit.

Die Tests laufen gegen das echte Sprachmodell. Fehlt es (etwa auf einer Dev-VM, auf der
requirements.txt noch nicht nachinstalliert ist), werden sie mit Grund übersprungen; in
der CI (`CI` gesetzt) scheitern sie stattdessen (TESTING_GUIDE.md).
"""

import importlib.util
import os

import pytest

from services.gegenlesen.gegenlesen_service import (
    SPACY_MODELL,
    GegenlesenService,
    Sprachwerkzeuge,
    lade_parteistimme,
    lade_statt_sag_liste,
    lade_urteil_liste,
)

pytestmark = [pytest.mark.unit]


def _was_fehlt():
    for paket in ("spacy", "charsplit", SPACY_MODELL):
        if importlib.util.find_spec(paket) is None:
            return paket
    return None


_FEHLT = _was_fehlt()
if _FEHLT is not None:
    _GRUND = f"{_FEHLT} nicht installiert: pip install -r requirements.txt"
    if os.environ.get("CI"):
        pytest.fail(_GRUND, pytrace=False)
    pytest.skip(_GRUND, allow_module_level=True)


@pytest.fixture(scope="module")
def service():
    return GegenlesenService(
        statt_sag=lade_statt_sag_liste(), werkzeuge=Sprachwerkzeuge()
    )


def arten(ergebnis):
    return [a.art for a in ergebnis.anmerkungen]


def anmerkung(ergebnis, art):
    return next(a for a in ergebnis.anmerkungen if a.art == art)


class TestOhneText:
    def test_leerer_beitrag_hat_keine_guete(self, service):
        ergebnis = service.gegenlesen(titel="  ", text="", aussage="")

        assert ergebnis.guete is None
        assert ergebnis.anmerkungen == []


class TestGuterBeitrag:
    def test_kurzer_positiver_beitrag_ohne_anmerkung_hat_hoechste_guete(self, service):
        ergebnis = service.gegenlesen(
            titel="Wärmepumpe lohnt sich auch im Altbau",
            text="Mit der Förderung zahlt sich die Pumpe nach wenigen Jahren aus.",
            aussage="Wärmepumpen sind zu teuer",
        )

        assert ergebnis.anmerkungen == []
        assert ergebnis.guete == 10


class TestVerneinungAmAnfang:
    def test_titel_beginnt_mit_nicht(self, service):
        ergebnis = service.gegenlesen(
            titel="Nicht die Wärmepumpe ist das Problem", text="", aussage=""
        )

        assert "verneinung" in arten(ergebnis)
        assert anmerkung(ergebnis, "verneinung").stelle == "titel"

    def test_erster_satz_beginnt_mit_kein(self, service):
        ergebnis = service.gegenlesen(
            titel="Klimaschutz schafft Arbeit",
            text="Kein Betrieb verliert dadurch Aufträge. Viele gewinnen neue.",
            aussage="",
        )

        assert anmerkung(ergebnis, "verneinung").stelle == "text"

    def test_verneinung_spaeter_im_satz_zaehlt_nicht(self, service):
        ergebnis = service.gegenlesen(
            titel="Der Umbau der Heizung kostet weniger als gedacht, aber nicht nichts",
            text="",
            aussage="",
        )

        assert "verneinung" not in arten(ergebnis)

    def test_verneinung_nur_im_zweiten_satz_zaehlt_nicht(self, service):
        ergebnis = service.gegenlesen(
            titel="Klimaschutz schafft Arbeit",
            text="Viele Betriebe gewinnen neue Aufträge. Niemand muss Angst haben.",
            aussage="",
        )

        assert "verneinung" not in arten(ergebnis)

    def test_beschreibender_titel_wird_nicht_auf_verneinung_geprueft(self, service):
        # Post (#358, Fachfrage): Der Titel beschreibt, statt zu behaupten.
        post = dict(titel="Nicht vergessen: Sommerfest am Samstag", text="", aussage="")

        assert "verneinung" in arten(service.gegenlesen(**post))
        assert "verneinung" not in arten(
            service.gegenlesen(**post, titel_ist_behauptung=False)
        )

    def test_verneinung_entfernen_hebt_die_guete(self, service):
        vorher = service.gegenlesen(
            titel="Nicht die Wärmepumpe ist das Problem", text="", aussage=""
        )
        nachher = service.gegenlesen(
            titel="Die Wärmepumpe löst das Problem", text="", aussage=""
        )

        assert nachher.guete > vorher.guete

    @pytest.mark.parametrize(
        "titel",
        [
            "Nicht nur Wärmepumpen, sondern auch Netze helfen",
            "Kein Wunder: Wärmepumpen sparen Geld",
        ],
    )
    def test_feste_wendung_ist_keine_verneinung(self, service, titel):
        ergebnis = service.gegenlesen(titel=titel, text="", aussage="")

        assert "verneinung" not in arten(ergebnis)

    def test_verneinung_an_dritter_stelle_wird_benannt(self, service):
        ergebnis = service.gegenlesen(
            titel="Wärmepumpen sind nicht zu teuer", text="", aussage=""
        )

        assert (
            "verneint gleich am Anfang („nicht“)"
            in anmerkung(ergebnis, "verneinung").text
        )

    def test_verneinter_vorwurf_faellt_ueber_die_schluesselwoerter_auf(self, service):
        # "keine" ist das vierte Wort, also kein Beginn mit Verneinung; dass der Titel
        # den Vorwurf wiederholt, merkt die Schlüsselwort-Regel.
        ergebnis = service.gegenlesen(
            titel="Die Grünen sind keine Verbotspartei",
            text="",
            aussage="Die Grünen sind eine Verbotspartei",
        )

        assert arten(ergebnis) == ["schluesselwoerter"]


class TestSchluesselwoerterDerAussage:
    def test_titel_wiederholt_den_vorwurf(self, service):
        ergebnis = service.gegenlesen(
            titel="Die Grünen sind eine Partei der Freiheit statt eine Verbotspartei",
            text="",
            aussage="Die Grünen sind eine Verbotspartei",
        )

        uebernommen = anmerkung(ergebnis, "schluesselwoerter")
        assert "Verbotspartei" in uebernommen.woerter
        assert "Grünen" in uebernommen.woerter

    def test_beugung_und_zusammensetzung_finden_zusammen(self, service):
        # "Verbote" (Lemma Verbot) trifft das Bestimmungswort von "Verbotspartei".
        ergebnis = service.gegenlesen(
            titel="Verbote schützen die Grünen nicht",
            text="",
            aussage="Die Grünen sind eine Verbotspartei",
        )

        assert set(anmerkung(ergebnis, "schluesselwoerter").woerter) == {
            "Verbote",
            "Grünen",
        }

    def test_ein_gemeinsames_thema_ist_keine_uebernahme(self, service):
        ergebnis = service.gegenlesen(
            titel="Wärmepumpe lohnt sich auch im Altbau",
            text="",
            aussage="Wärmepumpen sind zu teuer und laut",
        )

        assert "schluesselwoerter" not in arten(ergebnis)

    def test_ohne_aussage_kein_abgleich(self, service):
        ergebnis = service.gegenlesen(
            titel="Die Grünen sind keine Verbotspartei", text="", aussage=None
        )

        assert "schluesselwoerter" not in arten(ergebnis)

    def test_zwei_von_drei_themenwoertern_sind_keine_uebernahme(self, service):
        ergebnis = service.gegenlesen(
            titel="Windräder sichern günstigen Strom für alle",
            text="",
            aussage="Windräder machen den Strom teurer",
        )

        assert "schluesselwoerter" not in arten(ergebnis)

    def test_adjektiv_nach_sein_zaehlt_als_schluesselwort(self, service):
        ergebnis = service.gegenlesen(
            titel="Wärmepumpen sind gar nicht teuer",
            text="",
            aussage="Wärmepumpen sind zu teuer",
        )

        assert anmerkung(ergebnis, "schluesselwoerter").woerter == [
            "Wärmepumpen",
            "teuer",
        ]


class TestSatzlaenge:
    LANG = (
        "Wer heute eine neue Heizung kauft, sollte sich vorher genau ansehen, "
        "welche Förderung es gibt und wie sich die Kosten über zwanzig Jahre entwickeln."
    )

    def test_langer_satz_im_text(self, service):
        ergebnis = service.gegenlesen(
            titel="Förderung lohnt", text=self.LANG, aussage=""
        )

        lang = anmerkung(ergebnis, "satzlaenge")
        assert lang.stelle == "text"
        assert lang.woerter == []
        assert "24 Wörter" in lang.text

    def test_kurze_saetze_sind_in_ordnung(self, service):
        ergebnis = service.gegenlesen(
            titel="Förderung lohnt",
            text="Vor dem Kauf die Förderung prüfen. Über zwanzig Jahre rechnen.",
            aussage="",
        )

        assert "satzlaenge" not in arten(ergebnis)

    def test_kuerzerer_satz_hebt_die_guete(self, service):
        vorher = service.gegenlesen(titel="Förderung lohnt", text=self.LANG, aussage="")
        nachher = service.gegenlesen(
            titel="Förderung lohnt",
            text="Vor dem Kauf die Förderung prüfen. Über zwanzig Jahre rechnen.",
            aussage="",
        )

        assert nachher.guete > vorher.guete


class TestStattSag:
    def test_fachwort_aus_der_liste_mit_vorschlag(self, service):
        ergebnis = service.gegenlesen(
            titel="Der Diskurs über Heizungen braucht Fakten", text="", aussage=""
        )

        statt = anmerkung(ergebnis, "statt_sag")
        assert statt.woerter == ["Diskurs"]
        assert "Debatte" in statt.text

    def test_gebeugt_und_in_zusammensetzung(self, service):
        ergebnis = service.gegenlesen(
            titel="Klimaschutz gelingt",
            text="Der Transformationsprozess braucht neue Narrative.",
            aussage="",
        )

        assert set(anmerkung(ergebnis, "statt_sag").woerter) == {
            "Transformationsprozess",
            "Narrative",
        }

    def test_liste_hat_die_startwoerter(self):
        liste = lade_statt_sag_liste()

        assert {"diskurs", "transformation", "narrativ"} <= set(liste)

    def test_zusammensetzung_nennt_das_listenwort(self, service):
        ergebnis = service.gegenlesen(
            titel="Klimaschutz gelingt",
            text="Der Transformationsprozess braucht Mut.",
            aussage="",
        )

        assert (
            "statt „Transformation“ (in „Transformationsprozess“) lieber „Umbau“"
            in (anmerkung(ergebnis, "statt_sag").text)
        )

    @pytest.mark.parametrize(
        "wort", ["Narrativwechsel", "Dekarbonisierungsstrategien", "Akteursgruppen"]
    )
    def test_listenwort_in_zusammensetzung_ohne_sichere_zerlegung(self, service, wort):
        ergebnis = service.gegenlesen(
            titel="Klimaschutz gelingt", text=f"Die {wort} helfen.", aussage=""
        )

        assert anmerkung(ergebnis, "statt_sag").woerter == [wort]


class TestPassiv:
    def test_werden_mit_partizip(self, service):
        ergebnis = service.gegenlesen(
            titel="Klimaschutz schafft Arbeit",
            text="Das Gesetz wird von der Regierung verabschiedet.",
            aussage="",
        )

        assert anmerkung(ergebnis, "passiv").woerter == ["wird verabschiedet"]

    def test_hinweis_ohne_festes_beispiel(self, service):
        # #618: kein festes "Die Regierung beschließt …", das zu keinem Beitrag passt.
        ergebnis = service.gegenlesen(
            titel="Klimaschutz gelingt", text="Die Halle wird gebaut.", aussage=""
        )

        assert "Regierung" not in anmerkung(ergebnis, "passiv").text

    def test_futur_ist_kein_passiv(self, service):
        ergebnis = service.gegenlesen(
            titel="Klimaschutz schafft Arbeit",
            text="Die Regierung wird das Gesetz verabschieden.",
            aussage="",
        )

        assert "passiv" not in arten(ergebnis)

    def test_infinitiv_neben_partizip_ist_kein_passivpaar(self, service):
        ergebnis = service.gegenlesen(
            titel="Alte Heizungen bleiben",
            text="Bestehende Anlagen dürfen weiterlaufen und repariert werden.",
            aussage="",
        )

        assert anmerkung(ergebnis, "passiv").woerter == ["repariert werden"]

    def test_partizipien_in_reihung(self, service):
        ergebnis = service.gegenlesen(
            titel="Klimaschutz gelingt",
            text="Das Gesetz wird geprüft und beschlossen.",
            aussage="",
        )

        assert anmerkung(ergebnis, "passiv").woerter == [
            "wird geprüft",
            "wird beschlossen",
        ]


class TestLangeKomposita:
    def test_langes_zusammengesetztes_wort(self, service):
        ergebnis = service.gegenlesen(
            titel="Das Gebäudeenergiegesetz hilft Mietern", text="", aussage=""
        )

        lang = anmerkung(ergebnis, "kompositum")
        assert lang.woerter == ["Gebäudeenergiegesetz"]
        assert "(Gebäude + Energiegesetz)" in lang.text

    def test_kurzes_zusammengesetztes_wort_ist_in_ordnung(self, service):
        ergebnis = service.gegenlesen(
            titel="Die Wärmepumpe hilft Mietern", text="", aussage=""
        )

        assert "kompositum" not in arten(ergebnis)

    @pytest.mark.parametrize(
        "wort", ["Unverhältnismäßigkeit", "Verantwortungslosigkeit"]
    )
    def test_unsichere_zerlegung_wird_nicht_erklaert(self, service, wort):
        ergebnis = service.gegenlesen(
            titel="Klimaschutz gelingt", text=f"Die {wort} stört.", aussage=""
        )

        assert anmerkung(ergebnis, "kompositum").text.startswith(
            f"Lange Wörter: „{wort}“. "
        )

    @pytest.mark.parametrize(
        "wort", ["Bürgerenergie-Genossenschaften", "Klima-Schutz-Programm"]
    )
    def test_wort_mit_bindestrich_ist_nicht_lang(self, service, wort):
        # #618: Der Bindestrich gliedert das Wort schon.
        ergebnis = service.gegenlesen(
            titel="Klimaschutz gelingt", text=f"Die {wort} helfen.", aussage=""
        )

        assert "kompositum" not in arten(ergebnis)


class TestGedankenstrich:
    @pytest.mark.parametrize("strich", ["–", "—"])
    def test_gedankenstrich_im_text(self, service, strich):
        ergebnis = service.gegenlesen(
            titel="Klimaschutz gelingt",
            text=f"Die Pumpe läuft {strich} und sie spart Geld.",
            aussage="",
        )

        gedankenstrich = anmerkung(ergebnis, "gedankenstrich")
        assert gedankenstrich.stelle == "text"
        assert gedankenstrich.woerter == [strich]
        assert "Einschub" in gedankenstrich.text

    def test_geviertstrich_ohne_leerzeichen_und_im_titel(self, service):
        ergebnis = service.gegenlesen(
            titel="Die Pumpe läuft—und spart Geld", text="", aussage=""
        )

        assert anmerkung(ergebnis, "gedankenstrich").stelle == "titel"

    @pytest.mark.parametrize(
        "text",
        [
            "Das Klima-Schutz-Programm hilft.",
            "Die Pumpe spart 3–5 Euro im Monat.",
            "Die Pumpe spart 3 – 5 Euro im Monat.",
            "Drei Gründe:\n– Sie spart Geld.\n– Sie ist leise.",
            "Drei Gründe:\n  – Sie spart Geld.\n  – Sie ist leise.",
        ],
    )
    def test_bindestrich_bereich_und_aufzaehlung_zaehlen_nicht(self, service, text):
        ergebnis = service.gegenlesen(
            titel="Klimaschutz gelingt", text=text, aussage=""
        )

        assert "gedankenstrich" not in arten(ergebnis)


class TestParteistimme:
    @pytest.mark.parametrize(
        "text, wendung",
        [
            ("Die Grünen wollen mehr Busse.", "Grünen wollen"),
            ("Die Grünen im Bundestag fordern ein Tempolimit.", "Grünen fordern"),
            ("Wir fordern mehr Busse.", "Wir fordern"),
            ("Deshalb fordern wir mehr Busse.", "fordern wir"),
            ("Wir Grüne setzen uns für Busse ein.", "Wir Grüne"),
            ("Unsere Partei will mehr Busse.", "Unsere Partei"),
            ("Bündnis 90/Die Grünen fordert mehr Radwege.", "Grünen fordert"),
        ],
    )
    def test_klingt_nach_partei(self, service, text, wendung):
        ergebnis = service.gegenlesen(titel="Busse helfen", text=text, aussage="")

        partei = anmerkung(ergebnis, "parteistimme")
        assert partei.woerter == [wendung]
        assert "Nachbarin" in partei.text

    def test_wir_grüne_mit_verb_einmal(self, service):
        ergebnis = service.gegenlesen(
            titel="Busse helfen", text="Wir Grünen wollen mehr Busse.", aussage=""
        )

        assert anmerkung(ergebnis, "parteistimme").woerter == ["Wir Grünen"]

    @pytest.mark.parametrize(
        "text",
        [
            "Wir wollen alle saubere Luft.",
            "Viele fordern mehr Busse.",
            "Wir wissen, was die Leute fordern.",
            "Die Grünen sind keine Verbotspartei.",
            "Wir kämpfen um einen Sitzplatz im Bus.",
            # Verneint antwortet der Satz auf den Vorwurf.
            "Die Grünen wollen kein Heizungsverbot.",
            "Die Grünen wollen kein Heizungsverbot einführen.",
            "Wir wollen niemandem die Heizung wegnehmen.",
            # Zitiert: Antworten nennen den Spruch, auf den sie antworten.
            "„Die Grünen wollen alles verbieten“, heißt es oft.",
            'Der Spruch "Wir Grüne wissen es besser" stimmt so nicht.',
            "»Unsere Partei will das« sagt keiner hier.",
        ],
    )
    def test_nachbarin_und_andere_subjekte(self, service, text):
        ergebnis = service.gegenlesen(titel="Busse helfen", text=text, aussage="")

        assert "parteistimme" not in arten(ergebnis)

    def test_liste_hat_beide_arten(self):
        liste = lade_parteistimme()

        assert ("wir", "grüne") in liste.folgen
        assert any("grüne" in wer and "fordern" in tut for wer, tut in liste.wer_tut)

    def test_parteistimme_wiegt_drei(self, service):
        vorher = service.gegenlesen(
            titel="Busse helfen", text="Die Grünen wollen mehr Busse.", aussage=""
        )
        nachher = service.gegenlesen(
            titel="Busse helfen",
            text="Mehr Busse bringen dich schneller hin.",
            aussage="",
        )

        assert nachher.guete - vorher.guete == 3


class TestTitelAlsFrage:
    def test_titel_mit_fragezeichen(self, service):
        ergebnis = service.gegenlesen(
            titel="Wärmepumpe im Altbau – geht das?", text="", aussage=""
        )

        frage = anmerkung(ergebnis, "titel_frage")
        assert frage.stelle == "titel"
        assert "deine Antwort" in frage.text

    @pytest.mark.parametrize("titel", ["„Geht das?“", "Echt jetzt?!", "Und dann?…"])
    def test_fragezeichen_vor_schlusszeichen(self, service, titel):
        ergebnis = service.gegenlesen(titel=titel, text="", aussage="")

        assert "titel_frage" in arten(ergebnis)

    @pytest.mark.parametrize(
        "titel",
        [
            # Nur das Fragezeichen zählt, nicht ein Verb vorn wie bei ist_frage (#387).
            "Lohnt sich die Wärmepumpe im Altbau",
            "Helfen statt meckern",
            "Braucht keiner: die Ölheizung",
        ],
    )
    def test_verb_vorn_ohne_fragezeichen_ist_keine_frage(self, service, titel):
        ergebnis = service.gegenlesen(titel=titel, text="", aussage="")

        assert "titel_frage" not in arten(ergebnis)

    def test_behauptung_und_frage_im_text_zaehlen_nicht(self, service):
        ergebnis = service.gegenlesen(
            titel="Wärmepumpe lohnt sich auch im Altbau",
            text="Rechnet sich das? Mit Förderung schon.",
            aussage="",
        )

        assert "titel_frage" not in arten(ergebnis)

    def test_beschreibender_titel_darf_fragen(self, service):
        post = dict(titel="Wer kommt zum Sommerfest?", text="", aussage="")

        assert "titel_frage" in arten(service.gegenlesen(**post))
        assert "titel_frage" not in arten(
            service.gegenlesen(**post, titel_ist_behauptung=False)
        )


class TestZahlOhneHerkunft:
    @pytest.mark.parametrize(
        "text, zahlen",
        [
            ("Die Pumpe spart 30 Prozent.", ["30 Prozent"]),
            ("Sie kostet 12.000 Euro.", ["12.000 Euro"]),
            ("Das spart 5 € und 3,5 Tonnen.", ["5 €", "3,5"]),
            ("Rund 40% heizen mit Gas.", ["40%"]),
            ("Es geht um zehn Prozent.", ["zehn Prozent"]),
            ("Das betrifft drei Millionen Haushalte.", ["drei Millionen"]),
            ("Im Ort stehen 250 Pumpen seit 2020.", ["250"]),
            # Nach einem Nomen ist eine Ziffer nur dann ein Name, wenn sie nur aus
            # Ziffern besteht und kein großgeschriebenes Wort folgt.
            ("In Deutschland sterben jedes Jahr 2.800 Menschen.", ["2.800"]),
            ("Insgesamt hat Hamburg 1.500 Busse.", ["1.500"]),
            ("Die Stadt pflanzt im Jahr 5000 Bäume.", ["5000"]),
            ("Im Schnitt spart ein Haushalt 1.200.", ["1.200"]),
            # Ziffern in Links zählen nicht.
            (
                "Laut https://example.org/2024/studie-4711 spart sie 30 Prozent.",
                ["30 Prozent"],
            ),
        ],
    )
    def test_zahl_ohne_herkunft(self, service, text, zahlen):
        ergebnis = service.gegenlesen(
            titel="Wärmepumpe lohnt sich", text=text, aussage="", hat_herkunft=False
        )

        zahl = anmerkung(ergebnis, "zahl_ohne_herkunft")
        assert zahl.woerter == zahlen
        assert "Trag bei „Herkunft“ ein, woher" in zahl.text
        anzahl = "Zahl ohne" if len(zahlen) == 1 else "Zahlen ohne"
        assert zahl.text.startswith(anzahl)

    def test_viele_zahlen_nennt_sie_die_ersten_drei(self, service):
        ergebnis = service.gegenlesen(
            titel="Tempolimit hilft",
            text=(
                "2024 kamen 54,4 Prozent des Stroms aus Wind und Sonne. Das spart "
                "12,8 Stunden Ausfall, 6,6 Millionen Tonnen und 2,8 Milliarden Euro."
            ),
            aussage="",
            hat_herkunft=False,
        )

        zahl = anmerkung(ergebnis, "zahl_ohne_herkunft")
        assert len(zahl.woerter) == 4
        assert zahl.text.startswith(
            "Zahlen ohne Herkunft: „54,4 Prozent“, „12,8“, „6,6 Millionen“ und weitere."
        )

    def test_zahl_im_titel(self, service):
        ergebnis = service.gegenlesen(
            titel="Wärmepumpen sparen 30 Prozent",
            text="",
            aussage="",
            hat_herkunft=False,
        )

        assert anmerkung(ergebnis, "zahl_ohne_herkunft").stelle == "titel"

    @pytest.mark.parametrize(
        "text",
        [
            "Seit 2020 heizen wir mit der Pumpe.",
            "Drei Gründe sprechen dafür, und 2 davon sparen Geld.",
            "1. Sie spart Geld. 2. Sie ist leise.",
            "Weniger CO2 ist gut.",
            "Bündnis 90 sitzt im Rat.",
            "Im Rat sitzt Bündnis 90 schon lange.",
            "Tempo 30 macht die Straße ruhiger.",
            "Das 1,5-Grad-Ziel gilt weiter.",
            "Das 49-Euro-Ticket hilft Pendlern.",
            "Über § 218 wird gestritten.",
            "Wie bei Stuttgart 21 dauert es.",
            "Die Linie 14 fährt öfter.",
            "Die Halle 13 ist voll.",
            "Mehr dazu auf www.example.org/zahlen/4711.",
            "Am 24. Oktober ist Markt.",
            "Seit dem 20. Jahrhundert heizen wir so.",
            "Am 3.10.2025 war Feiertag.",
            "Treffen um 18:30 Uhr am Rathaus.",
            "Wir treffen uns um 19 Uhr.",
            "Wie viel Prozent?",
            "Es geht um Millionen Menschen.",
        ],
    )
    def test_jahreszahl_aufzaehlung_und_namen_zaehlen_nicht(self, service, text):
        ergebnis = service.gegenlesen(
            titel="Wärmepumpe lohnt sich", text=text, aussage="", hat_herkunft=False
        )

        assert "zahl_ohne_herkunft" not in arten(ergebnis)

    @pytest.mark.parametrize("hat_herkunft", [True, None])
    def test_mit_herkunft_oder_ohne_herkunftsfeld_keine_anmerkung(
        self, service, hat_herkunft
    ):
        ergebnis = service.gegenlesen(
            titel="Wärmepumpe lohnt sich",
            text="Die Pumpe spart 30 Prozent.",
            aussage="",
            hat_herkunft=hat_herkunft,
        )

        assert "zahl_ohne_herkunft" not in arten(ergebnis)


class TestGuete:
    def test_viele_anmerkungen_senken_die_guete_nie_unter_eins(self, service):
        ergebnis = service.gegenlesen(
            titel="Nicht die Grünen sind eine Verbotspartei im Diskurs",
            text=(
                "Kein Narrativ der Transformation wird von der Regierung beschlossen, "
                "obwohl das Gebäudeenergiegesetz und der Paradigmenwechsel im Diskurs "
                "seit langem von vielen Akteuren gefordert worden sind."
            ),
            aussage="Die Grünen sind eine Verbotspartei",
        )

        assert ergebnis.guete == 1


# --- Regeln aus der Gegenlesen-Messung (535 KI-Inputs, 19.11.2026) --------------------


class TestScheinbeleg:
    @pytest.mark.parametrize(
        "text, wendung",
        [
            ("Studien zeigen, dass Busse helfen.", "Studien zeigen"),
            ("Aktuelle Daten belegen, dass Busse helfen.", "Daten belegen"),
            (
                "Wirtschaftsstudien zeigen eine hohe Rendite.",
                "Wirtschaftsstudien zeigen",
            ),
            ("Umfragen bestätigen das.", "Umfragen bestätigen"),
            # Parteien und Alltagskürzel nennen keine Quelle.
            ("Zahlen zeigen, dass der ÖPNV hilft.", "Zahlen zeigen"),
            ("Studien zeigen, dass die CDU falsch liegt.", "Studien zeigen"),
            # Im nächsten Satz zählt nur Zahl, Jahr oder Kürzel, kein beliebiger Name.
            (
                "Studien zeigen, dass Busse helfen. Die Grünen fordern das.",
                "Studien zeigen",
            ),
            ("Laut Studien fahren mehr Leute Bus.", "Laut Studien"),
            ("Das hilft laut aktuellen Berichten vielen.", "laut aktuellen Berichten"),
        ],
    )
    def test_beleg_ohne_quelle(self, service, text, wendung):
        ergebnis = service.gegenlesen(titel="Busse helfen", text=text, aussage="")

        schein = anmerkung(ergebnis, "scheinbeleg")
        assert schein.woerter == [wendung]
        assert "aber welche?" in schein.text

    @pytest.mark.parametrize(
        "text",
        [
            # Zahl, Jahr, Kürzel oder Organisation im selben Satz nennen den Beleg.
            "Studien zeigen, dass 30 Prozent mehr Bus fahren.",
            "Studien von 2023 zeigen, dass Busse helfen.",
            # Die Einzahl verweist meist auf eine eben genannte Studie.
            "Das Umweltbundesamt hat eine Studie veröffentlicht. Die Studie zeigt das.",
            "Eine Untersuchung bestätigt das.",
            "Studien des DIW zeigen, dass Busse helfen.",
            "Laut Studien des Umweltbundesamts fahren mehr Leute Bus.",
            # Oder im nächsten Satz.
            "Studien zeigen, dass Busse helfen. Das UBA hat es 2024 gemessen.",
            # Kein Belegwort: Menschen zeigen etwas.
            "Die Kandidaten zeigen Haltung.",
            "Soldaten zeigen Mut.",
            "Die Zahlen auf dem Zettel sind klein.",
        ],
    )
    def test_mit_quelle_oder_ohne_belegwort_kein_scheinbeleg(self, service, text):
        ergebnis = service.gegenlesen(titel="Busse helfen", text=text, aussage="")

        assert "scheinbeleg" not in arten(ergebnis)

    def test_scheinbeleg_wiegt_zwei(self, service):
        mit = service.gegenlesen(
            titel="Busse helfen", text="Studien zeigen, dass Busse helfen.", aussage=""
        )
        ohne = service.gegenlesen(
            titel="Busse helfen", text="Busse bringen dich schneller hin.", aussage=""
        )

        assert ohne.guete - mit.guete == 2


class TestHerkunftOhneFundstelle:
    # Ob eine Angabe eine Fundstelle nennt, prüft das Formular (herkunftsangaben.ts);
    # hier geht nur das Ja/Nein ein.
    def test_ohne_fundstelle_ersetzt_die_zahl_ohne_herkunft(self, service):
        ergebnis = service.gegenlesen(
            titel="Wärmepumpe lohnt sich",
            text="Die Pumpe spart 30 Prozent.",
            aussage="",
            hat_herkunft=True,
            herkunft_ohne_fundstelle=True,
        )
        ohne_herkunft = service.gegenlesen(
            titel="Wärmepumpe lohnt sich",
            text="Die Pumpe spart 30 Prozent.",
            aussage="",
            hat_herkunft=False,
        )

        fundstelle = anmerkung(ergebnis, "herkunft_ohne_fundstelle")
        assert fundstelle.woerter == ["30 Prozent"]
        assert "Verlinke die Seite" in fundstelle.text
        # Dieselbe Lücke, genauer gesagt: nicht zusätzlich die Zahl ohne Herkunft, und
        # eine Startseite steht nie schlechter als gar keine Herkunft.
        assert "zahl_ohne_herkunft" not in arten(ergebnis)
        assert ergebnis.guete == ohne_herkunft.guete

    @pytest.mark.parametrize("hat_herkunft", [True, None])
    def test_ohne_zahl_oder_ohne_herkunftsfeld_nichts(self, service, hat_herkunft):
        # Ohne Zahl kostet die Startseite nichts; ohne Herkunftsfeld (Post, Bild)
        # gibt es keine Fundstelle, auch wenn das Ja/Nein mitkommt.
        for text in ("Die Pumpe spart Geld.", "Die Pumpe spart 30 Prozent."):
            ergebnis = service.gegenlesen(
                titel="Wärmepumpe lohnt sich",
                text=text,
                aussage="",
                hat_herkunft=hat_herkunft if "30" in text else True,
                herkunft_ohne_fundstelle=True,
            )
            erwartet = hat_herkunft is not None and "30" in text
            assert ("herkunft_ohne_fundstelle" in arten(ergebnis)) is erwartet

    def test_mit_fundstelle_nichts(self, service):
        ergebnis = service.gegenlesen(
            titel="Wärmepumpe lohnt sich",
            text="Die Pumpe spart 30 Prozent.",
            aussage="",
            hat_herkunft=True,
        )

        assert "herkunft_ohne_fundstelle" not in arten(ergebnis)
        assert "zahl_ohne_herkunft" not in arten(ergebnis)


class TestErlebnis:
    @pytest.mark.parametrize(
        "text, wendung",
        [
            ("Mein Nachbar spart mit der Pumpe viel Geld.", "Mein Nachbar"),
            ("Meine Schwester fährt jetzt Bus.", "Meine Schwester"),
            ("Unser Bürgermeister fährt jetzt Rad.", "Unser Bürgermeister"),
            ("Mein Polizisten-Nachbar sagt das auch.", "Mein Polizisten-Nachbar"),
            ("Bei uns im Dorf fährt der Bus jetzt stündlich.", "Bei uns im Dorf"),
        ],
    )
    def test_erlebnis_ist_anmerkung_ohne_abzug(self, service, text, wendung):
        mit = service.gegenlesen(titel="Busse helfen", text=text, aussage="")
        ohne = service.gegenlesen(
            titel="Busse helfen", text="Der Bus fährt jetzt stündlich.", aussage=""
        )

        erlebnis = anmerkung(mit, "erlebnis")
        assert erlebnis.woerter == [wendung]
        assert erlebnis.zaehlt is False
        assert erlebnis.text.startswith("Eigenes Erlebnis")
        assert "[Hier …]" in erlebnis.text
        assert mit.guete == ohne.guete

    @pytest.mark.parametrize(
        "text",
        [
            "Das Nachbarland baut mehr Windräder.",
            "Unsere Nachbarländer sind weiter.",
            "Unsere Kinder sollen saubere Luft atmen.",
            "[Hier ein eigenes Erlebnis: mein Nachbar und seine Pumpe] Das lohnt sich.",
            "Frag doch mal deine Nachbarin.",
            # Im Zitat spricht jemand anderes.
            "„Mein Nachbar spart Geld“, sagt die Werbung.",
        ],
    )
    def test_kein_erlebnis(self, service, text):
        ergebnis = service.gegenlesen(titel="Busse helfen", text=text, aussage="")

        assert "erlebnis" not in arten(ergebnis)


class TestHaeme:
    @pytest.mark.parametrize(
        "text, marker",
        [
            ("Aber klar, früher war alles besser.", "Aber klar,"),
            ("Logik ist nicht so deins, wa?", ", wa?"),
            ("Merkste selbst, oder?", "Merkste selbst"),
            ("Really? Das glaubt keiner.", "Really?"),
            ("Die Pumpe ist zu laut. 🙄", "🙄"),
        ],
    )
    def test_spott_in_der_kommentarspalte(self, service, text, marker):
        ergebnis = service.gegenlesen(titel="Busse helfen", text=text, aussage="")

        haeme = anmerkung(ergebnis, "haeme")
        assert haeme.woerter == [marker]
        assert "Spott" in haeme.text

    def test_gleichgesinnte_spott_ohne_du_ist_biss(self, service):
        ergebnis = service.gegenlesen(
            titel="Busse helfen",
            text="Aber klar, das Problem sind die Busse.",
            aussage="",
            zweck="eigene_leute",
        )

        assert "haeme" not in arten(ergebnis)

    @pytest.mark.parametrize(
        "text", ["Das glaubst du doch selbst nicht. 🙄", "Du glaubst das? 🙄"]
    )
    def test_gleichgesinnte_emoji_gehoert_zum_satz_davor(self, service, text):
        ergebnis = service.gegenlesen(
            titel="Busse helfen", text=text, aussage="", zweck="eigene_leute"
        )

        assert "haeme" in arten(ergebnis)

    def test_gleichgesinnte_spott_gegen_die_person(self, service):
        ergebnis = service.gegenlesen(
            titel="Busse helfen",
            text="Aber klar, häng du an deinem Auspuff.",
            aussage="",
            zweck="eigene_leute",
        )

        haeme = anmerkung(ergebnis, "haeme")
        assert "trifft die Person" in haeme.text
        assert haeme.zaehlt is True

    @pytest.mark.parametrize(
        "text",
        [
            "Klar ist: Der Bus kommt öfter.",
            # Mitten im Satz ist "aber klar" ein Zugeständnis.
            "Das dauert, aber klar, es lohnt sich.",
            "Na klar fährt der Bus auch sonntags.",
            "Wir fahren gern Bus. 😊",
        ],
    )
    def test_keine_haeme(self, service, text):
        ergebnis = service.gegenlesen(titel="Busse helfen", text=text, aussage="")

        assert "haeme" not in arten(ergebnis)


class TestFloskel:
    @pytest.mark.parametrize(
        "text",
        [
            "Im Alltag zeigt sich, dass Busse helfen.",
            "Im Alltag sehen wir, dass Busse helfen.",
            "Im Alltag erleben viele Familien, dass der Bus fehlt.",
            "Jeder Beitrag zählt, auch der kleine.",
        ],
    )
    def test_floskel_am_anfang(self, service, text):
        ergebnis = service.gegenlesen(titel="Busse helfen", text=text, aussage="")

        floskel = anmerkung(ergebnis, "floskel")
        assert text.startswith(floskel.woerter[0])
        assert "Fang gleich mit dem an" in floskel.text

    @pytest.mark.parametrize(
        "text",
        [
            # Ein Alltagsbild mit Inhalt ist keine Floskel.
            "Im Alltag merkst du es an der Stromrechnung.",
            "Im Alltag spüren Familien die hohen Preise beim Einkauf.",
            # Nicht am Satzanfang.
            "Viele merken im Alltag zeigt sich, dass Busse helfen.",
        ],
    )
    def test_alltagsbild_ist_keine_floskel(self, service, text):
        ergebnis = service.gegenlesen(titel="Busse helfen", text=text, aussage="")

        assert "floskel" not in arten(ergebnis)


class TestParteistimmeErweitert:
    @pytest.mark.parametrize(
        "text, wendung",
        [
            ("Grüne Politik setzt auf Busse.", "Grüne Politik"),
            ("Die grüne Außenpolitik setzt auf Kooperation.", "grüne Außenpolitik"),
            ("Die Grünen streben mehr Busse an.", "Grünen streben"),
            ("Die Grünen fördern den Bus.", "Grünen fördern"),
            ("Die Ampel will mehr Busse.", "Ampel will"),
            ("Die Bundesregierung fördert den Bus.", "Bundesregierung fördert"),
        ],
    )
    def test_neue_wendungen(self, service, text, wendung):
        ergebnis = service.gegenlesen(titel="Busse helfen", text=text, aussage="")

        assert wendung in anmerkung(ergebnis, "parteistimme").woerter

    @pytest.mark.parametrize(
        "text",
        [
            # Ohne Partikel ist "erkennen" kein Anerkennen.
            "Die Bundesregierung erkennt das Problem endlich.",
            "Die Grünen erkennen den Fehler.",
        ],
    )
    def test_trennbare_verben_nur_mit_partikel(self, service, text):
        ergebnis = service.gegenlesen(titel="Busse helfen", text=text, aussage="")

        assert "parteistimme" not in arten(ergebnis)

    def test_anerkennen_mit_partikel(self, service):
        ergebnis = service.gegenlesen(
            titel="Busse helfen",
            text="Die Grünen erkennen die Leistung der Fahrer an.",
            aussage="",
        )

        assert anmerkung(ergebnis, "parteistimme").woerter == ["Grünen erkennen"]

    def test_gleichgesinnte_ohne_abzug(self, service):
        text = "Die Grünen wollen mehr Busse."
        mit = service.gegenlesen(
            titel="Busse helfen", text=text, aussage="", zweck="eigene_leute"
        )
        ohne = service.gegenlesen(
            titel="Busse helfen", text="Mehr Busse bringen dich hin.", aussage=""
        )

        partei = anmerkung(mit, "parteistimme")
        assert partei.zaehlt is False
        assert "Gleichgesinnten passt" in partei.text
        assert mit.guete == ohne.guete

    def test_zitat_in_einfachen_anfuehrungszeichen(self, service):
        ergebnis = service.gegenlesen(
            titel="Busse helfen",
            text="Sie sagt: 'Die Grünen verstehen uns!' Das hört man oft.",
            aussage="",
        )

        assert "parteistimme" not in arten(ergebnis)


# --- Regeln zum Ton (#897, Schalter gegenlesen_ton) ----------------------------------


@pytest.fixture(scope="module")
def mit_ton():
    return GegenlesenService(
        statt_sag=lade_statt_sag_liste(),
        werkzeuge=Sprachwerkzeuge(),
        ton_an=lambda: True,
    )


#: Ein scharfer Beitrag wie der vom 30.11. (erfunden): rhetorische Fragen und ein
#: Urteil über das Gegenüber, sonst ohne Anmerkung.
SCHARF = (
    "Ernsthaft, wer soll das glauben? Merkst du nicht, wie weltfremd du klingst? "
    "Busse fahren hier jede Stunde."
)


class TestTonNurMitSchalter:
    def test_ohne_schalter_keine_ton_regeln(self, service):
        ergebnis = service.gegenlesen(titel="Busse helfen", text=SCHARF, aussage="")

        assert "fragen_statt_argument" not in arten(ergebnis)
        assert "urteil_gegenueber" not in arten(ergebnis)

    def test_ton_explizit_geht_vor_dem_schalter(self, service, mit_ton):
        an = service.gegenlesen(titel="Busse helfen", text=SCHARF, aussage="", ton=True)
        aus = mit_ton.gegenlesen(
            titel="Busse helfen", text=SCHARF, aussage="", ton=False
        )

        assert {"fragen_statt_argument", "urteil_gegenueber"} <= set(arten(an))
        assert "urteil_gegenueber" not in arten(aus)

    def test_schalter_nicht_lesbar_gilt_aus(self):
        def kaputt():
            raise RuntimeError("Datenbank weg")

        dienst = GegenlesenService(
            statt_sag={}, werkzeuge=Sprachwerkzeuge(), ton_an=kaputt
        )

        assert dienst.ton_an() is False

    def test_scharfer_beitrag_verliert_drei(self, service, mit_ton):
        ohne = service.gegenlesen(titel="Busse helfen", text=SCHARF, aussage="")
        mit = mit_ton.gegenlesen(titel="Busse helfen", text=SCHARF, aussage="")

        assert ohne.guete - mit.guete == 3


class TestFragenStattArgument:
    def test_zwei_fragen(self, mit_ton):
        ergebnis = mit_ton.gegenlesen(
            titel="Windräder schützen das Klima",
            text="Wer soll das bezahlen? Und wo bleibt der Strom? Das sagt dir keiner.",
            aussage="",
        )

        frage = anmerkung(ergebnis, "fragen_statt_argument")
        assert frage.text.startswith("2 Fragen im Text.")
        assert "Sag die Antwort lieber direkt, statt zu fragen." in frage.text
        assert frage.zaehlt is True

    def test_frage_am_ende_ohne_argument(self, mit_ton):
        ergebnis = mit_ton.gegenlesen(
            titel="Windräder schützen das Klima",
            text="Wer soll das denn bezahlen?",
            aussage="",
        )

        frage = anmerkung(ergebnis, "fragen_statt_argument")
        assert frage.text.startswith("Der Text endet mit einer Frage.")

    def test_frage_am_ende_mit_ausrufezeichen(self, mit_ton):
        ergebnis = mit_ton.gegenlesen(
            titel="Windräder schützen das Klima",
            text="Wer soll das bezahlen?!",
            aussage="",
        )

        assert "fragen_statt_argument" in arten(ergebnis)

    def test_frage_am_ende_mit_emoji(self, mit_ton):
        ergebnis = mit_ton.gegenlesen(
            titel="Windräder schützen das Klima",
            text="Wer soll das denn bezahlen? 🙄",
            aussage="",
        )

        assert "fragen_statt_argument" in arten(ergebnis)

    @pytest.mark.parametrize(
        "text",
        [
            # Sachliche Antwort mit echter Rückfrage am Ende
            "Die Pumpe spart im Altbau Geld. Das zeigt die Abrechnung nach zwei "
            "Wintern. Woher hast du deine Zahl?",
            # Schon nach einem Satz Argument ist die Frage am Ende eine Rückfrage
            "Fakt ist, die Förderung hilft. Hast du die Zahl?",
            # Fragezeichen in Links leiten Parameter ein
            "Quelle: https://amt.de/bericht?jahr=2024 zeigt es. Mehr unter "
            "https://amt.de/daten?id=7 dort.",
            # Fragen, die der Text gleich beantwortet: weniger als ein Drittel der Sätze
            "Beim Hochwasser stellen sich zwei Fragen. Woher kommt das Wasser? Und "
            "warum steigt es so schnell? Der Regen fällt oft in wenigen Stunden. "
            "Versiegelte Flächen lassen ihn nicht versickern. So rechnet es das "
            "Landesamt vor. Darum braucht es mehr Auen.",
            # Eine Frage mitten im Text
            "Was kostet eine Wärmepumpe? Mit Förderung etwa so viel wie eine "
            "Gasheizung. Im Betrieb ist sie günstiger.",
            # Fragen im Zitat und im Platzhalter
            "Viele fragen: „Wer soll das bezahlen?“ Die Förderung zahlt die Hälfte. "
            "[Hier deine Frage?]",
            # Keine Frage
            "Die Förderung zahlt die Hälfte. Der Rest spart sich über die Jahre ein.",
        ],
    )
    def test_trifft_sachliche_antworten_nicht(self, mit_ton, text):
        ergebnis = mit_ton.gegenlesen(
            titel="Wärmepumpe lohnt sich", text=text, aussage=""
        )

        assert "fragen_statt_argument" not in arten(ergebnis)

    def test_nur_der_text_nicht_der_titel(self, mit_ton):
        ergebnis = mit_ton.gegenlesen(
            titel="Wer zahlt das?",
            text="Die Förderung zahlt die Hälfte.",
            aussage="",
        )

        assert "titel_frage" in arten(ergebnis)
        assert "fragen_statt_argument" not in arten(ergebnis)

    def test_gleichgesinnte_ohne_abzug(self, mit_ton):
        text = "Wer soll das bezahlen? Und wo bleibt der Strom?"
        mit = mit_ton.gegenlesen(
            titel="Windräder helfen", text=text, aussage="", zweck="eigene_leute"
        )
        ohne = mit_ton.gegenlesen(
            titel="Windräder helfen", text="Der Strom kommt vom Feld.", aussage=""
        )

        frage = anmerkung(mit, "fragen_statt_argument")
        assert frage.zaehlt is False
        assert "Gleichgesinnten passt" in frage.text
        assert mit.guete == ohne.guete


class TestUrteilUeberDasGegenueber:
    @pytest.mark.parametrize(
        "text, woerter",
        [
            ("Du bist so weltfremd.", ["Du", "weltfremd"]),
            ("Wie peinlich bist du eigentlich.", ["du", "peinlich"]),
            ("Das ist echt sexistisch von dir.", ["dir", "sexistisch"]),
            ("Ich halte dich für einen Schwurbler.", ["dich", "Schwurbler"]),
            ("Du redest wie die dümmsten Leute.", ["Du", "dümmsten"]),
        ],
    )
    def test_du_nah_bei_wertungswort(self, mit_ton, text, woerter):
        ergebnis = mit_ton.gegenlesen(titel="Busse helfen", text=text, aussage="")

        urteil = anmerkung(ergebnis, "urteil_gegenueber")
        assert urteil.woerter == woerter
        assert "Kritisier die Aussage, nicht die Person." in urteil.text

    @pytest.mark.parametrize(
        "text",
        [
            # Wertung ohne Gegenüber
            "Die Debatte ist peinlich.",
            # Gegenüber ohne Wertung
            "Ich verstehe dich, der Bus fährt zu selten.",
            # Zu weit auseinander
            "Du hast recht, dass die Busse oft zu spät und dann auch noch dumm "
            "geplant sind.",
            # Im Zitat
            "Er schrieb: „Du bist so weltfremd.“ Darauf kam keine Antwort.",
            # Anderes Wort mit gleichem Anfang
            "Ich will dir die Dummheit der Planung nicht vorhalten.",
            # Verneint
            "Du bist nicht dumm, die Zahlen sind nur schwer zu finden.",
            "Ich finde dich überhaupt nicht naiv.",
            "Du bist kein Idiot, nur schlecht informiert.",
            # Wort mit harmloser Bedeutung steht nicht in der Liste
            "Kennst du den Troll aus dem Märchen?",
        ],
    )
    def test_trifft_nicht(self, mit_ton, text):
        ergebnis = mit_ton.gegenlesen(titel="Busse helfen", text=text, aussage="")

        assert "urteil_gegenueber" not in arten(ergebnis)

    def test_auch_im_titel(self, mit_ton):
        ergebnis = mit_ton.gegenlesen(titel="Du bist einfach naiv", text="", aussage="")

        assert anmerkung(ergebnis, "urteil_gegenueber").stelle == "titel"

    def test_gleichgesinnte_mit_abzug(self, mit_ton):
        text = "Du bist so weltfremd."
        mit = mit_ton.gegenlesen(
            titel="Busse helfen", text=text, aussage="", zweck="eigene_leute"
        )

        assert anmerkung(mit, "urteil_gegenueber").zaehlt is True


def test_urteil_liste_klein_und_ohne_doppelte():
    roh = lade_urteil_liste()

    assert roh and all(w == w.lower() and w.strip() == w for w in roh)
