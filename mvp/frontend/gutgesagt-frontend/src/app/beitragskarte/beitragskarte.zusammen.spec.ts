import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, provideRouter } from '@angular/router';
import { By } from '@angular/platform-browser';
import { BehaviorSubject } from 'rxjs';

import { BeitragskarteComponent } from './beitragskarte.component';
import { KartenAktionenComponent } from './karten-aktionen/karten-aktionen.component';
import { KartenDaten, ausEinwurf, ausSuchergebnis } from './karten-daten';
import { AuthService, UserInfo } from '../auth/auth.service';
import { ContentService } from '../services/content.service';
import { Einwurf, Satz } from '../services/einwurf.service';
import { FunktionenService } from '../services/funktionen.service';
import { LoggingService } from '../services/logging.service';
import { UsageTrackingService } from '../services/usage-tracking.service';
import { VotingService } from '../services/voting.service';
import { MeilensteinHinweisService } from '../meine-beitraege/meilenstein-hinweis.service';

/**
 * Zusammen-Paket (Zusammen-Review 28.11.2026): an der Einwurf-Karte die Personen an den
 * Saetzen und das Band Fund · Satz · Beitrag (C1). „Weiterschreiben“ stand nach A2 als Link
 * an der Karte; seit Variante A (09.12.) ist es der erste Eintrag im ⋮-Menue.
 */
