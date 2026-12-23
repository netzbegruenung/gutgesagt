import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';

import { HaeppchenPflegeComponent, tagePlus, wocheKurz, wocheText } from './haeppchen-pflege.component';
import { SaalSpruecheComponent } from '../saal-sprueche/saal-sprueche.component';
import { Component } from '@angular/core';
import { HaeppchenAdminListe, HaeppchenService } from '../../services/haeppchen.service';
import { WOCHE, inhalt } from '../../haeppchen/haeppchen-test-daten';

function liste(extra: Partial<HaeppchenAdminListe> = {}): HaeppchenAdminListe {
  return {
    haeppchen: [{ woche: WOCHE, art: 'antworten', inhalt: inhalt(), freigegeben: true }],
    schalter_wirksam: false,
    woche: WOCHE,
    arten: ['antworten', 'nachfragen', 'einladen'],
    grenzen: { kontext: 40, aussage: 200, antwort: 200, urteil: 40, etikett: 30, restsatz: 120, regel: 60, beispiel: 120, warum_begriff: 60, warum: 1200, quelle: 200, masche: 40, hilfe: 120 },
    motive: [
      { schluessel: '🎭', name: 'Masken', kategorie: 'aktivitaeten' },
      { schluessel: '💸', name: 'Geld mit Flügeln', kategorie: 'gegenstaende' },
    ],
    motiv_kategorien: [
      { schluessel: 'aktivitaeten', name: 'Aktivitäten' },
      { schluessel: 'gegenstaende', name: 'Gegenstände' },
    ],
    vorlagen: { antworten: inhalt(), nachfragen: inhalt('🔧 Frag nach dem Wie.'), einladen: null },
    vorrat_uebrig: { antworten: 1, nachfragen: 1, einladen: 0 },
    ...extra,
  };
}

/** Die Saal-Sprüche haben eine eigene Spec; hier ohne eigene Abrufe. */
@Component({ selector: 'app-saal-sprueche', standalone: true, template: '<p>Saal-Sprüche-Liste</p>' })
class SaalSpruecheStubComponent {}

