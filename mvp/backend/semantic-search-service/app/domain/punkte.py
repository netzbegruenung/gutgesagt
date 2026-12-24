"""
Punkte in drei Stufen (ADR 0004, Ergaenzung 28.10.2026; GLOSSARY.md "Punkte", #352).

- Tun bringt kleine Punkte, gedeckelt je Tag: ein sichtbarer Beitrag und ein Einwurf,
  der ausformuliert wurde (fuer die einwerfende Person), seit der Fundstueck-Feature auch
  ein abgelegter Braunbrocken mit dem Gewicht des Einwurfs, je Fund nur einmal, auch wenn
  er spaeter ausformuliert wird (#1148); die Aussage aus dem Weg
  Antworten entsteht seit dem 18.12.2026 im Beitragsformular und zaehlt als Beitrag. Kein
  Punkt je Weg (Jura 17.12.2026, "A Ablegen + Aussage", gedeckt von
  spielgefuehl-2026-12-18 und -12-23), alle ab dem Speichern (ohne
  Wartezeit seit dem 28.11.2026; eine Sperre nimmt die Punkte wieder). Dazu
  kommt seit dem 20.11.2026 ein kleiner Punkt je Stimme zu einem fremden Beitrag, mit
  eigenem Tagesdeckel (ADR 0004, Ergaenzung 20.11.2026).
  Ebenso die Punkte fuer gleich gewaehlte Themen ("Themen gemeinsam zuordnen", ADR
  0004, Ergaenzung 23.12.2026), mit eigenem Wochendeckel.
- Abgeschlossene Quests bringen mehr, ebenfalls je Tag gedeckelt. Kontern-Haeppchen
  (Schalter haeppchen_punkte, ADR 0004, Ergaenzung 08.12.2026) sind eigene Quests mit
  eigenem Deckel: je Woche und Art eines, hoechstens 45 je Woche, gezaehlt am Montag der
  Woche, nicht im Tagesdeckel der Quests.
- Die Wirkung bei anderen bringt die grossen Punkte: entdoppelte Nutzung und Zustimmung
  durch andere. Ablehnung zieht nichts ab.

Hier steht nur die Rechnung. Woher die Zahlen kommen (welche Nutzung zaehlt, welche
Beitraege noch Punkte tragen), entscheidet services/punkte_service.py; die Gewichte
und Deckel stehen in der Konfiguration (core/config.py, ``punkte_*``).
"""

from dataclasses import dataclass, field
from datetime import date
from typing import Dict


@dataclass(frozen=True)
class Punktegewichte:
    """Punkte je Ereignis und Deckel je Tag; aus der Konfiguration."""

    nutzung: int
    zustimmung: int
    beitrag: int
    einwurf_ausformuliert: int
    deckel_tun_je_tag: int
    quest: int
    deckel_quests_je_tag: int
    # Bewerten: je Stimme, je Tag eigens gedeckelt; 0 schaltet es aus.
    bewertung: int = 0
    deckel_bewertungen_je_tag: int = 0


@dataclass(frozen=True)
class Wirkungsdaten:
    """Was einer Person Punkte bringt, schon gefiltert und gezaehlt."""

    nutzungen: int = 0
    zustimmungen: int = 0
    beitraege_je_tag: Dict[date, int] = field(default_factory=dict)
    einwuerfe_ausformuliert_je_tag: Dict[date, int] = field(default_factory=dict)
    # Braunbrocken: abgelegte je UTC-Tag (Gewicht wie ein Einwurf); Wege zaehlen nicht,
    # die Antwort zaehlt als Beitrag
    braunbrocken_je_tag: Dict[date, int] = field(default_factory=dict)
    quests_je_tag: Dict[date, int] = field(default_factory=dict)
    # Eigene Stimmen zu fremden Beitraegen je Tag ihrer letzten Aenderung.
    bewertungen_je_tag: Dict[date, int] = field(default_factory=dict)
    # Kontern-Haeppchen (Schalter haeppchen_punkte): schon gewichtete Punkte je Montag der
    # geuebten Woche; ohne Tagesdeckel, gedeckelt ist es je Woche und Art (eines).
    haeppchen_punkte_je_tag: Dict[date, int] = field(default_factory=dict)
    # Gleich gewaehlte Themen (Schalter themen_gemeinsam): schon gewichtet und je Woche
    # gedeckelt (domain/themen_stimmen.py), darum ohne Tagesdeckel
    themen_punkte_je_tag: Dict[date, int] = field(default_factory=dict)


@dataclass(frozen=True)
class Punktestand:
    tun: int
    quests: int
    wirkung: int
    # False: Das Konto sammelt keine Punkte (Startkonto, keine geltende
    # Art.-9-Einwilligung). Dann gibt es keinen Punktestand, nicht nur 0 (#352).
    sammelt: bool = True
    # False: Eine Quelle liess sich nicht lesen (etwa die Team-Quests), die Summe ist zu
    # niedrig. Die eigene Anzeige zeigt sie trotzdem; die Rangliste merkt sie sich nicht
    # und laesst die Person bis zum naechsten Abruf aus, statt sie zu tief einzureihen.
    vollstaendig: bool = True
    # Davon fuers Bewerten fremder Beitraege (schon in ``tun`` enthalten): nur fuer die
    # eigene Aufschluesselung auf der Seite Fortschritt, aendert die Summe nicht.
    bewertungen: int = 0

    @property
    def gesamt(self) -> int:
        return self.tun + self.quests + self.wirkung


def punkte_berechnen(daten: Wirkungsdaten, gewichte: Punktegewichte) -> Punktestand:
    tage = (
        set(daten.beitraege_je_tag)
        | set(daten.einwuerfe_ausformuliert_je_tag)
        | set(daten.braunbrocken_je_tag)
    )
    tun = sum(
        min(
            gewichte.deckel_tun_je_tag,
            daten.beitraege_je_tag.get(tag, 0) * gewichte.beitrag
            + (
                daten.einwuerfe_ausformuliert_je_tag.get(tag, 0)
                + daten.braunbrocken_je_tag.get(tag, 0)
            )
            * gewichte.einwurf_ausformuliert,
        )
        for tag in tage
    )
    bewertungen = sum(
        min(gewichte.deckel_bewertungen_je_tag, anzahl * gewichte.bewertung)
        for anzahl in daten.bewertungen_je_tag.values()
    )
    tun += bewertungen + sum(daten.themen_punkte_je_tag.values())
    quests = sum(
        min(gewichte.deckel_quests_je_tag, anzahl * gewichte.quest)
        for anzahl in daten.quests_je_tag.values()
    ) + sum(daten.haeppchen_punkte_je_tag.values())
    wirkung = (
        daten.nutzungen * gewichte.nutzung + daten.zustimmungen * gewichte.zustimmung
    )
    return Punktestand(tun=tun, quests=quests, wirkung=wirkung, bewertungen=bewertungen)
