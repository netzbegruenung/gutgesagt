import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';

import { TeamDuellComponent } from './team-duell.component';
import { DuellErgebnis, TeamDuell } from '../services/teams.service';
import { environment } from '../../environments/environment';
import { bestmarkeName, duellVorn, duellWimpel } from '../shared/duell-texte';

const URL = `${environment.baseUrl}/api/v1/teams`;
const PARTNER = { name: 'Lindenhof', motiv: '🦉', motiv_name: 'Eule', klasse: '25–99' };

function duell(teil: Partial<TeamDuell> = {}): TeamDuell {
  return {
    eingewilligt: true,
    kennung: 'team-duell-2026-12-10',
    text: 'Ich willige ein, dass meine Wirkung in den Duellwert von Team Nordhafen eingeht …',
    knopf_ja: 'Ja, mit ins Duell',
    knopf_nein: 'Nein, ohne Duell',
    laufend: { teilnahme: 'duell', partner: PARTNER, liste: 12, beantwortet: 7, thema_name: 'Wärmepumpe' },
    ergebnis: null,
    wimpel: 0,
    bestmarke_stufe: 0,
    bestmarke_neu: false,
    ...teil,
  };
}

function ergebnis(teil: Partial<DuellErgebnis> = {}): DuellErgebnis {
  return {
    woche: '2026-11-30',
    eigener_wert: 4,
    partner: PARTNER,
    partner_wert: 3.5,
    vorn: 'wir',
    abstand: 'knapp',
    doppelsieg: false,
    liste: 12,
    beantwortet: 10,
    ...teil,
  };
}

