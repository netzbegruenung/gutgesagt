import { TestBed } from '@angular/core/testing';

import { HAEPPCHEN_ARTEN } from '../services/haeppchen.service';
import { HAEPPCHEN_GERAET } from '../shared/geraetespeicher-schalter';
import {
  HAEPPCHEN_SCHLUESSEL,
  HaeppchenGeraet,
  WOCHEN_GEMERKT,
  einstiegsArt,
  haeppchenGeraetEntfernen,
  naechsteArt,
} from './haeppchen-geraet';

describe('HaeppchenGeraet: Spickzettel und Stand nur im Browser', () => {
  function geraet(aktiv = true): HaeppchenGeraet {
    TestBed.configureTestingModule({ providers: [{ provide: HAEPPCHEN_GERAET, useValue: aktiv }] });
    return TestBed.inject(HaeppchenGeraet);
  }

  beforeEach(() => localStorage.removeItem(HAEPPCHEN_SCHLUESSEL));
  afterEach(() => localStorage.removeItem(HAEPPCHEN_SCHLUESSEL));

  it('weiß, ob seit dem Montag dieser Woche ein Häppchen geübt ist', () => {
    const g = geraet();
    const mittwoch = new Date(2026, 11, 23); // Mi 23.12.2026, Montag 21.12.
    expect(g.dieseWocheGeuebt(mittwoch)).toBeFalse();
    g.geschafft('2026-12-14', HAEPPCHEN_ARTEN[0]);
    expect(g.dieseWocheGeuebt(mittwoch)).toBeFalse(); // Vorwoche zählt nicht
    g.geschafft('2026-12-21', HAEPPCHEN_ARTEN[0]);
    expect(g.dieseWocheGeuebt(mittwoch)).toBeTrue();
    expect(g.dieseWocheGeuebt(new Date(2026, 11, 27))).toBeTrue(); // Sonntag derselben Woche
    expect(g.dieseWocheGeuebt(new Date(2026, 11, 28))).toBeFalse(); // nächster Montag
  });

  it('„wie neu“ vergisst das Geübte, aber nicht den Spickzettel', () => {
    const g = geraet();
    g.regelMerken('Frag nach dem Wie.');
    g.geschafft('2026-12-21', HAEPPCHEN_ARTEN[0]);
    g.erledigtVergessen();
    expect(g.dieseWocheGeuebt(new Date(2026, 11, 23))).toBeFalse();
    expect(g.regeln()).toEqual(['Frag nach dem Wie.']);
  });

  it('weiß es ohne Speicher nicht (null)', () => {
    expect(geraet(false).dieseWocheGeuebt()).toBeNull();
  });

  it('legt eine Regel einmal in den Spickzettel, auch mit anderem Leerraum', () => {
    const g = geraet();
    expect(g.regelMerken('🌱 Sag, wofür du bist.')).toBeTrue();
    expect(g.regelMerken(' 🌱  sag, wofür du bist. ')).toBeFalse();
    expect(g.regelnImSpickzettel()).toBe(1);
  });

  it('„Entfernen“ nimmt die Regel heraus, auch mit anderem Leerraum', () => {
    const g = geraet();
    g.regelMerken('🌱 Sag, wofür du bist.');
    g.regelMerken('Frag nach dem Wie.');
    expect(g.regelEntfernen(' 🌱  sag, wofür du bist. ')).toBeTrue();
    expect(g.regelEntfernen('gibt es nicht')).toBeFalse();
    expect(g.regeln()).toEqual(['Frag nach dem Wie.']);
  });

  it('merkt geübte Arten je Woche und vergisst alte Wochen', () => {
    const g = geraet();
    for (let i = 0; i < WOCHEN_GEMERKT + 2; i++) {
      g.geschafft(`2026-${String(i + 1).padStart(2, '0')}-01`, 'antworten');
    }
    g.geschafft('2026-12-07', 'einladen');
    g.geschafft('2026-12-07', 'antworten');
    expect(g.erledigt('2026-12-07')).toEqual(['antworten', 'einladen']);
    expect(g.erledigt('2026-01-01')).toEqual([]);
    // „X geübt“ nur aus den gemerkten Wochen: 7 alte mit je einer Art plus diese Woche mit zwei
    expect(g.geuebt()).toBe(WOCHEN_GEMERKT - 1 + 2);
  });

  it('löscht beim Abmelden den ganzen Eintrag', () => {
    const g = geraet();
    g.geschafft('2026-12-07', 'antworten');
    haeppchenGeraetEntfernen();
    expect(localStorage.getItem(HAEPPCHEN_SCHLUESSEL)).toBeNull();
    expect(g.geuebt()).toBe(0);
  });

  it('merkt „Später“ nur für dieselbe Woche und löscht es nach dem Schaffen', () => {
    const g = geraet();
    g.spaeterMerken({ woche: '2026-12-07', art: 'antworten', schritt: 'verstehen', tipp: 'a' });
    expect(g.spaeter('2026-12-14')).toBeNull();
    expect(g.spaeter('2026-12-07')?.tipp).toBe('a');
    g.geschafft('2026-12-07', 'antworten');
    expect(g.spaeter('2026-12-07')).toBeNull();
  });

  it('übersteht kaputten Speicher', () => {
    localStorage.setItem(HAEPPCHEN_SCHLUESSEL, '{kaputt');
    const g = geraet();
    expect(g.regelnImSpickzettel()).toBe(0);
    localStorage.setItem(HAEPPCHEN_SCHLUESSEL, JSON.stringify({ regeln: [1, 'x'], erledigt: { quatsch: ['a'] }, spaeter: { art: 'quiz' } }));
    expect(g.regelnImSpickzettel()).toBe(1);
    expect(g.spaeter('2026-12-07')).toBeNull();
  });

  it('greift bei ausgeschaltetem Schalter nicht auf den Speicher zu', () => {
    const g = geraet(false);
    spyOn(localStorage, 'setItem').and.callThrough();
    spyOn(localStorage, 'getItem').and.callThrough();
    g.regelMerken('Regel');
    g.geschafft('2026-12-07', 'antworten');
    expect(localStorage.setItem).not.toHaveBeenCalled();
    expect(localStorage.getItem).not.toHaveBeenCalled();
  });

  it('Einstieg: erst der gemerkte Stand, dann die erste ungeübte, sonst die erste', () => {
    const alle = ['antworten', 'nachfragen', 'einladen'] as const;
    expect(einstiegsArt(alle, [], null)).toBe('antworten');
    expect(einstiegsArt(alle, ['antworten'], null)).toBe('nachfragen');
    expect(einstiegsArt(alle, [...alle], null)).toBe('antworten');
    expect(einstiegsArt(alle, [], { woche: 'w', art: 'einladen', schritt: 'waehlen', tipp: null })).toBe('einladen');
    expect(einstiegsArt([], [], null)).toBeNull();
  });

  it('„Noch eins?“: die nächste ungeübte nach dieser, sonst keine', () => {
    const alle = ['antworten', 'nachfragen', 'einladen'] as const;
    expect(naechsteArt(alle, ['antworten'], 'antworten')).toBe('nachfragen');
    expect(naechsteArt(alle, ['nachfragen'], 'nachfragen')).toBe('einladen');
    expect(naechsteArt(alle, ['einladen', 'antworten'], 'einladen')).toBe('nachfragen');
    expect(naechsteArt(alle, [...alle], 'einladen')).toBeNull();
    expect(naechsteArt(['antworten'], ['antworten'], 'antworten')).toBeNull();
  });
});