describe('Beitragskarte: Zusammen-Paket', () => {
  const ID = '123e4567-e89b-12d3-a456-426614174877';
  let fixture: ComponentFixture<BeitragskarteComponent>;
  let auth: jasmine.SpyObj<AuthService>;
  let userInfo$: BehaviorSubject<UserInfo | null>;

  function angemeldet(ja: boolean): void {
    const info = (ja ? { isAuthenticated: true, userId: 'kim' } : { isAuthenticated: false }) as UserInfo;
    auth.getUserInfo.and.returnValue(info);
    userInfo$.next(info);
  }

  function zeigen(daten: KartenDaten, inputs: Record<string, unknown> = {}): HTMLElement {
    fixture = TestBed.createComponent(BeitragskarteComponent);
    fixture.componentRef.setInput('daten', daten);
    for (const [name, wert] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, wert);
    }
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  function satz(id: string, sentence: string, felder: Partial<Satz> = {}): Satz {
    return { id, user_id: null, sentence, updated_at: '2026-11-28T10:00:00Z', ...felder };
  }

  function einwurf(felder: Partial<Einwurf> = {}): KartenDaten {
    return ausEinwurf({
      id: 'e-1',
      content: 'Reel über Windräder',
      url: 'https://www.instagram.com/reel/ABC/',
      image_url: null,
      submitted_by: null,
      source_channel: 'web',
      status: 'open',
      created_at: '2026-11-28T09:00:00Z',
      drafts: [],
      links: [],
      ...felder,
    } as Einwurf);
  }

  function beitrag(felder: Record<string, unknown> = {}): KartenDaten {
    return ausSuchergebnis({
      score: 0.9,
      statement_text: null,
      statement_similarity_score: null,
      reply_relevance: null,
      user_vote: null,
      commentary_result: {
        id: ID,
        text: 'Windräder schützen Vögel, weil sie den Klimawandel bremsen.',
        content_type: 'commentary',
        created: new Date().toISOString(),
        title: 'Windräder und Vögel',
        references: [],
        usage_count: 3,
        ...felder,
      },
    } as any);
  }

  function stufen(el: HTMLElement): [string, boolean][] {
    return Array.from(el.querySelectorAll('.einwurf-kette .kette-stufe')).map((s) => [
      s.textContent!.replace(/\s+/g, ' ').trim(),
      s.classList.contains('fertig'),
    ]);
  }

  beforeEach(async () => {
    auth = jasmine.createSpyObj('AuthService', ['getUserInfo', 'login']);
    userInfo$ = new BehaviorSubject<UserInfo | null>(null);
    (auth as any).userInfo$ = userInfo$;
    angemeldet(true);

    await TestBed.configureTestingModule({
      imports: [BeitragskarteComponent, NoopAnimationsModule],
      providers: [
        { provide: MeilensteinHinweisService, useValue: jasmine.createSpyObj('MeilensteinHinweisService', ['bestaetigen']) },
        { provide: VotingService, useValue: jasmine.createSpyObj('VotingService', ['setLike']) },
        { provide: ContentService, useValue: jasmine.createSpyObj('ContentService', ['beitragLaden']) },
        { provide: MatSnackBar, useValue: jasmine.createSpyObj('MatSnackBar', ['open']) },
        { provide: AuthService, useValue: auth },
        { provide: Clipboard, useValue: jasmine.createSpyObj('Clipboard', { copy: true }) },
        {
          provide: UsageTrackingService,
          useValue: jasmine.createSpyObj('UsageTrackingService', { trackContentUsage: undefined, gepostetBekannt: false }),
        },
        {
          provide: LoggingService,
          useValue: jasmine.createSpyObj('LoggingService', ['error', 'debug', 'info', 'warn', 'logInteraction', 'logError']),
        },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: FunktionenService, useValue: { an: () => signal(false) } },
        provideRouter([]),
      ],
    }).compileComponents();
  });

  afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((c) => (c.innerHTML = '')));

  describe('Einwurf-Karte (C1)', () => {
    it('nennt an jedem Satz die Person: „du“ beim eigenen, sonst den Anzeigenamen', () => {
      const el = zeigen(
        einwurf({
          status: 'in_progress',
          drafts: [
            satz('s-1', 'Windräder schützen Vögel.', { ist_eigener_satz: false, user_name: 'Jonas K.' }),
            satz('s-2', 'Katzen töten mehr Vögel.', { ist_eigener_satz: true, user_name: 'Kim A.' }),
          ],
        }),
        { variante: 'einwurf' },
      );

      const personen = Array.from(el.querySelectorAll('.einwurf-satz .satz-person')).map((p) =>
        p.textContent!.replace(/\s+/g, ' ').trim(),
      );
      expect(personen).toEqual(['– Jonas K., Satz von Jonas K.', '– du, dein Satz']);
      // Der Strich wird nicht vorgelesen
      expect(el.querySelector('.satz-person [aria-hidden="true"]')!.textContent!.trim()).toBe('– Jonas K.');
    });

    it('ordnet bei drei Saetzen jedem seine Person zu (Zwei-Konten-Rundgang, Befund 4)', () => {
      const el = zeigen(
        einwurf({
          status: 'in_progress',
          drafts: [
            satz('s-1', 'Erster.', { ist_eigener_satz: false, user_name: 'Jonas K.' }),
            satz('s-2', 'Zweiter.', { ist_eigener_satz: false, user_name: 'Mira S.' }),
            satz('s-3', 'Dritter.', { ist_eigener_satz: true }),
          ],
        }),
        { variante: 'einwurf' },
      );

      const zeilen = Array.from(el.querySelectorAll('.einwurf-satz')).map((li) => [
        li.querySelector('.satz-text')!.textContent!.trim(),
        li.querySelector('.satz-person')!.textContent!.replace(/\s+/g, ' ').trim(),
      ]);
      expect(zeilen).toEqual([
        ['Erster.', '– Jonas K., Satz von Jonas K.'],
        ['Zweiter.', '– Mira S., Satz von Mira S.'],
        ['Dritter.', '– du, dein Satz'],
      ]);
    });

    it('nennt im Kopf ueber dem Formular die Person eines fremden Satzes, beim eigenen keine', () => {
      const drafts = [
        satz('s-1', 'Fremder Satz.', { ist_eigener_satz: false, user_name: 'Jonas K.' }),
        satz('s-2', 'Eigener Satz.', { ist_eigener_satz: true }),
      ];
      const mitKopf = (kopfSatz: string): KartenDaten => {
        const karte = einwurf({ status: 'in_progress', drafts });
        return { ...karte, einwurfAngaben: { ...karte.einwurfAngaben!, kopfSatz } };
      };

      const fremd = zeigen(mitKopf('Fremder Satz.'), { variante: 'kopf' });
      expect(fremd.querySelector('.einwurf-kopfsatz')!.textContent!.replace(/\s+/g, ' ').trim()).toBe(
        '„Fremder Satz.“– Jonas K., Satz von Jonas K.',
      );

      const eigen = zeigen(mitKopf('Eigener Satz.'), { variante: 'kopf' });
      expect(eigen.querySelector('.kopfsatz-person')).toBeNull();

      // Gerade getippt und noch nicht gespeichert: kein Treffer, kein Name
      expect(zeigen(mitKopf('Neu getippt.'), { variante: 'kopf' }).querySelector('.kopfsatz-person')).toBeNull();
    });

    it('zeigt ohne Angabe des Servers keine Person am Satz', () => {
      const el = zeigen(einwurf({ status: 'in_progress', drafts: [satz('s-1', 'Ein Satz.')] }), { variante: 'einwurf' });

      expect(el.querySelector('.einwurf-satz')).not.toBeNull();
      expect(el.querySelector('.satz-person')).toBeNull();
    });

    it('zeigt das Band mit dem erreichten Stand: offen, destilliert, ausformuliert', () => {
      expect(stufen(zeigen(einwurf(), { variante: 'einwurf' }))).toEqual([
        ['📥 Fund', true],
        ['⚗️ Satz', false],
        ['🖋️ Beitrag', false],
      ]);

      const destilliert = einwurf({ status: 'in_progress', drafts: [satz('s-1', 'Satz.')] });
      expect(stufen(zeigen(destilliert, { variante: 'einwurf' })).map(([, fertig]) => fertig)).toEqual([true, true, false]);

      const ausformuliert = einwurf({
        status: 'processed',
        drafts: [satz('s-1', 'Satz.')],
        links: [{ content_id: 'c-1', content_type: 'commentary', draft_id: 's-1', processed_by: null, processed_at: '2026-11-28T11:00:00Z' }],
      });
      expect(stufen(zeigen(ausformuliert, { variante: 'einwurf' })).map(([, fertig]) => fertig)).toEqual([true, true, true]);
    });

    it('liest das Band als Satz vor, die Zeichen nicht', () => {
      const el = zeigen(einwurf({ status: 'in_progress', drafts: [satz('s-1', 'Satz.')] }), { variante: 'einwurf' });

      const band = el.querySelector('.einwurf-kette ol')!;
      expect(band.getAttribute('aria-label')).toBe('Fund und Satz sind fertig, der Beitrag fehlt noch');
      expect(band.querySelectorAll('[aria-hidden="true"]').length).toBe(3);
    });

    it('gilt auch in „Meine Fundstücke“ (Stufe statt Einwerfer)', () => {
      const el = zeigen(einwurf({ status: 'in_progress', drafts: [satz('s-1', 'Satz.', { ist_eigener_satz: false, user_name: 'Jonas K.' })] }), {
        variante: 'einwurf',
        stufeZeigen: true,
      });

      expect(el.querySelector('.satz-person')!.textContent).toContain('Jonas K.');
      expect(el.querySelector('.einwurf-kette')).not.toBeNull();
    });

    it('zeigt am Verworfenen kein Band und im Kopf ueber dem Formular keins', () => {
      expect(zeigen(einwurf({ status: 'discarded' }), { variante: 'einwurf' }).querySelector('.einwurf-kette')).toBeNull();
      expect(zeigen(einwurf(), { variante: 'kopf' }).querySelector('.einwurf-kette')).toBeNull();
    });

    it('setzt den Beitrag nicht als erreicht, wenn keiner mehr sichtbar ist', () => {
      const geloescht = einwurf({
        status: 'processed',
        drafts: [satz('s-1', 'Satz.')],
        links: [
          {
            content_id: 'c-1',
            content_type: 'commentary',
            draft_id: 's-1',
            processed_by: null,
            processed_at: '2026-11-28T11:00:00Z',
            zustand: 'geloescht',
          } as any,
        ],
      });

      expect(stufen(zeigen(geloescht, { variante: 'einwurf' })).map(([, fertig]) => fertig)).toEqual([true, true, false]);
    });
  });

  describe('Weiterschreiben und Merken (Variante A, 09.12.)', () => {
    async function menueEintraege(): Promise<string[]> {
      (fixture.nativeElement.querySelector('.menue-knopf') as HTMLButtonElement).click();
      fixture.detectChanges();
      await fixture.whenStable();
      return Array.from(document.querySelectorAll('.mat-mdc-menu-panel [mat-menu-item]')).map((e) =>
        e.textContent!.replace(/\s+/g, ' ').trim(),
      );
    }

    afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((e) => (e.innerHTML = '')));

    it('steht als erster Eintrag im ⋮-Menue statt in einer eigenen Zeile', async () => {
      const el = zeigen(beitrag());

      expect(el.querySelector('.karte-aufbauen')).toBeNull();
      expect((await menueEintraege())[0]).toBe('edit_noteWeiterschreiben');
    });

    it('fuehrt ins Formular mit der Vorlage', async () => {
      zeigen(beitrag());
      const navigieren = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      await menueEintraege();

      (document.querySelector('.mat-mdc-menu-panel .als-vorlage') as HTMLButtonElement).click();

      expect(navigieren).toHaveBeenCalledOnceWith(['/workflow/add-commentary'], { queryParams: { vorlage: ID } });
    });

    it('steht auch in der schlichten Trefferkarte im ⋮-Menue', async () => {
      zeigen(beitrag(), { schlicht: true });

      expect(await menueEintraege()).toContain('edit_noteWeiterschreiben');
    });

    it('fehlt ohne Anmeldung', async () => {
      angemeldet(false);
      zeigen(beitrag());

      expect(await menueEintraege()).not.toContain('edit_noteWeiterschreiben');
    });

    it('laesst die Varianten als eigenen Link stehen', () => {
      const el = zeigen(beitrag({ varianten: 2 }));

      expect(el.querySelector('.karte-weiterbauen .karte-varianten')!.textContent).toContain('2 Varianten');
    });

    it('gibt Merken an die Leiste, nicht am eigenen Beitrag und nicht in der Vorschau', () => {
      const leiste = () => fixture.debugElement.query(By.directive(KartenAktionenComponent))?.componentInstance as KartenAktionenComponent;
      zeigen(beitrag());
      expect(leiste().merkbar).toBeTrue();
      expect(fixture.nativeElement.querySelector('.karte-merken')).toBeNull();

      zeigen(beitrag({ ist_eigener_beitrag: true }));
      expect(leiste().merkbar).toBeFalse();
      zeigen(beitrag(), { vorschau: true });
      expect(leiste().merkbar).toBeFalse();
    });
  });
});