describe('TeamDuellComponent', () => {
  let fixture: ComponentFixture<TeamDuellComponent>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TeamDuellComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(), provideRouter([])],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function zeigen(d: TeamDuell): HTMLElement {
    fixture = TestBed.createComponent(TeamDuellComponent);
    fixture.componentRef.setInput('duell', d);
    fixture.componentRef.setInput('mitgliedschaftId', 'm1');
    fixture.componentRef.setInput('teamName', 'Nordhafen');
    fixture.componentRef.setInput('motiv', '⚓');
    fixture.componentRef.setInput('motivName', 'Anker');
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function q(el: HTMLElement, id: string): HTMLElement | null {
    return el.querySelector(`[data-testid="${id}"]`);
  }

  it('fragt mit dem Wortlaut vom Server und schickt dessen Kennung', () => {
    const el = zeigen(duell({ eingewilligt: null }));
    expect(q(el, 'duell-wortlaut')?.textContent).toContain('Duellwert von Team Nordhafen');
    expect(q(el, 'duell-ja')?.textContent?.trim()).toBe('Ja, mit ins Duell');
    // Gleich gewichtet: keiner der beiden Knöpfe ist gefüllt
    expect(q(el, 'duell-ja')?.className).toBe(q(el, 'duell-nein')?.className ?? '');
    expect(q(el, 'duell-nein')?.textContent?.trim()).toBe('Nein, ohne Duell');
    expect(q(el, 'duell-paar')).toBeNull();

    let ansage = '';
    fixture.componentInstance.geaendert.subscribe((a) => (ansage = a));
    q(el, 'duell-ja')!.click();
    const req = http.expectOne(`${URL}/meine/m1/duell`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ teilnehmen: true, wortlaut: 'team-duell-2026-12-10' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(ansage).toContain('Nordhafen');
  });

  it('meldet einen Fehler beim Speichern, die Frage bleibt', () => {
    const el = zeigen(duell({ eingewilligt: null }));
    let fehler = false;
    fixture.componentInstance.fehlgeschlagen.subscribe(() => (fehler = true));
    q(el, 'duell-nein')!.click();
    http.expectOne(`${URL}/meine/m1/duell`).flush(null, { status: 500, statusText: 'Fehler' });
    fixture.detectChanges();
    expect(fehler).toBeTrue();
    expect(q(el, 'duell-nein')).not.toBeNull();
  });

  it('nach Nein eine Zeile und auf Wunsch die Frage noch einmal', () => {
    const el = zeigen(duell({ eingewilligt: false }));
    expect(q(el, 'duell-ohne')).not.toBeNull();
    expect(q(el, 'duell-wortlaut')).toBeNull();
    q(el, 'duell-doch')!.click();
    fixture.detectChanges();
    expect(q(el, 'duell-wortlaut')).not.toBeNull();
  });

  it('zeigt während der Woche Partner und gemeinsamen Balken, nie einen Stand je Team', () => {
    const el = zeigen(duell());
    expect(q(el, 'duell-partner')?.textContent).toContain('Lindenhof');
    expect(q(el, 'duell-paar')?.textContent).toContain('25–99');
    expect(q(el, 'duell-gemeinsam')?.textContent).toContain('Zusammen 7 von 12 beantwortet');
    expect(q(el, 'duell-gemeinsam')?.textContent).toContain('Wärmepumpe');
    const balken = el.querySelector('[data-testid="duell-gemeinsam"] .duell-balken i') as HTMLElement;
    expect(balken.style.width).toBe('58%');
    expect(q(el, 'duell-vorn')).toBeNull();
    expect(q(el, 'duell-los')?.getAttribute('href')).toBe('/hier-fehlt-eine-antwort');
    // Kein Countdown, kein „verloren“
    expect(el.textContent).not.toMatch(/verloren|noch \d+ (Tage|Stunden)/);
  });

  it('zeigt nach Wochenende erst das Gemeinsame, dann wer knapp vorn lag', () => {
    const el = zeigen(duell({ ergebnis: ergebnis({ vorn: 'partner' }) }));
    expect(q(el, 'duell-zusammen')?.textContent).toContain('Zusammen 10 von 12 beantwortet');
    expect(q(el, 'duell-vorn')?.textContent).toBe('Diesmal lag Lindenhof knapp vorn, je Mitglied gerechnet.');
    const balken = el.querySelectorAll('.duell-vergleich .duell-balken');
    expect(balken[0].getAttribute('aria-label')).toBe('Nordhafen: 4 je Mitglied');
    expect(balken[1].getAttribute('aria-label')).toBe('Lindenhof: 3,5 je Mitglied');
    expect((balken[0].querySelector('i') as HTMLElement).style.width).toBe('100%');
    expect((balken[1].querySelector('i') as HTMLElement).style.width).toBe('88%');
    expect(el.textContent).not.toContain('verloren');
  });

  it('feiert den Doppelsieg statt der Summe', () => {
    const el = zeigen(duell({ ergebnis: ergebnis({ doppelsieg: true, beantwortet: 12 }), wimpel: 3 }));
    expect(q(el, 'duell-doppelsieg')?.textContent).toContain('Doppelsieg: zusammen alle 12 beantwortet!');
    expect(q(el, 'duell-zusammen')).toBeNull();
    // Beide haben gewonnen: kein „lag vorn“
    expect(q(el, 'duell-vorn')).toBeNull();
    expect(q(el, 'duell-wimpel')?.textContent).toContain('3 Wimpel diese Saison');
  });

  it('kleines Team: gegen die Bestmarke, Stufen ohne Zahl, neue Stufe hervorgehoben', () => {
    const el = zeigen(
      duell({
        laufend: { teilnahme: 'bestmarke', partner: null, liste: 0, beantwortet: 0, thema_name: null },
        ergebnis: null,
        bestmarke_stufe: 3,
        bestmarke_neu: true,
      }),
    );
    expect(q(el, 'duell-bestmarke')).not.toBeNull();
    expect(q(el, 'duell-paar')).toBeNull();
    expect(q(el, 'duell-zusammen')).toBeNull();
    expect(el.querySelector('.duell-vergleich')).toBeNull();
    const stufen = q(el, 'duell-stufen')!;
    expect(stufen.textContent).toContain('Neue Bestmarke: Busch!');
    expect(stufen.querySelectorAll('.duell-stufe.erreicht').length).toBe(3);
    expect(stufen.querySelectorAll('.duell-stufe.neu').length).toBe(1);
    expect(stufen.textContent).not.toMatch(/\d/);
  });

  it('wartet: ein Satz, kein Partner', () => {
    const el = zeigen(duell({ laufend: { teilnahme: 'wartet', partner: null, liste: 0, beantwortet: 0, thema_name: null } }));
    expect(q(el, 'duell-wartet')?.textContent).toContain('sobald genug mitmachen');
    expect(q(el, 'duell-paar')).toBeNull();
  });

  it('ein Ergebnis ohne Partner zeigt nichts', () => {
    const el = zeigen(duell({ ergebnis: ergebnis({ partner: null, partner_wert: null, vorn: null }) }));
    expect(q(el, 'duell-ergebnis')).toBeNull();
  });

  it('nimmt die Einwilligung zurück', () => {
    const el = zeigen(duell());
    q(el, 'duell-zurueck')!.click();
    const req = http.expectOne(`${URL}/meine/m1/duell`);
    expect(req.request.body).toEqual({ teilnehmen: false, wortlaut: 'team-duell-2026-12-10' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    expect(q(el, 'duell-ohne')).not.toBeNull();
  });
});

describe('Duell-Texte', () => {
  it('sagt vorn, gleichauf und deutlich ohne Wertung', () => {
    expect(duellVorn('wir', 'deutlich', 'X')).toBe('Je Mitglied lagt ihr deutlich vorn.');
    expect(duellVorn('gleichauf', null, 'X')).toBe('Je Mitglied gleichauf mit X.');
    expect(duellVorn(null, null, 'X')).toBeNull();
  });

  it('Wimpel und Stufen', () => {
    expect(duellWimpel(1)).toBe('1 Wimpel diese Saison');
    expect(bestmarkeName(1)).toBe('Keim');
    expect(bestmarkeName(5)).toBe('Wald');
    expect(bestmarkeName(0)).toBeNull();
  });
});
