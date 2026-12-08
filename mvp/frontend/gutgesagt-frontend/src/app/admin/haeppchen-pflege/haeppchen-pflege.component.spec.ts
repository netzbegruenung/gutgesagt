import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';

import { HaeppchenPflegeComponent, tagePlus, wocheText } from './haeppchen-pflege.component';
import { HaeppchenAdminListe, HaeppchenService } from '../../services/haeppchen.service';
import { WOCHE, inhalt } from '../../haeppchen/haeppchen-test-daten';

function liste(extra: Partial<HaeppchenAdminListe> = {}): HaeppchenAdminListe {
  return {
    haeppchen: [{ woche: WOCHE, art: 'antworten', inhalt: inhalt() }],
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
    vorlagen: { antworten: inhalt(), nachfragen: inhalt('🔧 Frag nach dem Wie.'), einladen: inhalt('🌱 Lad ein.') },
    ...extra,
  };
}

describe('HaeppchenPflegeComponent: Häppchen je Woche und Art', () => {
  let fixture: ComponentFixture<HaeppchenPflegeComponent>;
  let service: jasmine.SpyObj<HaeppchenService>;
  let snack: jasmine.SpyObj<MatSnackBar>;
  let dialog: jasmine.SpyObj<MatDialog>;

  beforeEach(() => {
    service = jasmine.createSpyObj<HaeppchenService>('HaeppchenService', ['liste', 'festlegen', 'entfernen', 'freigeben']);
    service.liste.and.returnValue(of(liste()));
    snack = jasmine.createSpyObj<MatSnackBar>('MatSnackBar', ['open']);
    TestBed.configureTestingModule({
      imports: [HaeppchenPflegeComponent],
      providers: [provideNoopAnimations(), { provide: HaeppchenService, useValue: service }],
    });
    TestBed.overrideProvider(MatSnackBar, { useValue: snack });
    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    TestBed.overrideProvider(MatDialog, { useValue: dialog });
    fixture = TestBed.createComponent(HaeppchenPflegeComponent);
  });

  it('Wochen als Montage, lesbar', () => {
    expect(tagePlus('2026-12-28', 7)).toBe('2027-01-04');
    expect(wocheText('2026-12-07')).toBe('Woche ab Mo 07.12.2026');
  });

  it('listet die Häppchen und den Schalterstand', fakeAsync(() => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelectorAll('[data-testid="haeppchen-eintrag"]').length).toBe(1);
    expect(el.textContent).toContain('Schalter: aus');
    expect(fixture.componentInstance.wochen.length).toBe(8);
    fixture.destroy();
    tick(60_000);
  }));

  it('Entwurf: Status und genau ein Klick zum Freigeben (#933)', fakeAsync(() => {
    service.liste.and.returnValue(of(liste({ haeppchen: [{ woche: WOCHE, art: 'antworten', inhalt: inhalt(), freigegeben: false }] })));
    service.freigeben.and.returnValue(of(liste({ haeppchen: [{ woche: WOCHE, art: 'antworten', inhalt: inhalt(), freigegeben: true }] })));
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[data-testid="haeppchen-status"]')?.textContent?.trim()).toBe('Entwurf');
    (el.querySelector('[data-testid="haeppchen-freigeben"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(service.freigeben).toHaveBeenCalledWith(WOCHE, 'antworten', jasmine.objectContaining({ regel: '🌱 Sag, wofür du bist.' }));
    expect(el.querySelector('[data-testid="haeppchen-status"]')?.textContent?.trim()).toBe('Freigegeben');
    expect(el.querySelector('[data-testid="haeppchen-freigeben"]')).toBeNull();
    fixture.destroy();
    tick(60_000);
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
    fixture.destroy();
    tick(60_000);
  }));

  it('Vorlage füllt das Formular, Speichern schickt Woche, Art und Inhalt', fakeAsync(() => {
    fixture.detectChanges();
    const c = fixture.componentInstance;
    expect(c.vollstaendig()).toBeFalse();
    c.art = 'nachfragen';
    c.vorlage();
    expect(c.inhalt.regel).toBe('🔧 Frag nach dem Wie.');
    expect(c.vollstaendig()).toBeTrue();
    service.festlegen.and.returnValue(of(liste()));
    c.speichern();
    expect(service.festlegen).toHaveBeenCalledWith(WOCHE, 'nachfragen', jasmine.objectContaining({ regel: '🔧 Frag nach dem Wie.' }));
    expect(snack.open).toHaveBeenCalled();
    fixture.destroy();
    tick(60_000);
  }));

  it('zeigt den Prüftext des Servers bei 422', fakeAsync(() => {
    fixture.detectChanges();
    const c = fixture.componentInstance;
    c.vorlage();
    service.festlegen.and.returnValue(throwError(() => ({ status: 422, error: { detail: 'Bitte prüfen: regel: fehlt.' } })));
    c.speichern();
    expect(snack.open).toHaveBeenCalledWith('Bitte prüfen: regel: fehlt.', 'OK', jasmine.any(Object));
    fixture.destroy();
    tick(60_000);
  }));

  it('Masche mit Motiv aus der Emoji-Liste und Hilfe: Felder, gespeichert im Inhalt, leer als null', fakeAsync(() => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[data-testid="haeppchen-masche"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="haeppchen-hilfe"]')).not.toBeNull();
    expect(el.querySelector('app-motiv-auswahl')).not.toBeNull();
    const c = fixture.componentInstance;
    c.vorlage();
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
    fixture.destroy();
    tick(60_000);
  }));

  it('Motiv ohne Masche wird nicht mitgeschickt', fakeAsync(() => {
    fixture.detectChanges();
    const c = fixture.componentInstance;
    c.vorlage();
    c.inhalt.masche = ' ';
    c.inhalt.masche_motiv = '🎭';
    service.festlegen.and.returnValue(of(liste()));
    c.speichern();
    expect(service.festlegen).toHaveBeenCalledWith(WOCHE, 'antworten', jasmine.objectContaining({ masche: null, masche_motiv: null }));
    fixture.destroy();
    tick(60_000);
  }));
});
