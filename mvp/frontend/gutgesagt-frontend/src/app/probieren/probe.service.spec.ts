import { TestBed } from '@angular/core/testing';
import { PROBE_SCHLUESSEL } from './probe-speicher';
import { ProbeService } from './probe.service';

describe('ProbeService', () => {
  const kommentar = { art: 'kommentar' as const, titel: 'Im Altbau läuft sie längst', text: 'Verstehe ich, niemand will frieren.' };
  const einwurf = { art: 'einwurf' as const, link: 'https://example.org/a', hinweis: 'Drei Winter' };

  function dienst(): ProbeService {
    TestBed.resetTestingModule();
    return TestBed.inject(ProbeService);
  }

  beforeEach(() => sessionStorage.removeItem(PROBE_SCHLUESSEL));
  afterEach(() => sessionStorage.removeItem(PROBE_SCHLUESSEL));

  it('ohne Starten ist nichts aktiv und nichts gespeichert', () => {
    const probe = dienst();
    expect(probe.aktiv()).toBeFalse();
    expect(sessionStorage.getItem(PROBE_SCHLUESSEL)).toBeNull();
  });

  it('Starten legt den Schlüssel an, ohne Proben und ohne Karte', () => {
    const probe = dienst();
    probe.starten();
    expect(probe.aktiv()).toBeTrue();
    expect(probe.proben()).toEqual([]);
    expect(probe.hinweis()).toBeFalse();
    expect(sessionStorage.getItem(PROBE_SCHLUESSEL)).not.toBeNull();
  });

  it('die erste Probe zeigt die Karte einmal; eine zweite gleicher Art ersetzt die erste', () => {
    const probe = dienst();
    probe.starten();
    probe.ablegen(kommentar);
    expect(probe.hinweis()).toBeTrue();
    probe.ablegen({ ...kommentar, titel: 'Neu' });
    expect(probe.proben().length).toBe(1);
    expect(probe.proben()[0]).toEqual(jasmine.objectContaining({ titel: 'Neu' }));
  });

  it('der Stand überlebt einen neuen Start der App im selben Tab (Rückkehr von der Anmeldung)', () => {
    dienst().ablegen(einwurf);
    const nachher = dienst();
    expect(nachher.aktiv()).toBeTrue();
    expect(nachher.proben()).toEqual([einwurf]);
  });

  it('Verwerfen löscht den Schlüssel sofort', () => {
    const probe = dienst();
    probe.ablegen(kommentar);
    probe.ablegen(einwurf);
    probe.verwerfen();
    expect(sessionStorage.getItem(PROBE_SCHLUESSEL)).toBeNull();
    expect(probe.aktiv()).toBeFalse();
  });

  it('nach der letzten erledigten Probe ist der Schlüssel weg', () => {
    const probe = dienst();
    probe.ablegen(kommentar);
    probe.ablegen(einwurf);
    probe.erledigt('kommentar');
    expect(sessionStorage.getItem(PROBE_SCHLUESSEL)).not.toBeNull();
    probe.erledigt('einwurf');
    expect(sessionStorage.getItem(PROBE_SCHLUESSEL)).toBeNull();
  });

  it('„Fertig“ zeigt die Karte', () => {
    const probe = dienst();
    probe.starten();
    probe.fertig();
    expect(probe.hinweis()).toBeFalse(); // ohne Proben keine Karte
    probe.ablegen(kommentar);
    probe.fertig();
    expect(probe.hinweis()).toBeTrue();
  });
});