describe('HaeppchenPflegeComponent: Seite „Häppchen“', () => {
  let fixture: ComponentFixture<HaeppchenPflegeComponent>;
  let service: jasmine.SpyObj<HaeppchenService>;
  let snack: jasmine.SpyObj<MatSnackBar>;
  let dialog: jasmine.SpyObj<MatDialog>;
  const el = () => fixture.nativeElement as HTMLElement;
  const zeile = (art: string) => el().querySelector(`[data-testid="haeppchen-eintrag"][data-art="${art}"]`) as HTMLElement;

  beforeEach(() => {
    service = jasmine.createSpyObj<HaeppchenService>('HaeppchenService', ['liste', 'festlegen', 'entfernen', 'freigeben', 'ausVorrat']);
    service.liste.and.returnValue(of(liste()));
    snack = jasmine.createSpyObj<MatSnackBar>('MatSnackBar', ['open']);
    TestBed.configureTestingModule({
      imports: [HaeppchenPflegeComponent],
      providers: [provideNoopAnimations(), { provide: HaeppchenService, useValue: service }],
    });
    TestBed.overrideComponent(HaeppchenPflegeComponent, {
      remove: { imports: [SaalSpruecheComponent] },
      add: { imports: [SaalSpruecheStubComponent] },
    });
    TestBed.overrideProvider(MatSnackBar, { useValue: snack });
    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    TestBed.overrideProvider(MatDialog, { useValue: dialog });
    fixture = TestBed.createComponent(HaeppchenPflegeComponent);
  });

  afterEach(fakeAsync(() => {
    fixture.destroy();
    tick(60_000);
  }));

  it('Wochen als Montage, lesbar', () => {
    expect(tagePlus('2026-12-28', 7)).toBe('2027-01-04');
    expect(wocheText('2026-12-07')).toBe('Woche ab Mo 07.12.2026');
    expect(wocheKurz('2026-12-07')).toBe('ab 07.12.');
  });

  it('Tür zu bei Schalter aus, je Art eine Zeile, die nächsten vier Wochen', fakeAsync(() => {
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="tuer"]')!.textContent).toContain('Kein Häppchen in der Tür „Üben“');
    expect(el().querySelector('[data-testid="tuer-grund"]')!.textContent).toContain('Ein Häppchen freigeben');
    expect(el().querySelectorAll('[data-testid="haeppchen-eintrag"]').length).toBe(3);
    expect(zeile('antworten').querySelector('[data-testid="haeppchen-status"]')!.textContent!.trim()).toBe('Freigegeben');
    expect(zeile('nachfragen').querySelector('[data-testid="haeppchen-status"]')!.textContent!.trim()).toBe('leer');
    expect(el().querySelectorAll('[data-testid="naechste-woche"]').length).toBe(4);
    expect(fixture.componentInstance.naechsteWochen[0]).toBe('2026-12-14');
    // Das lange Formular erst bei „Bearbeiten“
    expect(el().querySelector('[data-testid="haeppchen-formular"]')).toBeNull();
  }));

  it('Tür offen mit Schalter an und einem freigegebenen Häppchen', fakeAsync(() => {
    service.liste.and.returnValue(of(liste({ schalter_wirksam: true })));
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="tuer"]')!.textContent).toContain('Häppchen ist in der Tür „Üben“');
  }));

  it('Entwurf: genau ein Klick zum Freigeben (#933)', fakeAsync(() => {
    service.liste.and.returnValue(of(liste({ haeppchen: [{ woche: WOCHE, art: 'antworten', inhalt: inhalt(), freigegeben: false }] })));
    service.freigeben.and.returnValue(of(liste({ haeppchen: [{ woche: WOCHE, art: 'antworten', inhalt: inhalt(), freigegeben: true }] })));
    fixture.detectChanges();
    expect(zeile('antworten').querySelector('[data-testid="haeppchen-status"]')!.textContent!.trim()).toBe('Entwurf');
    (zeile('antworten').querySelector('[data-testid="haeppchen-freigeben"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(service.freigeben).toHaveBeenCalledWith(WOCHE, 'antworten', jasmine.objectContaining({ regel: '🌱 Sag, wofür du bist.' }));
    expect(zeile('antworten').querySelector('[data-testid="haeppchen-status"]')!.textContent!.trim()).toBe('Freigegeben');
    expect(zeile('antworten').querySelector('[data-testid="haeppchen-freigeben"]')).toBeNull();
    tick();
  }));

  it('Schnellweg „Vorlage nehmen + freigeben“ nur mit Vorrat', fakeAsync(() => {
    service.ausVorrat.and.returnValue(of(liste({
      haeppchen: [
        { woche: WOCHE, art: 'antworten', inhalt: inhalt(), freigegeben: true },
        { woche: WOCHE, art: 'nachfragen', inhalt: inhalt('🔧 Frag nach dem Wie.'), freigegeben: true },
      ],
      vorlagen: { antworten: inhalt(), nachfragen: null, einladen: null },
    })));
    fixture.detectChanges();
    expect(zeile('einladen').querySelector('[data-testid="haeppchen-vorrat"]')).toBeNull();
    expect(zeile('einladen').querySelector('[data-testid="vorrat-leer"]')).not.toBeNull();
    (zeile('nachfragen').querySelector('[data-testid="haeppchen-vorrat"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(service.ausVorrat).toHaveBeenCalledWith(WOCHE, 'nachfragen');
    expect(zeile('nachfragen').querySelector('[data-testid="haeppchen-status"]')!.textContent!.trim()).toBe('Freigegeben');
    tick();
  }));

  it('leere Zeile zeigt die Vorlage, die der Schnellweg nähme', fakeAsync(() => {
    fixture.detectChanges();
    expect(zeile('nachfragen').querySelector('[data-testid="vorrat-vorschau"]')!.textContent).toContain('Vorlage:');
    expect(zeile('einladen').querySelector('[data-testid="vorrat-vorschau"]')).toBeNull();
    expect(zeile('antworten').querySelector('[data-testid="vorrat-vorschau"]')).toBeNull();
  }));

  it('Entwurf einer künftigen Woche aus dem Formular freigeben, Fokus danach auf dem Chip', fakeAsync(() => {
    const naechste = '2026-12-14';
    const entwurf = { woche: naechste, art: 'einladen' as const, inhalt: inhalt(), freigegeben: false };
    service.liste.and.returnValue(of(liste({ haeppchen: [entwurf] })));
    service.freigeben.and.returnValue(of(liste({ haeppchen: [{ ...entwurf, freigegeben: true }] })));
    fixture.detectChanges();
    fixture.componentInstance.bearbeiten(naechste, 'einladen');
    fixture.detectChanges();
    tick();
    (el().querySelector('[data-testid="formular-freigeben"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    tick();
    expect(service.freigeben).toHaveBeenCalledWith(naechste, 'einladen', jasmine.any(Object));
    expect(el().querySelector('[data-testid="haeppchen-formular"]')).toBeNull();
    expect(document.activeElement?.id).toBe(`haeppchen-chip-${naechste}-einladen`);
  }));

  it('leeres Formular einer künftigen Woche bietet den Schnellweg', fakeAsync(() => {
    service.ausVorrat.and.returnValue(of(liste()));
    fixture.detectChanges();
    fixture.componentInstance.bearbeiten('2026-12-14', 'nachfragen');
    fixture.detectChanges();
    tick();
    expect(el().querySelector('[data-testid="formular-freigeben"]')).toBeNull();
    (el().querySelector('[data-testid="formular-vorrat"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    tick();
    expect(service.ausVorrat).toHaveBeenCalledWith('2026-12-14', 'nachfragen');
  }));

  it('Formular eines freigegebenen Häppchens sagt, dass Speichern es zum Entwurf macht', fakeAsync(() => {
    fixture.detectChanges();
    fixture.componentInstance.bearbeiten(WOCHE, 'antworten');
    fixture.detectChanges();
    tick();
    expect(el().querySelector('[data-testid="hinweis-frei"]')).not.toBeNull();
    expect(el().querySelector('[data-testid="formular-freigeben"]')).toBeNull();
    expect(el().querySelector('[data-testid="formular-vorrat"]')).toBeNull();
  }));

  it('Saal-Sprüche bleiben erreichbar, wenn die Häppchen-Liste nicht lädt', fakeAsync(() => {
    service.liste.and.returnValue(throwError(() => ({ status: 500 })));
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="saal-sprueche-aufklapper"]')).not.toBeNull();
  }));

  it('Schnellweg: Fehlertext des Servers und neu geladene Liste', fakeAsync(() => {
    service.ausVorrat.and.returnValue(throwError(() => ({ status: 409, error: { detail: 'Für diese Woche und Art gibt es schon ein Häppchen.' } })));
    fixture.detectChanges();
    fixture.componentInstance.ausVorrat(WOCHE, 'nachfragen');
    expect(snack.open).toHaveBeenCalledWith('Für diese Woche und Art gibt es schon ein Häppchen.', 'OK', jasmine.any(Object));
    expect(service.liste).toHaveBeenCalledTimes(2);
  }));

  it('Bearbeiten öffnet das Formular mit dem Inhalt, Abbrechen schließt es', fakeAsync(() => {
    fixture.detectChanges();
    const c = fixture.componentInstance;
    c.bearbeiten(WOCHE, 'antworten');
    fixture.detectChanges();
    tick();
    expect(el().querySelector('[data-testid="haeppchen-formular"]')).not.toBeNull();
    expect(c.inhalt.regel).toBe('🌱 Sag, wofür du bist.');
    expect(document.activeElement?.id).toBe('formular-titel');
    (el().querySelector('[data-testid="haeppchen-abbrechen"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="haeppchen-formular"]')).toBeNull();
  }));

  it('Chip der nächsten Woche öffnet ein leeres Formular für diese Woche', fakeAsync(() => {
    fixture.detectChanges();
    (el().querySelector('[data-testid="naechste-woche"] .chip') as HTMLButtonElement).click();
    fixture.detectChanges();
    tick();
    expect(fixture.componentInstance.bearbeitet).toEqual({ woche: '2026-12-14', art: 'antworten' });
    expect(fixture.componentInstance.inhalt.aussage).toBe('');
  }));

  it('Entfernen erst nach Rückfrage', fakeAsync(() => {
    fixture.detectChanges();
    const c = fixture.componentInstance;
    service.entfernen.and.returnValue(of(undefined));
    dialog.open.and.returnValue({ afterClosed: () => of(false) } as unknown as MatDialogRef<unknown>);
    c.entfernen(c.liste!.haeppchen[0]);
    expect(service.entfernen).not.toHaveBeenCalled();
    dialog.open.and.returnValue({ afterClosed: () => of(true) } as unknown as MatDialogRef<unknown>);
    c.entfernen(c.liste!.haeppchen[0]);
    expect(service.entfernen).toHaveBeenCalledWith(WOCHE, 'antworten');
  }));

  it('sagt bei einem Häppchen aus einer Einreichung, was Zurückziehen löscht', fakeAsync(() => {
    const hinweise = () => el().querySelectorAll('[data-testid="eingereicht-hinweis"], [data-testid="formular-eingereicht"]');
    fixture.detectChanges();
    expect(hinweise().length).toBe(0);
    fixture.componentInstance.liste = liste({
      haeppchen: [{ woche: WOCHE, art: 'antworten', inhalt: inhalt(), freigegeben: true, eingereicht: true }],
    });
    fixture.componentInstance.bearbeiten(WOCHE, 'antworten');
    fixture.detectChanges();
    expect(Array.from(hinweise(), (h) => h.textContent)).toEqual(
      Array(2).fill('Aus einer Einreichung. Zurückziehen löscht auch deine Änderungen.'),
    );
    tick();
  }));

  it('eingereichte früherer Wochen: zugeklappt, nur mit Entfernen', fakeAsync(() => {
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="eingereichte-fruehere"]')).toBeNull();
    const alt = { woche: '2026-11-30', art: 'einladen' as const, inhalt: inhalt(), freigegeben: true, eingereicht: true };
    fixture.componentInstance.liste = liste({ eingereichte_fruehere: [alt] });
    fixture.detectChanges();
    const eintrag = el().querySelector('[data-testid="eingereicht-frueher"]')!;
    expect(eintrag.textContent).toContain('Woche ab Mo 30.11.2026');
    service.entfernen.and.returnValue(of(undefined));
    dialog.open.and.returnValue({ afterClosed: () => of(true) } as unknown as MatDialogRef<unknown>);
    eintrag.querySelector('button')!.click();
    expect(service.entfernen).toHaveBeenCalledOnceWith('2026-11-30', 'einladen');
    tick();
  }));

  it('Vorlage füllt das Formular, Speichern schickt Woche, Art und Inhalt und schließt', fakeAsync(() => {
    fixture.detectChanges();
    const c = fixture.componentInstance;
    c.bearbeiten('2026-12-14', 'nachfragen');
    expect(c.vollstaendig()).toBeFalse();
    c.vorlage();
    expect(c.inhalt.regel).toBe('🔧 Frag nach dem Wie.');
    expect(c.vollstaendig()).toBeTrue();
    service.festlegen.and.returnValue(of(liste()));
    c.speichern();
    expect(service.festlegen).toHaveBeenCalledWith('2026-12-14', 'nachfragen', jasmine.objectContaining({ regel: '🔧 Frag nach dem Wie.' }));
    expect(snack.open).toHaveBeenCalled();
    expect(c.bearbeitet).toBeNull();
    tick();
  }));

  it('ohne Vorauswahl bei „Wirkt am besten“: gespeichert wird erst nach eigener Wahl', fakeAsync(() => {
    fixture.detectChanges();
    const c = fixture.componentInstance;
    const knopf = () => el().querySelector<HTMLButtonElement>('[data-testid="haeppchen-formular"] button[type="submit"]')!;
    c.bearbeiten('2026-12-14', 'nachfragen');
    expect(c.inhalt.beste).toBeNull();
    c.inhalt = { ...inhalt(), beste: null };
    fixture.detectChanges();
    tick();
    fixture.detectChanges();
    expect(knopf().disabled).toBeTrue();
    const hinweis = () => el().querySelector('[data-testid="beste-fehlt"]');
    const auswahl = el().querySelector('mat-select[name="beste"]')!;
    expect(hinweis()!.textContent).toBe('Wähl noch, welche Antwort am besten wirkt.');
    expect(auswahl.getAttribute('aria-describedby')).toContain(hinweis()!.id);
    c.speichern();
    expect(service.festlegen).not.toHaveBeenCalled();

    c.inhalt.beste = 'c';
    fixture.detectChanges();
    expect(knopf().disabled).toBeFalse();
    expect(hinweis()).toBeNull();
    expect(auswahl.getAttribute('aria-describedby') ?? '').not.toContain('beste-fehlt');
    service.festlegen.and.returnValue(of(liste()));
    c.speichern();
    expect(service.festlegen).toHaveBeenCalledWith('2026-12-14', 'nachfragen', jasmine.objectContaining({ beste: 'c' }));
    tick();
  }));

  it('zeigt den Prüftext des Servers bei 422 und lässt das Formular offen', fakeAsync(() => {
    fixture.detectChanges();
    const c = fixture.componentInstance;
    c.bearbeiten(WOCHE, 'antworten');
    service.festlegen.and.returnValue(throwError(() => ({ status: 422, error: { detail: 'Bitte prüfen: regel: fehlt.' } })));
    c.speichern();
    expect(snack.open).toHaveBeenCalledWith('Bitte prüfen: regel: fehlt.', 'OK', jasmine.any(Object));
    expect(c.bearbeitet).not.toBeNull();
    tick();
  }));

  it('Masche mit Motiv aus der Emoji-Liste und Hilfe: Felder, gespeichert im Inhalt, leer als null', fakeAsync(() => {
    fixture.detectChanges();
    const c = fixture.componentInstance;
    c.bearbeiten(WOCHE, 'antworten');
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="haeppchen-masche"]')).not.toBeNull();
    expect(el().querySelector('[data-testid="haeppchen-hilfe"]')).not.toBeNull();
    expect(el().querySelector('app-motiv-auswahl')).not.toBeNull();
    c.inhalt.masche = 'Angst vor Kosten';
    c.inhalt.masche_motiv = '💸';
    c.inhalt.hilfe = '';
    service.festlegen.and.returnValue(of(liste()));
    c.speichern();
    expect(service.festlegen).toHaveBeenCalledWith(
      WOCHE,
      'antworten',
      jasmine.objectContaining({ masche: 'Angst vor Kosten', masche_motiv: '💸', hilfe: null }),
    );
    tick();
  }));

  it('Motiv ohne Masche wird nicht mitgeschickt', fakeAsync(() => {
    fixture.detectChanges();
    const c = fixture.componentInstance;
    c.bearbeiten(WOCHE, 'antworten');
    c.inhalt.masche = ' ';
    c.inhalt.masche_motiv = '🎭';
    service.festlegen.and.returnValue(of(liste()));
    c.speichern();
    expect(service.festlegen).toHaveBeenCalledWith(WOCHE, 'antworten', jasmine.objectContaining({ masche: null, masche_motiv: null }));
    tick();
  }));

  it('Saal-Sprüche eingeklappt; ihre Liste lädt erst beim Aufklappen', fakeAsync(() => {
    fixture.detectChanges();
    const details = el().querySelector('[data-testid="saal-sprueche-aufklapper"]') as HTMLDetailsElement;
    expect(details.open).toBeFalse();
    expect(el().querySelector('app-saal-sprueche')).toBeNull();
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
    fixture.detectChanges();
    expect(el().querySelector('app-saal-sprueche')).not.toBeNull();
  }));
});
