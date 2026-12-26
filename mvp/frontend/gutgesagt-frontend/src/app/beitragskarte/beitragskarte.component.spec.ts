import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltip } from '@angular/material/tooltip';
import { BehaviorSubject, of, throwError } from 'rxjs';

import { BeitragskarteComponent } from './beitragskarte.component';
import { KartenAktionenComponent } from './karten-aktionen/karten-aktionen.component';
import { KartenDaten, KartenVariante, ausAussage, ausBeitrag, ausEinwurf, ausSuchergebnis } from './karten-daten';
import { AuthService, UserInfo } from '../auth/auth.service';
import { LoggingService } from '../services/logging.service';
import { UsageTrackingService } from '../services/usage-tracking.service';
import { VotingService } from '../services/voting.service';
import { Einwurf } from '../services/einwurf.service';
import { ContentResult } from '../services/dtos/contributionDtos';
import { Anfragen, bildFertig, fremdeAdresse } from '../testing/anfragen';
import { provideRouter } from '@angular/router';
import { MeilensteinHinweisService } from '../meine-beitraege/meilenstein-hinweis.service';

/**
 * Portiert aus den Specs der vier alten Karten (commentary-, generictext- und
 * post-result-item). Die Badge-Tests stammen aus commentary-result-item, das
 * Rendern und Abstimmen eines Posts aus post-result-item.voting.
 */
describe('BeitragskarteComponent', () => {
  const POST_ID = '123e4567-e89b-12d3-a456-426614174999';

  let fixture: ComponentFixture<BeitragskarteComponent>;
  let component: BeitragskarteComponent;
  let votingService: jasmine.SpyObj<VotingService>;
  let userInfo$: BehaviorSubject<UserInfo | null>;
  let snackBar: jasmine.SpyObj<MatSnackBar>;

  function inhalt(felder: Record<string, unknown> = {}): any {
    return {
      id: 'test-id',
      text: 'Test text',
      content_type: 'commentary',
      created: new Date().toISOString(),
      last_modified: new Date().toISOString(),
      original_author: '0f3c2a9e-1111-2222-3333-444455556666',
      last_modified_by: 'Test Author',
      title: 'Test Title',
      references: [],
      usage_count: 0,
      ...felder,
    };
  }

  function paket(feld: string, felder: Record<string, unknown> = {}, rest: Record<string, unknown> = {}): any {
    return {
      score: 0.95,
      statement_text: 'Test statement',
      statement_similarity_score: 0.9,
      reply_relevance: 0.85,
      [feld]: inhalt(felder),
      ...rest,
    };
  }

  function postPaket(rest: Record<string, unknown> = {}, felder: Record<string, unknown> = {}): any {
    return paket(
      'post_result',
      {
        id: POST_ID,
        text: 'Erneuerbare Energien konsequent ausbauen',
        content_type: 'post',
        title: 'Klimapost',
        platform: 'mastodon',
        author: '@gruen',
        url: 'https://social.example/posts/1',
        engagement: 42,
        ...felder,
      },
      { user_vote: null, ...rest },
    );
  }

  function zeigen(daten: KartenDaten, eingaben: Record<string, unknown> = {}): void {
    fixture = TestBed.createComponent(BeitragskarteComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('daten', daten);
    for (const [name, wert] of Object.entries(eingaben)) {
      fixture.componentRef.setInput(name, wert);
    }
    fixture.detectChanges();
  }

  function aktionen(): KartenAktionenComponent {
    return fixture.debugElement.query(By.directive(KartenAktionenComponent)).componentInstance;
  }

  function element<T extends HTMLElement = HTMLElement>(selektor: string): T {
    return fixture.nativeElement.querySelector(selektor);
  }

  beforeEach(async () => {
    votingService = jasmine.createSpyObj('VotingService', ['setLike', 'removeLike', 'setDislike', 'removeDislike', 'getUserVotesBatch']);
    votingService.getUserVotesBatch.and.returnValue(of({}));
    snackBar = jasmine.createSpyObj('MatSnackBar', ['open']);
    snackBar.open.and.returnValue({ afterDismissed: () => of(undefined) } as never);
    const authServiceSpy = jasmine.createSpyObj('AuthService', ['getUserInfo', 'login']);
    authServiceSpy.getUserInfo.and.returnValue({ isAuthenticated: true, userId: 'test-user' });
    // Die Karte abonniert den Strom, um nach einer spaeten Antwort neu zu zeichnen.
    userInfo$ = new BehaviorSubject<UserInfo | null>({ isAuthenticated: true, userId: 'test-user' } as UserInfo);
    authServiceSpy.userInfo$ = userInfo$;

    await TestBed.configureTestingModule({
      imports: [BeitragskarteComponent, NoopAnimationsModule],
      providers: [
        // Nach einer Stimme fragt die Leiste nach neuen Meilensteinen; hier ohne Wirkung.
        { provide: MeilensteinHinweisService, useValue: jasmine.createSpyObj('MeilensteinHinweisService', ['bestaetigen']) },
        { provide: VotingService, useValue: votingService },
        { provide: MatSnackBar, useValue: snackBar },
        { provide: AuthService, useValue: authServiceSpy },
        { provide: Clipboard, useValue: jasmine.createSpyObj('Clipboard', { copy: true }) },
        { provide: UsageTrackingService, useValue: jasmine.createSpyObj('UsageTrackingService', { trackContentUsage: undefined, gepostetBekannt: false }) },
        { provide: LoggingService, useValue: jasmine.createSpyObj('LoggingService', ['error', 'debug', 'info', 'warn']) },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        provideRouter([]),
      ],
    }).compileComponents();
  });

  describe('Rendern', () => {
    it('should create', () => {
      zeigen(ausSuchergebnis(paket('commentary_result')));
      expect(component).toBeTruthy();
    });

    it('erstellt eine Hintergrundinfo-Karte', () => {
      zeigen(ausSuchergebnis(paket('generictext_result', { content_type: 'generictext' })));

      expect(component).toBeTruthy();
      expect(element('.karte').classList).toContain('typ-generictext');
      expect(element('.karte').classList).toContain('karte--voll');
    });

    it('should render the post title, body and platform/author', () => {
      zeigen(ausSuchergebnis(postPaket()));
      const text: string = fixture.nativeElement.textContent;

      expect(text).toContain('Klimapost');
      expect(text).toContain('Erneuerbare Energien konsequent ausbauen');
      expect(text).toContain('@gruen');
      // Die Plattform so, wie sie sich selbst schreibt (UX zu #947)
      expect(element('.post-herkunft').textContent!.trim()).toBe('@gruen · Mastodon');
    });

    it('schreibt bekannte Plattformen gross und laesst unbekannte, wie sie sind', () => {
      zeigen(ausSuchergebnis(postPaket({}, { platform: 'facebook' })));
      expect(element('.post-herkunft').textContent!.trim()).toBe('@gruen · Facebook');

      zeigen(ausSuchergebnis(postPaket({}, { platform: 'Pixelfed' })));
      expect(element('.post-herkunft').textContent!.trim()).toBe('@gruen · Pixelfed');
    });

    it('should expose the post_result as the shared content', () => {
      zeigen(ausSuchergebnis(postPaket()));

      expect(aktionen().inhaltId).toBe(POST_ID);
      expect(aktionen().typ).toBe('post');
    });

    it('zeigt Interaktionen nur bei Posts', () => {
      zeigen(ausSuchergebnis(paket('generictext_result')));
      expect(element('.post-engagement')).toBeNull();

      zeigen(ausSuchergebnis(postPaket()));
      expect(element('.post-engagement').textContent).toContain('42');
    });

    it('should render two vote buttons', () => {
      zeigen(ausSuchergebnis(postPaket()));

      expect(fixture.nativeElement.querySelectorAll('.stimme-knopf').length).toBe(2);
    });

    it('zeigt Typname und das gemalte Symbol der Antwort im Kopf', () => {
      zeigen(ausSuchergebnis(paket('commentary_result')));
      const icon = element('.karte-icon');

      expect(icon.querySelector('app-typ-icon svg')).not.toBeNull();
      expect(icon.getAttribute('aria-label')).toBe('Antwort');
    });

    it('liefert nur für Antwort, Hintergrund, Aussage, Bild und Post ein gemaltes Symbol', () => {
      zeigen(ausSuchergebnis(paket('commentary_result')));
      const karte = fixture.componentInstance;
      expect(karte.typIconArt).toBe('commentary');
      karte.daten = { ...karte.daten, typ: 'statement' as never };
      expect(karte.typIconArt).toBe('statement');
      karte.daten = { ...karte.daten, typ: 'unbekannt' as never };
      expect(karte.typIconArt).toBeNull();
    });

    it('zeigt ein Bild mit Beschreibung und kuerzt den Titel auf vier Zeilen', () => {
      zeigen(
        ausSuchergebnis(paket('image_result', { content_type: 'image', image_url: 'https://example.org/dach.jpg', text: 'Solardach' })),
      );
      expect(element('.karte-bild img')).toBeNull();
      element<HTMLButtonElement>('.karte-bild button.bild-laden').click();
      fixture.detectChanges();
      const bild = element<HTMLImageElement>('.karte-bild img');

      expect(bild.getAttribute('src')).toBe('https://example.org/dach.jpg');
      expect(bild.alt).toBe('Solardach');
      expect(getComputedStyle(element('.karte-titel')).webkitLineClamp).toBe('4');
      expect(element('.kopieren-knopf').textContent).toContain('Bildunterschrift kopieren');
    });

    it('nimmt in der Vorschau keinen Platzhalter als Alternativtext (#619)', () => {
      zeigen(
        ausSuchergebnis(
          paket('image_result', { content_type: 'image', image_url: '/assets/dach.jpg', text: 'Bildunterschrift eingeben...' }),
        ),
        { vorschau: true },
      );

      // Eigenes Bild: laedt ohne Klick; neben dem Formular ist es Schmuck, die Angaben stehen daneben.
      expect(element<HTMLImageElement>('.karte-bild img').alt).toBe('');
    });

    it('zeigt den Anzeigenamen und ohne Namen "Mitglied" - nie die Kennung', () => {
      const daten = ausSuchergebnis(paket('commentary_result'));
      zeigen(daten);
      expect(element('.karte-meta').textContent).toContain('Von Mitglied');
      expect(element('.karte-meta').textContent).not.toContain('0f3c2a9e');

      zeigen({ ...daten, autorName: 'Kim G.' });
      expect(element('.karte-meta').textContent).toContain('Von Kim G.');
    });

    it('gibt der Aktionsleiste den Vornamen fürs Danke, nie am eigenen Beitrag und nie ein Kürzel', () => {
      const daten = ausSuchergebnis(paket('commentary_result'));
      zeigen({ ...daten, autorName: 'Kim G.' });
      expect(aktionen().autorVorname).toBe('Kim');

      zeigen({ ...daten, autorName: 'K. Grün' });
      expect(aktionen().autorVorname).toBeNull();

      zeigen({ ...daten, autorName: 'Grüne Jugend Köln' });
      expect(aktionen().autorVorname).toBeNull();

      zeigen({ ...daten, autorName: 'OV Pankow' });
      expect(aktionen().autorVorname).toBeNull();

      zeigen({ ...daten, autorName: 'Kim' });
      expect(aktionen().autorVorname).toBe('Kim');

      zeigen(daten);
      expect(aktionen().autorVorname).toBeNull();

      zeigen({ ...daten, autor: 'test-user', eigen: true, autorName: 'Kim Grün' });
      expect(aktionen().autorVorname).toBeNull();
    });

    it('nennt den eigenen Beitrag "Du", nicht die eigene Kennung', () => {
      const daten = ausSuchergebnis(paket('commentary_result'));
      zeigen({ ...daten, autor: 'test-user', eigen: true, autorName: 'Kim Grün' });

      expect(element('.karte-meta').textContent).toContain('Von Du');
      expect(element('.karte-meta').textContent).not.toContain('Kim Grün');
    });

    it('vergleicht keine Kennungen: ohne Kennzeichen des Servers nicht der eigene (#385)', () => {
      const daten = ausSuchergebnis(paket('commentary_result'));
      zeigen({ ...daten, autor: 'test-user', eigen: null, autorName: 'Kim Grün' });

      expect(component.istEigen).toBeFalse();
      expect(element('.karte-meta').textContent).toContain('Von Kim Grün');
    });

    it('erkennt den eigenen Beitrag am Kennzeichen des Servers, ohne Kennung (#333)', fakeAsync(() => {
      const daten = ausSuchergebnis(
        paket('commentary_result', { original_author: undefined, ist_eigener_beitrag: true, usage_count: 6 }),
      );
      zeigen({ ...daten, autorName: 'Kim Grün' });

      expect(element('.karte-meta').textContent).toContain('Von Du');

      element<HTMLButtonElement>('.kopieren-knopf').click();
      fixture.detectChanges();
      expect(element('.karte-nutzung').textContent!.trim()).toBe('6× genutzt');
      tick(600);
    }));

    it('zeigt "Mitglied" auch ohne Kennung und ohne Namen (#333)', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { original_author: undefined, ist_eigener_beitrag: false })));

      expect(element('.karte-meta').textContent).toContain('Von Mitglied');
    });

    it('holt "Du" nach, wenn die Anmeldung erst nach dem Zeichnen ankommt', () => {
      // Die Karte steht oft vor der Antwort von /api/user-info.
      const auth = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;
      auth.getUserInfo.and.returnValue(null);
      userInfo$.next(null);
      const daten = ausSuchergebnis(paket('commentary_result'));
      zeigen({ ...daten, autor: 'test-user', eigen: true });
      expect(fixture.nativeElement.textContent).not.toContain('Von ');

      auth.getUserInfo.and.returnValue({ isAuthenticated: true, userId: 'test-user' } as UserInfo);
      userInfo$.next({ isAuthenticated: true, userId: 'test-user' } as UserInfo);
      fixture.detectChanges();

      expect(element('.karte-meta').textContent).toContain('Von Du');
      // Dass die Karte den Strom ueberhaupt abonniert, haelt dieser Test fest:
      // Ohne das Abonnement bliebe die Karte unter OnPush stehen, bis sie aus
      // einem anderen Grund neu gezeichnet wird.
      expect(userInfo$.observed).withContext('Karte abonniert userInfo$').toBeTrue();

      // Und sie haengt sich beim Zerstoeren wieder aus (takeUntilDestroyed).
      fixture.destroy();
      expect(userInfo$.observed).withContext('nach fixture.destroy()').toBeFalse();
    });

    it('laesst ohne Anmeldung die Autorzeile weg und zeigt keinen Namen', () => {
      const auth = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;
      auth.getUserInfo.and.returnValue(null);
      zeigen(ausSuchergebnis(paket('commentary_result')));

      expect(fixture.nativeElement.textContent).not.toContain('Von ');
    });

    it('zeigt das Meilenstein-Abzeichen am Namen, wenn der Server es liefert (#351)', () => {
      const daten = ausSuchergebnis(paket('commentary_result', { autor_name: 'Kim G.', autor_abzeichen: 3 }));
      zeigen(daten, { namenStil: 'voll' });

      const abzeichen = element('.autor-abzeichen');
      expect(abzeichen.textContent).toContain('3');
      expect(abzeichen.getAttribute('title')).toBe('3 Meilensteine erreicht');
      expect(element('[data-testid="karte-name"]').textContent).toBe('Kim G.');
      expect(element('.karte-meta').textContent).toContain(' aus der Community');
    });

    it('zeigt ohne Abzeichen vom Server keins (#351)', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { autor_name: 'Kim G.' })), { namenStil: 'voll' });

      expect(fixture.nativeElement.querySelector('.autor-abzeichen')).toBeNull();
    });

    it('zeigt ohne Anmeldung kein Abzeichen, auch wenn eins mitkaeme (#351)', () => {
      const auth = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;
      auth.getUserInfo.and.returnValue(null);
      zeigen(ausSuchergebnis(paket('commentary_result', { autor_name: 'Kim G.', autor_abzeichen: 3 })), { namenStil: 'voll' });

      expect(fixture.nativeElement.querySelector('.autor-abzeichen')).toBeNull();
    });

    it('zeigt die Teams der aktuellen Saison am Namen und den Rest als „+N“ mit Langtext', () => {
      const teams = [
        { name: 'BDK 26 Berlin', motiv: 'vogel', motiv_name: 'Vogel' },
        { name: 'Bayreuth', motiv: 'waage', motiv_name: 'Waage' },
        { name: 'Vorhut', motiv: 'laufschuh', motiv_name: 'Laufschuh' },
        { name: 'Winter 26', motiv: 'sprechblase', motiv_name: 'Sprechblase' },
      ];
      zeigen(ausSuchergebnis(paket('commentary_result', { autor_name: 'Kim G.', autor_teams: teams })), { namenStil: 'voll' });

      const zeile = element('[data-testid="autor-teams"]');
      const motive = Array.from(zeile.querySelectorAll('[data-testid="autor-team"]')) as HTMLElement[];
      // Nur das Motiv steht sichtbar am Namen; der Teamname ist zugaenglicher Name
      expect(motive.map((t) => t.getAttribute('aria-label'))).toEqual(['Team BDK 26 Berlin', 'Team Bayreuth']);
      expect(motive.map((t) => t.textContent!.trim())).toEqual(['', '']);
      expect(motive[0].querySelector('img')!.getAttribute('src')).toBe('/meilensteine/vogel.svg');
      expect(zeile.querySelector('[data-testid="team-pille"]')).toBeNull();
      // Keine Nummer am Namen (Datenminimierung)
      expect(zeile.textContent).not.toContain('Nr.');
      const mehr = zeile.querySelector('.autor-teams-mehr')!;
      expect(mehr.textContent!.trim()).toBe('+2');
      expect(mehr.getAttribute('aria-label')).toBe('und 2 weitere Teams: Vorhut, Winter 26');
    });

    it('zeigt den Teamnamen als Tooltip und beim Antippen, ohne die Karte auszuloesen', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', {
        autor_name: 'Kim G.',
        autor_teams: [{ name: 'Erste Entdecker', motiv: '🚲', motiv_name: 'Fahrrad' }],
      })), { namenStil: 'voll' });

      const team = element('[data-testid="autor-team"]');
      expect(team.tagName).toBe('BUTTON');
      expect(team.querySelector('[data-testid="motiv-emoji"]')!.textContent).toBe('🚲');
      const tooltip = fixture.debugElement.query(By.css('[data-testid="autor-team"]')).injector.get(MatTooltip);
      expect(tooltip.message).toBe('Team Erste Entdecker');
      // Tooltip und Name gleich: kein zweites Vorlesen ueber aria-describedby
      expect(team.hasAttribute('aria-describedby')).toBeFalse();

      const zeigen$ = spyOn(tooltip, 'show');
      const klick = new MouseEvent('click', { bubbles: true, cancelable: true });
      const weiter = jasmine.createSpy('weiter');
      fixture.nativeElement.addEventListener('click', weiter);
      team.dispatchEvent(klick);

      expect(zeigen$).toHaveBeenCalled();
      expect(weiter).not.toHaveBeenCalled();
    });

    it('zeigt den Langtext von „+N“ beim Antippen, ohne die Karte auszuloesen', () => {
      const teams = ['Vorhut', 'Bayreuth', 'Winter 26'].map((name) => ({ name, motiv: 'waage', motiv_name: 'Waage' }));
      zeigen(ausSuchergebnis(paket('commentary_result', { autor_name: 'Kim G.', autor_teams: teams })), { namenStil: 'voll' });

      const mehr = element('.autor-teams-mehr');
      expect(mehr.tagName).toBe('BUTTON');
      const tooltip = fixture.debugElement.query(By.css('.autor-teams-mehr')).injector.get(MatTooltip);
      expect(tooltip.message).toBe('und 1 weiteres Team: Winter 26');
      const zeigen$ = spyOn(tooltip, 'show');
      const weiter = jasmine.createSpy('weiter');
      fixture.nativeElement.addEventListener('click', weiter);
      mehr.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

      expect(zeigen$).toHaveBeenCalled();
      expect(weiter).not.toHaveBeenCalled();
    });

    it('zeigt fuer ein Team ohne bekanntes Motiv das Gruppen-Symbol', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', {
        autor_name: 'Kim G.',
        autor_teams: [{ name: 'Vorhut', motiv: null, motiv_name: null }],
      })), { namenStil: 'voll' });

      const team = element('[data-testid="autor-team"]');
      expect(team.getAttribute('aria-label')).toBe('Team Vorhut');
      expect(team.querySelector('mat-icon')!.textContent!.trim()).toBe('groups');
    });

    it('zeigt ohne Teams vom Server nichts am Namen', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { autor_name: 'Kim G.', autor_teams: null })), { namenStil: 'voll' });

      expect(fixture.nativeElement.querySelector('[data-testid="autor-teams"]')).toBeNull();
    });

    it('zeigt ohne Anmeldung keine Teams, auch wenn welche mitkaemen', () => {
      const auth = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;
      auth.getUserInfo.and.returnValue(null);
      zeigen(ausSuchergebnis(paket('commentary_result', {
        autor_name: 'Kim G.',
        autor_teams: [{ name: 'Bayreuth', motiv: 'waage', motiv_name: 'Waage' }],
      })), { namenStil: 'voll' });

      expect(fixture.nativeElement.querySelector('[data-testid="autor-teams"]')).toBeNull();
    });

    it('zeigt ohne Herkunft keine Zeile und sonst die Adressen (#599)', () => {
      zeigen(ausSuchergebnis(paket('commentary_result')));
      expect(element('.karte-quellen')).toBeNull();
      expect(fixture.nativeElement.textContent).not.toContain('Keine Herkunft');

      zeigen(
        ausSuchergebnis(
          paket('commentary_result', {
            references: [{ reference_id: 'r-1', created: '', reference_text: 'https://example.org/studie' }],
          }),
        ),
      );
      expect(element<HTMLAnchorElement>('.quelle-link').getAttribute('href')).toBe('https://example.org/studie');
    });

    it('verlinkt eine Herkunft nur als http- oder https-Adresse; alles andere steht als Text', () => {
      zeigen(
        ausSuchergebnis(
          paket('commentary_result', {
            references: [
              { reference_id: 'r-1', created: '', reference_text: 'https://example.org/studie' },
              { reference_id: 'r-2', created: '', reference_text: 'Broschüre der Ortsgruppe, Mai 2026' },
              { reference_id: 'r-3', created: '', reference_text: 'intent://example.org#Intent;scheme=https;end' },
              { reference_id: 'r-4', created: '', reference_text: 'tel:+4930123456' },
            ],
          }),
        ),
      );

      const zeilen = Array.from(fixture.nativeElement.querySelectorAll('.quelle')) as HTMLElement[];
      expect(zeilen.length).toBe(4);
      expect(zeilen.map((z) => z.querySelector('a')?.getAttribute('href') ?? null)).toEqual([
        'https://example.org/studie',
        null,
        null,
        null,
      ]);
      expect(zeilen[1].querySelector('[data-testid="quelle-ohne-link"]')?.textContent?.trim()).toBe(
        'Broschüre der Ortsgruppe, Mai 2026',
      );
      expect(zeilen[3].textContent).toContain('tel:+4930123456');
    });

    it('zeigt die Herkunft als Domain, die volle Adresse im Tooltip (#640, R47)', () => {
      const url = 'https://www.lfu.bayern.de/natur/vogelschutzwarte/vogelschlag/index.htm';
      zeigen(
        ausSuchergebnis(
          paket('commentary_result', {
            references: [{ reference_id: 'r-1', created: '', reference_text: url }],
          }),
        ),
      );

      const link = element<HTMLAnchorElement>('.quelle-link');
      expect(link.textContent!.trim()).toBe('lfu.bayern.de');
      expect(link.getAttribute('href')).toBe(url);
      // Das Wort nur für Screenreader, sichtbar trägt 📚 die Zeile (Geschwaetzigkeit 09.12.)
      expect(element('.quelle').textContent).toContain('Herkunft:');
      expect(element('.quelle-wort').classList).toContain('cdk-visually-hidden');
      expect(element('.quelle-icon').getAttribute('aria-hidden')).toBe('true');
      expect(component.quellenTooltip(component.daten.quellen[0])).toContain(url);
      expect(fixture.nativeElement.textContent).not.toContain('vogelschlag');
    });

    it('zeigt gleiche Adressen nur einmal, verschiedene derselben Domain beide', () => {
      zeigen(
        ausSuchergebnis(
          paket('commentary_result', {
            references: [
              { reference_id: 'r-1', created: '', reference_text: 'https://www.ise.fraunhofer.de/studie' },
              { reference_id: 'r-2', created: '', reference_text: 'https://www.ise.fraunhofer.de/studie' },
              { reference_id: 'r-3', created: '', reference_text: 'https://www.ise.fraunhofer.de/andere' },
            ],
          }),
        ),
      );

      const links = Array.from(fixture.nativeElement.querySelectorAll('.quelle-link')) as HTMLAnchorElement[];
      expect(links.map((a) => a.getAttribute('href'))).toEqual([
        'https://www.ise.fraunhofer.de/studie',
        'https://www.ise.fraunhofer.de/andere',
      ]);
    });
  });

  describe('Titel als Link (#640, R48)', () => {
    function titelLink(): HTMLAnchorElement | null {
      return element<HTMLAnchorElement>('.karte-titel a.titel-link');
    }

    it('verlinkt den Titel auf die Beitragsseite', () => {
      zeigen(ausSuchergebnis(paket('commentary_result')));

      expect(titelLink()!.getAttribute('href')).toBe('/beitrag/test-id');
      expect(titelLink()!.textContent!.trim()).toBe('Test Title');
    });

    it('verlinkt nicht auf der Beitragsseite selbst und nicht in der Vorschau', () => {
      zeigen(ausSuchergebnis(paket('commentary_result')), { ansichtVerlinkt: false });
      expect(titelLink()).toBeNull();
      expect(element('.karte-titel').textContent!.trim()).toBe('Test Title');

      zeigen(ausSuchergebnis(paket('commentary_result')), { vorschau: true });
      expect(titelLink()).toBeNull();
    });
  });

  describe('Lücke in der Vorlage (#640, R38)', () => {
    const MIT_LUECKE = 'Vögel und Klima. [Hier ein eigenes Erlebnis: Windpark in deiner Gegend] Deshalb ja.';

    it('hebt den Platzhalter als Feld hervor', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { text: MIT_LUECKE })));

      const luecken = fixture.nativeElement.querySelectorAll('.karte-text mark.vorlagen-luecke');
      expect(luecken.length).toBe(1);
      expect(luecken[0].textContent).toContain('[Hier ein eigenes Erlebnis: Windpark in deiner Gegend]');
      expect(element('.karte-text').textContent).toContain('Vögel und Klima. ');
      expect(element('.karte-text').textContent).toContain(' Deshalb ja.');
    });

    it('fragt beim Kopieren erst im Dialog nach dem eigenen Satz (Persona-Test Dennis)', () => {
      const dialog = TestBed.inject(MatDialog) as jasmine.SpyObj<MatDialog>;
      dialog.open.and.returnValue({ afterClosed: () => of(undefined) } as any);
      zeigen(ausSuchergebnis(paket('commentary_result', { text: MIT_LUECKE })));

      element<HTMLButtonElement>('.kopieren-knopf').click();

      expect(dialog.open.calls.mostRecent().args[1]!.data).toEqual({ text: MIT_LUECKE });
      expect(TestBed.inject(Clipboard).copy).not.toHaveBeenCalled();
    });

    it('oeffnet beim Antippen des Platzhalters den Dialog (P19)', () => {
      const dialog = TestBed.inject(MatDialog) as jasmine.SpyObj<MatDialog>;
      dialog.open.and.returnValue({ afterClosed: () => of(undefined) } as any);
      zeigen(ausSuchergebnis(paket('commentary_result', { text: MIT_LUECKE })));

      element<HTMLElement>('.karte-text mark.vorlagen-luecke').click();

      expect(dialog.open.calls.mostRecent().args[1]!.data).toEqual({ text: MIT_LUECKE });
    });

    it('markiert ohne Platzhalter nichts', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { text: 'Siehe [1] und [sic].' })));

      expect(element('.vorlagen-luecke')).toBeNull();
      expect(element('.karte-text').textContent).toBe('Siehe [1] und [sic].');
    });
  });

  describe('Kopieren mit Herkunft (#641)', () => {
    const MIT_HERKUNFT = { references: [{ reference_id: 'r-1', created: '', reference_text: 'https://example.org/studie' }] };

    it('hat ohne Herkunft nur den Knopf, keine zweite Variante', () => {
      zeigen(ausSuchergebnis(paket('commentary_result')));

      expect(aktionen().kopierText).toBe('Test text');
      expect(aktionen().zweiteKopie).toBeNull();
      expect(aktionen().kopierHinweis).toBe('Kopiert den Text');
    });

    it('kopiert am Kommentar die angezeigte Fassung mit „Quelle:“ darunter, nur Text steht im Menue', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { short_text: 'Kurzfassung', ...MIT_HERKUNFT })));
      component.fassungWaehlen('kurz');
      fixture.detectChanges();

      expect(aktionen().kopierText).toBe('Kurzfassung\n\nQuelle: https://example.org/studie');
      expect(aktionen().zweiteKopie).toEqual({ text: 'Kurzfassung', wort: 'Nur Text kopieren' });
      expect(aktionen().kopierHinweis).toBe('Kopiert Text und Quelle');
    });

    it('kopiert an der Hintergrundinfo Text samt Quelle, nur Text steht im Menue', () => {
      zeigen(ausSuchergebnis(paket('generictext_result', { content_type: 'generictext', ...MIT_HERKUNFT })));

      expect(aktionen().kopierText).toBe('Test text\n\nQuelle: https://example.org/studie');
      expect(aktionen().zweiteKopie).toEqual({ text: 'Test text', wort: 'Nur Text kopieren' });
      expect(aktionen().kopierHinweis).toBe('Kopiert Text und Quelle');
    });

    it('kopiert an der Hintergrundinfo ohne Herkunft nur den Text', () => {
      zeigen(ausSuchergebnis(paket('generictext_result', { content_type: 'generictext' })));

      expect(aktionen().kopierText).toBe('Test text');
      expect(aktionen().zweiteKopie).toBeNull();
    });

    it('kopiert am Post den Link als Quelle darunter', () => {
      zeigen(ausSuchergebnis(postPaket()));

      expect(aktionen().kopierText).toBe('Erneuerbare Energien konsequent ausbauen\n\nQuelle: https://social.example/posts/1');
      expect(aktionen().zweiteKopie).toEqual({ text: 'Erneuerbare Energien konsequent ausbauen', wort: 'Nur Text kopieren' });
    });

    it('sagt am Bild, dass der Knopf die Bildunterschrift kopiert', () => {
      zeigen(ausSuchergebnis(paket('image_result', { content_type: 'image', image_url: 'https://example.org/dach.jpg', text: 'Solardach' })));

      expect(aktionen().kopierHinweis).toBe('Kopiert die Bildunterschrift');
      expect(aktionen().zweiteKopie).toBeNull();
    });

    it('zaehlt auch die zweite Variante als Nutzung an der Karte', fakeAsync(() => {
      zeigen(ausSuchergebnis(paket('commentary_result', { usage_count: 6, ...MIT_HERKUNFT })));

      aktionen().zweiteKopieren();
      fixture.detectChanges();

      expect(element('.karte-nutzung').textContent!.trim()).toBe('7× genutzt');
      tick(600);
    }));
  });

  describe('Zweck und Stil (#357)', () => {
    it('zeigt den Stil und markiert Beitraege fuer die eigenen Leute', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { zweck: 'eigene_leute', style: 'persoenlich' })));

      expect(element('.karte-eigene-leute')?.textContent).toContain('Für Gleichgesinnte');
      expect(element('.karte-stil')?.textContent).toContain('persönlich');
    });

    it('markiert Kommentare fuer die Kommentarspalte nicht und zeigt ohne Stil keinen', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { zweck: 'kommentarspalte' })));

      expect(element('.karte-eigene-leute')).toBeNull();
      expect(element('.karte-stil')).toBeNull();
      expect(element('.karte-angaben')).toBeNull();
    });

    it('zeigt den Stil auch bei einem Kommentar fuer die Kommentarspalte', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { style: 'brueckenbauend' })));

      expect(element('.karte-eigene-leute')).toBeNull();
      expect(element('.karte-stil')?.textContent).toContain('freundlich');
    });

    it('zeigt den Stil als Chip, der beim Antippen erklaert, was er bewirkt (#641)', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { style: 'brueckenbauend' })));
      const chip = element<HTMLButtonElement>('button.karte-stil');

      expect(chip.getAttribute('aria-label')).toBe('Stil: freundlich, Erklärung öffnen');
      expect(getComputedStyle(chip).fontStyle).toBe('normal');
      chip.click();
      fixture.detectChanges();

      expect(document.querySelector('.stil-erklaerung')?.textContent!.trim()).toBe('freundlich: holt Unentschiedene ab, ohne sie vorzuführen');
    });

    describe('Beitragsseite: Herkunft und Stil rechts (angabenRechts, 17.12.2026)', () => {
      const mitHerkunft = () =>
        ausSuchergebnis(
          paket('commentary_result', {
            style: 'sachlich',
            autor_name: 'Lena',
            created: '2026-12-14T10:00:00Z',
            references: [{ reference_id: 'r-1', reference_text: 'https://www.destatis.de/pkw', reference_description: 'Pkw-Bestand' }],
          }),
        );

      it('zeigt Herkunftszeile und Stil-Chip nicht, weil beides rechts steht; die Markierung bleibt', () => {
        zeigen(ausSuchergebnis(paket('commentary_result', { zweck: 'eigene_leute', style: 'sachlich', references: [{ reference_id: 'r-1', reference_text: 'https://destatis.de' }] })), { angabenRechts: true });

        expect(element('.karte-quellen')).toBeNull();
        expect(element('.karte-stil')).toBeNull();
        expect(element('.karte-eigene-leute')?.textContent).toContain('Für Gleichgesinnte');
      });

      it('laesst auf der alten Beitragsseite (namenStil voll, ohne angabenRechts) Herkunft und Stil auf der Karte', () => {
        zeigen(mitHerkunft(), { namenStil: 'voll' });

        expect(element('.karte-meta-text').textContent).toContain('aus der Community');
        expect(element('.karte-quellen')).not.toBeNull();
        expect(element('.karte-stil')).not.toBeNull();
      });

      it('aendert mit angabenRechts allein den Namen nicht: der bleibt leise', () => {
        zeigen(mitHerkunft(), { angabenRechts: true });

        expect(element('.karte-meta-text').textContent).toContain('Von Lena');
        expect(element('.karte-meta-text').textContent).not.toContain('aus der Community');
        expect(element('.karte-alter')).toBeNull();
      });
    });

    describe('Markierung fuer die eigenen Leute (Variante D, Tanne)', () => {
      const TANNE = 'rgb(0, 84, 55)'; // var(--akzent-schrift), #005437
      const WEISS = 'rgb(255, 255, 255)';

      function eigeneLeute(variante: KartenVariante = 'voll'): void {
        zeigen(ausSuchergebnis(paket('commentary_result', { zweck: 'eigene_leute' })), { variante });
      }

      // Designrunde 17.11., Variante A: In der vollen Karte eine kleine Zeile in Tanne ueber dem Titel
      it('steht in der vollen Karte als kleine Zeile in Tanne, ohne Fuellung', () => {
        eigeneLeute();
        const zeile = getComputedStyle(element('.karte-kopf .karte-angaben'));
        const etikett = getComputedStyle(element('.karte-kopf .karte-eigene-leute'));

        expect(zeile.color).toBe(TANNE);
        expect(zeile.fontSize).toBe('14px');
        expect(zeile.textTransform).toBe('uppercase');
        expect(etikett.backgroundColor).toBe('rgba(0, 0, 0, 0)');
        expect(etikett.color).toBe(TANNE);
      });

      it('gibt der ganzen Karte links einen Rand in Tanne', () => {
        eigeneLeute();
        const karte = getComputedStyle(element('.karte'));

        expect(element('.karte').classList).toContain('karte--eigene-leute');
        expect(karte.borderLeftWidth).toBe('6px');
        expect(karte.borderLeftStyle).toBe('solid');
        expect(karte.borderLeftColor).toBe(TANNE);
      });

      // Designrunde 17.11.: Die Zeile ueber dem Titel sagt es schon, keine zweite Zeile im Fuss
      it('steht als kleine Zeile ueber dem Titel, ohne doppelten Hinweis im Fuss', () => {
        eigeneLeute();
        const block = element('.titel-block');

        expect(block.firstElementChild?.classList).toContain('karte-angaben');
        expect(block.querySelector('.karte-angaben + .karte-titel')).not.toBeNull();
        expect(element('.karte-inhalt .karte-angaben')).toBeNull();
        expect(element('.karte-fuss')?.textContent).not.toContain('nicht für Kommentarspalten');
      });

      it('laesst Kommentare fuer die Kommentarspalte ohne Rand und ohne Hinweis', () => {
        zeigen(ausSuchergebnis(paket('commentary_result', { zweck: 'kommentarspalte', style: 'sachlich' })));

        expect(element('.karte').classList).not.toContain('karte--eigene-leute');
        expect(getComputedStyle(element('.karte')).borderLeftWidth).toBe('0px');
        expect(element('.karte-eigene-leute')).toBeNull();
      });
    });
  });

  describe('Fassungen (#355)', () => {
    function nutzungsMelder(): jasmine.SpyObj<UsageTrackingService> {
      return TestBed.inject(UsageTrackingService) as jasmine.SpyObj<UsageTrackingService>;
    }

    it('meldet beim Kopieren die angezeigte Fassung', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { short_text: 'Kurzfassung', long_text: 'Langfassung' })));

      component.fassungWaehlen('mittel');
      fixture.detectChanges();
      aktionen().kopieren();
      component.fassungWaehlen('kurz');
      fixture.detectChanges();
      aktionen().kopieren();
      component.fassungWaehlen('lang');
      fixture.detectChanges();
      aktionen().kopieren();

      expect(nutzungsMelder().trackContentUsage.calls.allArgs()).toEqual([
        ['test-id', 'mittel'],
        ['test-id', 'kurz'],
        ['test-id', 'lang'],
      ]);
    });

    it('meldet am Kommentar ohne weitere Fassungen Mittel', () => {
      zeigen(ausSuchergebnis(paket('commentary_result')));

      aktionen().kopieren();

      expect(nutzungsMelder().trackContentUsage).toHaveBeenCalledWith('test-id', 'mittel');
    });

    it('meldet bei anderen Beitragstypen keine Fassung', () => {
      zeigen(ausSuchergebnis(paket('generictext_result')));

      aktionen().kopieren();

      expect(nutzungsMelder().trackContentUsage.calls.mostRecent().args).toEqual(['test-id', undefined]);
    });

    function meinBeitrag(): ContentResult {
      return {
        id: 'b-1',
        created: new Date().toISOString(),
        text: 'Mittelfassung',
        content_type: 'commentary',
        score: 0,
        title: 'Wärmepumpe lohnt sich auch im Altbau',
        short_text: 'Kurzfassung',
        usage_count: 9,
        nutzung_letzte_7_tage: 3,
        nutzung_je_fassung: {
          kurz: { nutzung: 3, letzte_7_tage: 1 },
          mittel: { nutzung: 4, letzte_7_tage: 0 },
        },
      };
    }

    function zeilen(auswahl: string): string[] {
      return Array.from(fixture.nativeElement.querySelectorAll('.nutzung-je-fassung li')).map((li) =>
        Array.from((li as HTMLElement).querySelectorAll(auswahl))
          .map((teil) => teil.textContent!.trim())
          .join(' '),
      );
    }

    it('zeigt in Meine Beitraege Nutzung und Zuwachs je Fassung', () => {
      zeigen(ausBeitrag(meinBeitrag()));

      // 9 insgesamt, 7 davon mit Fassung: 2 stammen aus der Zeit vor der Zaehlung je Fassung.
      // Vom Zuwachs 3 entfaellt 1 auf Kurz, der Rest von 2 auf "ohne Fassung".
      expect(zeilen('[aria-hidden="true"]')).toEqual(['Kurz 3× +1', 'Mittel 4×', 'ohne Fassung 2× +2']);
    });

    it('liest die Nutzung je Fassung in Worten vor', () => {
      zeigen(ausBeitrag(meinBeitrag()));

      expect(zeilen('.cdk-visually-hidden')).toEqual([
        'Kurz: 3-mal genutzt, 1 davon in den letzten 7 Tagen',
        'Mittel: 4-mal genutzt',
        'ohne Fassung: 2-mal genutzt, 2 davon in den letzten 7 Tagen',
      ]);
    });

    it('laesst Fassungen mit 0 weg', () => {
      const beitrag = meinBeitrag();
      beitrag.usage_count = 3;
      beitrag.nutzung_letzte_7_tage = 1;
      beitrag.nutzung_je_fassung = { kurz: { nutzung: 3, letzte_7_tage: 1 }, mittel: { nutzung: 0, letzte_7_tage: 0 } };
      zeigen(ausBeitrag(beitrag));

      expect(zeilen('[aria-hidden="true"]')).toEqual(['Kurz 3× +1']);
    });

    it('zeigt ganz ohne Nutzung keine Leiste statt dreimal 0×', () => {
      const beitrag = meinBeitrag();
      beitrag.usage_count = 0;
      beitrag.nutzung_letzte_7_tage = 0;
      beitrag.nutzung_je_fassung = { kurz: { nutzung: 0, letzte_7_tage: 0 }, mittel: { nutzung: 0, letzte_7_tage: 0 } };
      zeigen(ausBeitrag(beitrag));

      expect(element('.nutzung-je-fassung')).toBeNull();
    });

    it('zeigt ausserhalb von Meine Beitraege keine Nutzung je Fassung', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { short_text: 'Kurzfassung' })));

      expect(element('.nutzung-je-fassung')).toBeNull();
    });
  });

  describe('Mobile Badge Display', () => {
    // Namen „Karte leise, Seite voll“ (Sebastian 17.12.2026): in Listen und Suche nur der Name klein im
    // Fuß, ohne Datum; auf der Beitragsseite (namenStil 'voll') der Name fett, „aus der Community“ und das
    // Datum lang. Das Alter als Pille im Kopf gibt es seit 09.12. nicht mehr.
    function alter(): HTMLTimeElement | null {
      return element('.karte-meta time.karte-alter') as HTMLTimeElement | null;
    }

    function metaText(): string {
      return element('.karte-meta-text')!.textContent!.replace(/\s+/g, ' ').trim();
    }

    it('zeigt in Listen nur den Namen klein, ohne „Von:“ und ohne Datum; vorgelesen „Von …“', () => {
      const vor5Stunden = new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString();
      zeigen(ausSuchergebnis(paket('commentary_result', { created: vor5Stunden, usage_count: 5, autor_name: 'Kim G.' })));

      expect(component.namenStil).toBe('leise');
      expect(alter()).toBeNull();
      const name = element('[data-testid="karte-name"]');
      expect(name.querySelector('.cdk-visually-hidden')!.textContent).toBe('Von ');
      expect(name.textContent!.trim()).toBe('Von Kim G.');
      expect(name.classList).not.toContain('karte-name--voll');
      expect(getComputedStyle(name).fontSize).toBe('14px');
      expect(getComputedStyle(name).fontWeight).toBe('400');
      expect(metaText()).toBe('Von Kim G. · 5× genutzt');
      expect(element('.badge-neu')).toBeNull();
      expect(element('.karte-pillen')).toBeNull();
    });

    it('zeigt in Listen weder Abzeichen noch Teams am Namen', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', {
        autor_name: 'Kim G.',
        autor_abzeichen: 3,
        autor_teams: [{ name: 'Bayreuth', motiv: 'waage', motiv_name: 'Waage' }],
      })));

      expect(element('.autor-abzeichen')).toBeNull();
      expect(element('[data-testid="autor-teams"]')).toBeNull();
    });

    it('zeigt an schlanker und schlichter Karte und in der Karte „gespeichert“ kein Datum', () => {
      const vor3Stunden = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
      for (const eingaben of [{ schlank: true }, { schlicht: true }, { abstimmenSichtbar: false }]) {
        zeigen(ausSuchergebnis(paket('commentary_result', { created: vor3Stunden })), eingaben);
        expect(alter()).withContext(JSON.stringify(eingaben)).toBeNull();
      }
    });

    it('zeigt in Meine Antworten das Datum kurz klein im Fuß („14. Dez.“), ohne Namen', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { created: '2026-12-14T10:30:00Z', autor_name: 'Lena K.' })), { eigenesAlbum: true });

      expect(alter()!.textContent!.trim()).toBe('14. Dez.');
      expect(alter()!.getAttribute('datetime')).toBe('2026-12-14T10:30:00Z');
      expect(element('.karte-fuss .karte-meta time')).toBeTruthy();
      expect(element('[data-testid="karte-name"]')).toBeNull();
    });

    it('zeigt auf der Beitragsseite „Name aus der Community · 16. Dez. 2026“, den Namen fett', () => {
      const erstellt = '2026-12-16T10:30:00Z';
      zeigen(ausSuchergebnis(paket('commentary_result', { created: erstellt, autor_name: 'Lena K.' })), { namenStil: 'voll' });

      const name = element('[data-testid="karte-name"]');
      expect(name.tagName).toBe('B');
      expect(name.textContent!.trim()).toBe('Lena K.');
      expect(getComputedStyle(name).fontWeight).toBe('700');
      expect(alter()!.textContent!.trim()).toBe('16. Dez. 2026');
      expect(alter()!.getAttribute('datetime')).toBe(erstellt);
      expect(metaText()).toBe('Lena K. aus der Community · 16. Dez. 2026');
    });

    it('nennt auf der Beitragsseite den eigenen Beitrag „Du“, ohne „aus der Community“', () => {
      const daten = ausSuchergebnis(paket('commentary_result', { created: '2026-12-16T10:30:00Z' }));
      zeigen({ ...daten, autor: 'test-user', eigen: true, autorName: 'Kim Grün' }, { namenStil: 'voll' });

      expect(metaText()).toBe('Du · 16. Dez. 2026');
    });

    it('zeigt auf der Beitragsseite ohne Anmeldung nur das Datum', () => {
      const auth = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;
      auth.getUserInfo.and.returnValue(null);
      zeigen(ausSuchergebnis(paket('commentary_result', { created: '2026-12-16T10:30:00Z', autor_name: 'Lena K.' })), {
        namenStil: 'voll',
      });

      expect(element('[data-testid="karte-name"]')).toBeNull();
      expect(metaText()).toBe('16. Dez. 2026');
    });

    it('zeigt keine Pille „viel genutzt“: die Zahl steht unten, der Titel braucht die Breite (15.12.2026)', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { usage_count: 13 })));

      expect(element('.karte-badges')!.textContent).not.toContain('genutzt');
      expect(element('.karte-meta-text')!.textContent).toContain('13× genutzt');
    });

    it('kürzt den Titel auf der Beitragsseite nicht, im Karussell schon', () => {
      const zeilen = () => getComputedStyle(element('.karte-titel')!).webkitLineClamp;
      zeigen(ausSuchergebnis(paket('commentary_result', {})));
      expect(zeilen()).toBe('3');

      zeigen(ausSuchergebnis(paket('commentary_result', {})), { titelFokussierbar: true });
      expect(zeilen()).toBe('none');
    });

    it('zeigt Nutzung und Kopieren lesbar gross statt 11/12 px (Nutzerfuehrung 13.11.)', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { usage_count: 6 })));

      expect(parseFloat(getComputedStyle(element('.karte-nutzung')).fontSize)).toBeGreaterThanOrEqual(14);
      expect(parseFloat(getComputedStyle(element('.kopieren-knopf')).fontSize)).toBeGreaterThanOrEqual(15);
    });

    it('zaehlt die Nutzung nach dem Kopieren hoch', fakeAsync(() => {
      zeigen(ausSuchergebnis(paket('commentary_result', { usage_count: 6 })));

      element<HTMLButtonElement>('.kopieren-knopf').click();
      fixture.detectChanges();

      expect(element('.karte-nutzung').textContent!.trim()).toBe('7× genutzt');
      tick(600);
    }));

    it('zaehlt die eigene Kopie auch dann nicht hoch, wenn die Anmeldung spaeter ankommt', fakeAsync(() => {
      const auth = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;
      auth.getUserInfo.and.returnValue(null);
      userInfo$.next(null);
      const daten = ausSuchergebnis(paket('commentary_result', { usage_count: 6 }));
      zeigen({ ...daten, autor: 'test-user', eigen: true });

      auth.getUserInfo.and.returnValue({ isAuthenticated: true, userId: 'test-user' } as UserInfo);
      userInfo$.next({ isAuthenticated: true, userId: 'test-user' } as UserInfo);
      fixture.detectChanges();

      element<HTMLButtonElement>('.kopieren-knopf').click();
      fixture.detectChanges();

      expect(element('.karte-nutzung').textContent!.trim()).toBe('6× genutzt');
      tick(600);
    }));

    it('zaehlt die eigene Kopie nicht hoch', fakeAsync(() => {
      const daten = ausSuchergebnis(paket('commentary_result', { usage_count: 6 }));
      zeigen({ ...daten, autor: 'test-user', eigen: true });

      element<HTMLButtonElement>('.kopieren-knopf').click();
      fixture.detectChanges();

      expect(element('.karte-nutzung').textContent!.trim()).toBe('6× genutzt');
      tick(600);
    }));
  });

  describe('Voting', () => {
    beforeEach(() => zeigen(ausSuchergebnis(postPaket())));

    it('should initialize with no votes', () => {
      expect(aktionen().isLiked).toBeFalse();
      expect(aktionen().isDisliked).toBeFalse();
    });

    it('should set like when not voted', fakeAsync(() => {
      votingService.setLike.and.returnValue(of({} as any));

      aktionen().toggleLike();
      tick(50);

      expect(votingService.setLike).toHaveBeenCalledWith(POST_ID);
      expect(aktionen().isLiked).toBeTrue();
      expect(aktionen().isDisliked).toBeFalse();
    }));

    it('should remove like when already liked', fakeAsync(() => {
      aktionen().isLiked = true;
      votingService.removeLike.and.returnValue(of({} as any));

      aktionen().toggleLike();
      tick(50);

      expect(votingService.removeLike).toHaveBeenCalledWith(POST_ID);
      expect(aktionen().isLiked).toBeFalse();
    }));

    it('should set dislike when not voted', fakeAsync(() => {
      votingService.setDislike.and.returnValue(of({} as any));

      aktionen().toggleDislike();
      tick(50);

      expect(votingService.setDislike).toHaveBeenCalledWith(POST_ID);
      expect(aktionen().isDisliked).toBeTrue();
      expect(aktionen().isLiked).toBeFalse();
    }));

    it('should roll back and notify on vote error', fakeAsync(() => {
      votingService.setLike.and.returnValue(throwError(() => ({ status: 500 })));

      aktionen().toggleLike();
      expect(aktionen().isLiked).toBeTrue();
      tick(50);

      expect(snackBar.open).toHaveBeenCalledWith('Fehler beim Abstimmen', 'Schließen', jasmine.objectContaining({ duration: 3000 }));
      expect(aktionen().isLiked).toBeFalse();
    }));

    it('should apply active-button class when liked', () => {
      zeigen(ausSuchergebnis(postPaket({ user_vote: 'like' })));

      const knoepfe = fixture.nativeElement.querySelectorAll('.stimme-knopf');
      expect(knoepfe[0].classList.contains('active-button')).toBeTrue();
    });
  });

  describe('Statement', () => {
    function alsAdmin(): void {
      const auth = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;
      auth.getUserInfo.and.returnValue({ isAuthenticated: true, userId: 'test-user', isAdmin: true } as UserInfo);
    }

    it('zeigt Nutzer:innen die Aussage ganz, ohne Aufklapper und ohne Prozentwerte (#640, R39)', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', {}, { statement_similarity_score: 1.13 })));

      const zeile = element('.statement-zeile');
      expect(zeile.classList).toContain('statement-zeile--fest');
      expect(zeile.getAttribute('role')).toBeNull();
      expect(zeile.getAttribute('aria-expanded')).toBeNull();
      expect(element('.statement-pfeil')).toBeNull();
      expect(element('.statement-vorschau').textContent).toContain('Test statement');
      expect(getComputedStyle(element('.statement-vorschau')).whiteSpace).toBe('normal');

      zeile.click();
      fixture.detectChanges();
      expect(element('.statement-details')).toBeNull();
      expect(fixture.nativeElement.textContent).not.toContain('%');
    });

    it('blendet die Zeile "Antwort auf" auf Wunsch aus, Admins behalten den Aufklapper mit den Werten', () => {
      zeigen(ausSuchergebnis(paket('commentary_result')), { antwortAufZeigen: false });
      expect(element('.statement')).toBeNull();

      alsAdmin();
      zeigen(ausSuchergebnis(paket('commentary_result')), { antwortAufZeigen: false });
      element('.statement-zeile').click();
      fixture.detectChanges();
      expect(element('.statement-details').textContent).toContain('Suchübereinstimmung: 90%');
    });

    it('zeigt Admins ohne Suchwerte (Feed, Beitragsseite) nur die Zeile, ohne 0 %', () => {
      alsAdmin();
      const ohne = { ...paket('commentary_result'), statement_similarity_score: 0, reply_relevance: 0 };
      zeigen(ausSuchergebnis(ohne));
      expect(element('.statement-zeile--fest')).not.toBeNull();
      expect(fixture.nativeElement.textContent).not.toContain('Suchübereinstimmung');

      zeigen(ausSuchergebnis(ohne), { antwortAufZeigen: false });
      expect(element('.statement')).toBeNull();
    });

    it('setzt den Titel als h3, auf Wunsch als h4', () => {
      zeigen(ausSuchergebnis(paket('commentary_result')));
      expect(element('.karte-titel').tagName).toBe('H3');

      zeigen(ausSuchergebnis(paket('commentary_result')), { titelEbene: 4 });
      expect(element('.karte-titel').tagName).toBe('H4');
      expect(element('.karte-titel a.titel-link')).toBeTruthy();
    });

    it('zeigt die Aussage ohne Anmeldung ebenso ohne Werte', () => {
      const auth = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;
      auth.getUserInfo.and.returnValue(null);
      zeigen(ausSuchergebnis(paket('commentary_result')));

      expect(element('.statement-zeile--fest')).not.toBeNull();
      expect(fixture.nativeElement.textContent).not.toContain('Suchübereinstimmung');
    });

    it('zeigt Admins die Aussage zugeklappt und klappt sie mit den Werten im Fluss auf', () => {
      alsAdmin();
      zeigen(ausSuchergebnis(paket('commentary_result')));
      expect(element('.statement-vorschau').textContent).toContain('Test statement');
      expect(element('.statement-details')).toBeNull();

      element('.statement-zeile').click();
      fixture.detectChanges();

      const details = element('.statement-details');
      expect(getComputedStyle(details).position).toBe('static');
      expect(details.textContent).toContain('Suchübereinstimmung: 90%');
      expect(details.textContent).toContain('Antwortqualität: 85%');
      expect(element('.statement-zeile').getAttribute('aria-expanded')).toBe('true');
    });

    it('zeigt die Aussage als Kontextzeile vor Titel und Text (#599)', () => {
      zeigen(ausSuchergebnis(paket('commentary_result')));
      const statement = element('.statement');
      const kopf = element('.karte-kopf');
      expect(statement.compareDocumentPosition(kopf) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('zeigt die Nutzung erst ab 5 (Maintainer 22.12.2026)', fakeAsync(() => {
      zeigen(ausSuchergebnis(paket('commentary_result', { usage_count: 4 })));
      expect(element('.karte-nutzung')).toBeNull();
      expect(fixture.nativeElement.textContent).not.toContain('genutzt');

      element<HTMLButtonElement>('.kopieren-knopf').click();
      fixture.detectChanges();
      expect(element('.karte-nutzung').textContent!.trim()).toBe('5× genutzt');
      tick(600);
    }));

    it('zeigt die Nutzung beschriftet in der Meta-Zeile statt als Kreis im Kopf (#599)', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { usage_count: 5 })));
      expect(element('.karte-kopf')!.textContent).not.toContain('×');
      expect(element('.karte-meta').textContent).toContain('5× genutzt');
    });

    it('zeigt ohne Aussage keinen Aufklapper', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', {}, { statement_text: '' })));

      expect(element('.statement')).toBeNull();
    });
  });

  describe('Text', () => {
    it('wechselt zwischen Kurz, Standard und Lang und kopiert die angezeigte Fassung', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { short_text: 'Kurzfassung', long_text: 'Langfassung' })));
      expect(element('.karte-text').textContent!.trim()).toBe('Kurzfassung');

      component.fassungWaehlen('lang');
      fixture.detectChanges();

      expect(element('.karte-text').textContent!.trim()).toBe('Langfassung');
      expect(aktionen().kopierText).toBe('Langfassung');
    });

    it('beschriftet die Reiter nur mit der Fassung, die Zeichenzahl hoeren nur Screenreader (09.12.)', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { short_text: 'Kurzfassung', long_text: 'Langfassung' })));
      const knoepfe = Array.from(fixture.nativeElement.querySelectorAll('.textlaenge mat-button-toggle')) as HTMLElement[];

      expect(knoepfe.map((knopf) => knopf.textContent!.replace(/\s+/g, ' ').trim())).toEqual([
        'Kurz',
        'Mittel',
        'Lang',
      ]);
      expect(knoepfe[0].querySelector('button')!.getAttribute('aria-label')).toBe('Kurz, 11 Zeichen');
    });

    it('zeigt nur die vorhandenen Fassungen als Reiter', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { long_text: 'Langfassung' })));
      const beschriftungen = Array.from(fixture.nativeElement.querySelectorAll('.textlaenge mat-button-toggle')).map(
        (knopf) => (knopf as HTMLElement).textContent!.replace(/\s+/g, ' ').trim(),
      );

      expect(beschriftungen).toEqual(['Mittel', 'Lang']);
    });

    it('waehlt die kuerzeste Fassung vor, die auf X passt (#641)', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { short_text: 'Kurzfassung', long_text: 'Langfassung' })));
      expect(component.angezeigteFassung).toBe('kurz');
      expect(element('.textlaenge .mat-button-toggle-checked').textContent).toContain('Kurz');

      zeigen(ausSuchergebnis(paket('commentary_result', { text: 'M'.repeat(200), long_text: 'L'.repeat(900) })));
      expect(component.angezeigteFassung).toBe('mittel');

      zeigen(ausSuchergebnis(paket('commentary_result', { text: 'M'.repeat(400), long_text: 'L'.repeat(900) })));
      expect(component.angezeigteFassung).toBe('mittel');
    });

    it('bleibt in der Formular-Vorschau beim Tippen bei der gewaehlten Fassung', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { short_text: 'Kurzfassung' })), { vorschau: true });
      expect(component.angezeigteFassung).toBe('mittel');

      component.fassungWaehlen('kurz');
      fixture.componentRef.setInput('daten', ausSuchergebnis(paket('commentary_result', { short_text: 'Kurzfassung', text: 'Neuer Text' })));
      fixture.detectChanges();
      expect(component.angezeigteFassung).toBe('kurz');

      component.fassungWaehlen('mittel');
      fixture.componentRef.setInput('daten', ausSuchergebnis(paket('commentary_result', { short_text: 'Kurzfassung', text: 'Neuer Text 2' })));
      fixture.detectChanges();
      expect(component.angezeigteFassung).toBe('mittel');
    });

    it('behaelt die Reiter beim Wechsel der Fassung, damit der Fokus bleibt', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { short_text: 'Kurzfassung', long_text: 'Langfassung' })));
      const vorher = element('.textlaenge mat-button-toggle');

      component.fassungWaehlen('lang');
      fixture.detectChanges();

      expect(element('.textlaenge mat-button-toggle')).toBe(vorher);
    });

    it('setzt die Marke "passt auf Mastodon/Bluesky/X" nur, wenn die angezeigte Fassung passt', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { text: 'M'.repeat(400), short_text: 'Kurzfassung' })));
      expect(element('.fassung-marke')?.textContent).toContain('passt auf Mastodon/Bluesky/X');

      component.fassungWaehlen('mittel');
      fixture.detectChanges();
      expect(element('.fassung-marke')).toBeNull();
    });

    // Streifen "Frisch aus der Community" auf der Startseite (16.11.)
    it('laesst schlank die Marke "passt auf Mastodon/Bluesky/X" und das Alter weg, sonst nichts', () => {
      // Ein Datum steht ohnehin nur auf der Beitragsseite (namenStil 'voll', 17.12.2026)
      const vor3Tagen = new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString();
      const daten = ausSuchergebnis(paket('commentary_result', { text: 'M'.repeat(400), short_text: 'Kurzfassung', created: vor3Tagen }));
      zeigen(daten);
      expect(element('.fassung-marke')).toBeTruthy();

      zeigen(daten, { schlank: true });
      expect(element('.fassung-marke')).toBeNull();
      expect(element('.karte-meta')?.textContent ?? '').not.toMatch(/vor|gerade|·/);
      expect(element('.textlaenge')).toBeTruthy();
      expect(element('app-karten-aktionen')).toBeTruthy();
    });

    it('zeigt schlank und ohne Anmeldung nur die Nutzung, ohne Trenner davor', () => {
      const auth = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;
      auth.getUserInfo.and.returnValue(null);
      // Älter als 24 Stunden: das Alter fehlt schlank; jünger stünde „vor … Std.“ davor (09.12.)
      const vor3Tagen = new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString();
      zeigen(ausSuchergebnis(paket('commentary_result', { usage_count: 5, created: vor3Tagen })), { schlank: true });

      expect(element('.karte-meta-text').textContent!.trim()).toBe('5× genutzt');
    });

    it('zeichnet die gewaehlte Fassung wie die Tabs: Tanne-Text auf --primaer-tint (#512)', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { short_text: 'Kurzfassung', long_text: 'Langfassung' })));
      const gewaehlt = element('.textlaenge .mat-button-toggle-checked');

      expect(getComputedStyle(gewaehlt).color).toBe('rgb(0, 84, 55)');
      expect(getComputedStyle(gewaehlt).backgroundColor).toBe('rgb(235, 246, 239)');
    });

    it('zeigt ohne Kurz- und Langfassung keinen Umschalter', () => {
      zeigen(ausSuchergebnis(paket('generictext_result')));

      expect(element('.textlaenge')).toBeNull();
    });

    it('zeigt bei leerer oder nur aus Leerzeichen bestehender Fassung keinen Umschalter', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { short_text: '', long_text: '   ' })));

      expect(element('.textlaenge')).toBeNull();
    });

    it('kuerzt langen Text und klappt ihn mit "mehr" auf', () => {
      zeigen(ausSuchergebnis(paket('generictext_result', { text: 'Sehr langer Text. '.repeat(200) })));

      component.pruefeKuerzung();
      fixture.detectChanges();
      const knopf = element<HTMLButtonElement>('.mehr-knopf');
      expect(knopf.textContent!.trim()).toBe('mehr');

      knopf.click();
      fixture.detectChanges();

      expect(element('.karte-text').classList).toContain('aufgeklappt');
      expect(element('.mehr-knopf').textContent!.trim()).toBe('weniger');
    });

    it('zeigt bei kurzem Text keinen "mehr"-Knopf', () => {
      zeigen(ausSuchergebnis(paket('generictext_result')));

      component.pruefeKuerzung();
      fixture.detectChanges();

      expect(element('.mehr-knopf')).toBeNull();
    });
  });

  // Trefferseite, V3 (Designrunde 17.11.)
  describe('Schlicht und aufklappbar (Trefferseite)', () => {
    const QUELLE = 'https://www.umweltbundesamt.de/themen/tempolimit';
    const voll = () =>
      ausSuchergebnis(
        paket('commentary_result', {
          text: 'M'.repeat(200),
          short_text: 'Kurzfassung',
          created: new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString(),
          long_text: 'L'.repeat(500),
          references: [{ reference_id: 'r-1', created: '', reference_text: QUELLE }],
        }),
      );

    it('laesst schlicht "passt auf Mastodon/Bluesky/X" und Datum weg; Teilen steht nie in der Zeile', () => {
      zeigen(voll());
      expect(element('.fassung-marke')).toBeTruthy();
      expect(element('.quelle-icon')).toBeTruthy();
      expect(element('.quelle').textContent).toContain('Herkunft:');
      expect(element('.teilen-knopf')).toBeNull();
      expect(element('.karte--schlicht')).toBeNull();

      zeigen(voll(), { schlicht: true });
      expect(element('.karte--schlicht')).toBeTruthy();
      expect(element('.fassung-marke')).toBeNull();
      // 📚 statt des Worts, auch schlicht (Geschwaetzigkeit 09.12.); „Quelle:“ hoeren Screenreader
      expect(element('.quelle-icon')).toBeTruthy();
      expect(element('.quelle-wort').textContent!.trim()).toBe('Quelle:');
      expect(element('.quelle-wort').classList).toContain('cdk-visually-hidden');
      expect(element('.quelle-link').textContent!.trim()).toBe('umweltbundesamt.de');
      expect(element('.karte-meta')?.textContent ?? '').not.toMatch(/vor|gerade/);
      // Teilen steht im ⋮-Menü, nicht in der Aktionszeile (23.12.2026)
      expect(element('.teilen-knopf')).withContext('Teilen in der Aktionszeile').toBeNull();
      // Bleibt: Reiter (vorgelesen mit Zeichenzahl), Stimmen, Kopieren, Menue.
      expect(element('.textlaenge')).toBeTruthy();
      expect(element('mat-button-toggle button').getAttribute('aria-label')).toMatch(/Zeichen/);
      expect(element('.stimmen')).toBeTruthy();
      expect(element('.kopieren-knopf')).toBeTruthy();
      expect(element('.menue-knopf')).toBeTruthy();
    });

    it('kürzt den Titel schlicht nicht, auch eingeklappt (Persona-Test P16)', () => {
      zeigen(voll(), { schlicht: true });
      expect(getComputedStyle(element('.karte-titel')).getPropertyValue('-webkit-line-clamp')).toBe('none');

      zeigen(voll(), { schlicht: true, aufklappbar: true, titelEbene: 4 });
      expect(getComputedStyle(element('.aufklapp-titel')).getPropertyValue('-webkit-line-clamp')).toBe('none');

      zeigen(voll());
      expect(getComputedStyle(element('.karte-titel')).getPropertyValue('-webkit-line-clamp')).toBe('3');
    });

    it('zeigt Autor und Datum in mindestens 13 px (Persona-Test P18)', () => {
      zeigen(voll());
      expect(parseFloat(getComputedStyle(element('.karte-meta')).fontSize)).toBeGreaterThanOrEqual(13);
    });

    it('zeigt eingeklappt nur Symbol, Titel und Pfeil im Knopf; die volle Karte erst aufgeklappt', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { text: 'M'.repeat(200), guete: 7, guete_erfuellt: ['quelle'] })), {
        schlicht: true,
        aufklappbar: true,
        titelEbene: 4,
      });
      const knopf = element<HTMLButtonElement>('h4.karte-titel button.aufklapp-knopf');
      expect(knopf).toBeTruthy();
      expect(knopf.textContent).toContain('Test Title');
      expect(knopf.getAttribute('aria-expanded')).toBe('false');
      expect(knopf.getAttribute('aria-controls')).toBe(component.koerperId);
      expect(element('.karte-icon')).toBeTruthy();
      expect(element('.karte-inhalt, .karte-fuss, .karte-pillen, .karte-angaben, .titel-link')).toBeNull();
      // Das Siegel bleibt auch eingeklappt oben rechts (Sebastian 09.12.)
      expect(element('.karte-badges .siegel-knopf')).toBeTruthy();
      expect(element(`#${component.koerperId}`).hidden).toBeTrue();
      expect(element('.karte--zu')).toBeTruthy();

      knopf.click();
      fixture.detectChanges();
      expect(knopf.getAttribute('aria-expanded')).toBe('true');
      expect(element(`#${component.koerperId}`).hidden).toBeFalse();
      expect(element('.karte-inhalt')).toBeTruthy();
      expect(element('.kopieren-knopf')).toBeTruthy();
      expect(element('.karte-badges')).toBeTruthy();
      expect(element('.karte--zu')).toBeNull();

      knopf.click();
      fixture.detectChanges();
      expect(knopf.getAttribute('aria-expanded')).toBe('false');
      expect(element('.karte-inhalt')).toBeNull();
    });

    it('klappt per Tastatur auf (ein echter Knopf) und vergibt je Karte eine eigene Koerper-ID', () => {
      zeigen(voll(), { aufklappbar: true });
      const ersteId = component.koerperId;
      const knopf = element<HTMLButtonElement>('.aufklapp-knopf');
      knopf.focus();
      expect(document.activeElement).toBe(knopf);
      expect(knopf.getAttribute('type')).toBe('button');

      zeigen(voll(), { aufklappbar: true });
      expect(component.koerperId).not.toBe(ersteId);
    });

    it('ist ohne aufklappbar nie eingeklappt und hat keinen Aufklapp-Knopf', () => {
      zeigen(voll(), { schlicht: true });
      expect(element('.aufklapp-knopf')).toBeNull();
      expect(element('.titel-link')).toBeTruthy();
      expect(element('.karte-inhalt')).toBeTruthy();
    });
  });

  describe('Varianten (#356)', () => {
    it('zeigt "N Varianten" als Link auf ihre Liste', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { varianten: 3 })));

      const link = element<HTMLAnchorElement>('.karte-varianten');
      expect(link.textContent!.trim()).toContain('3 Varianten');
      expect(link.getAttribute('href')).toBe('/varianten/test-id');
    });

    it('sagt "1 Variante" in der Einzahl', () => {
      zeigen(ausSuchergebnis(paket('commentary_result', { varianten: 1 })));

      expect(element('.karte-varianten').textContent!.trim()).toContain('1 Variante');
    });

    it('zeigt nichts ohne Varianten und nichts in der Vorschau', () => {
      zeigen(ausSuchergebnis(paket('commentary_result')));
      expect(element('.karte-varianten')).toBeNull();

      zeigen(ausSuchergebnis(paket('commentary_result', { varianten: 2 })), { vorschau: true });
      expect(element('.karte-varianten')).toBeNull();
    });
  });

  describe('Vorschau', () => {
    it('laesst ohne Datum das "·" in der Meta-Zeile weg', () => {
      zeigen({ ...ausSuchergebnis(paket('commentary_result')), erstellt: '', autorName: 'Du' }, { vorschau: true });

      expect(element('.karte-meta').textContent!.trim()).toBe('Von Du');
    });

    it('reicht die Vorschau an die Aktionen weiter', () => {
      zeigen(ausSuchergebnis(paket('commentary_result')), { vorschau: true });

      expect(aktionen().vorschau).toBeTrue();
      expect(fixture.debugElement.query(By.directive(KartenAktionenComponent)).nativeElement.classList).toContain(
        'ist-vorschau',
      );
    });

    // Design-Audit A2 (#512): Die feste Breite von 450 px liess die Vorschau aus dem
    // Formularrahmen ragen; als Vorschau fuellt die Karte ihre Spalte, hoechstens 450 px.
    it('fuellt als Vorschau ihre Spalte statt fester 450 px', () => {
      zeigen(ausSuchergebnis(paket('commentary_result')), { vorschau: true });
      const spalte = document.createElement('div');
      spalte.style.width = '400px';
      spalte.appendChild(fixture.nativeElement);
      document.body.appendChild(spalte);

      expect(element('.karte').classList).toContain('karte--vorschau');
      expect(element('.karte').getBoundingClientRect().width).toBe(400);
      spalte.style.width = '600px';
      expect(element('.karte').getBoundingClientRect().width).toBe(450);
      spalte.remove();
    });
  });
  describe('Fremde Bilder (#447)', () => {
    it('laedt kein fremdes Bild, bevor jemand "Bild laden" waehlt', () => {
      zeigen(
        ausSuchergebnis(
          paket('image_result', { content_type: 'image', title: 'Dach', image_url: 'https://example.org/dach.jpg' }),
        ),
      );

      expect(fixture.nativeElement.querySelectorAll('img').length).toBe(0);
      expect(element('.karte-bild button.bild-laden').textContent).toContain('Bild laden');
    });

    it('stellt ohne Klick keine Anfrage an den fremden Server', async () => {
      const anfragen = new Anfragen();
      anfragen.starten();
      try {
        const voll = fremdeAdresse();
        zeigen(ausSuchergebnis(paket('image_result', { content_type: 'image', title: 'Dach', image_url: voll })));

        expect(await anfragen.abwarten()).not.toContain(voll);

        element<HTMLButtonElement>('.karte-bild button.bild-laden').click();
        fixture.detectChanges();
        await bildFertig(element<HTMLImageElement>('.karte-bild img'));
        expect(await anfragen.abwarten()).toContain(voll);
      } finally {
        anfragen.beenden();
      }
    });
  });

  describe('Kopf', () => {
    it('zeigt aus einem Einwurf die Fund-Karte mit Link und dem einen Satz, ohne Saetze, Aktionen und Meta', () => {
      const daten: KartenDaten = {
        id: 'e-1',
        typ: null,
        titel: 'Gute Antwort in den Kommentaren',
        text: null,
        erstellt: new Date().toISOString(),
        autor: 'jemand',
        autorName: null,
        nutzung: null,
        quellen: [],
        einwurfAngaben: {
          einwurfId: 'e-1',
          stufe: 'destilliert',
          link: 'https://www.instagram.com/reel/ABC/',
          linkText: 'instagram.com/reel/ABC',
          saetze: [{ id: 's-1', text: 'Erster Satz', beitraege: 0 } as any, { id: 's-2', text: 'Zweiter', beitraege: 1 } as any],
          beitraege: [],
          beitragZustand: null,
          verwerfbar: true,
          kopfSatz: 'Wärmepumpen lohnen sich im Altbau',
        },
      };

      zeigen(daten, { variante: 'kopf' });

      expect(element('.karte').classList).toContain('stufe-destilliert');
      // Inhalt im Koerper, im Kopf nur die Einordnung
      expect(element('.einwurf-koerper .einwurf-titel').textContent).toContain('Gute Antwort in den Kommentaren');
      expect(element('app-fund-karte .band .einwurf-titel')).toBeNull();
      expect(element('app-fund-karte .band .einwurf-stufe').textContent!.trim()).toBe('In einem Satz');
      expect(element('.linkzeile-host').textContent).toBe('instagram.com');
      expect(element('.einwurf-kopfsatz').textContent).toContain('Wärmepumpen lohnen sich im Altbau');
      expect(element('.einwurf-saetze')).toBeNull();
      expect(element('.einwurf-aktion')).toBeNull();
      expect(element('.einwurf-menue')).toBeNull();
      expect(element('.einwurf-fuss')).toBeNull();
    });

    it('zeigt nur das Band mit Symbol und Titel der Aussage', () => {
      zeigen(ausAussage('a-1', 'Die Grünen wollen uns das Autofahren verbieten'), { variante: 'kopf' });

      expect(element('.karte').classList).toContain('karte--kopf');
      expect(element('.karte').classList).toContain('typ-statement');
      expect(element('.karte-icon app-typ-icon svg')).not.toBeNull();
      expect(element('.karte-titel').textContent!.trim()).toBe('Die Grünen wollen uns das Autofahren verbieten');
      expect(element('.karte-badges')).toBeNull();
      expect(element('.karte-inhalt')).toBeNull();
      expect(element('app-karten-aktionen')).toBeNull();
      expect(element('.karte').getAttribute('role')).toBeNull();
    });
  });

  describe('Verwerfen', () => {
    function einwurfKarte(felder: Partial<Einwurf> = {}): KartenDaten {
      return ausEinwurf({
        id: 'e-1',
        content: 'Hinweis',
        url: null,
        image_url: null,
        submitted_by: 'bob',
        source_channel: 'web',
        status: 'open',
        created_at: '2026-09-13T12:00:00Z',
        drafts: [],
        links: [],
        ...felder,
      });
    }

    function alsNutzer(nutzer: Partial<UserInfo>): void {
      const auth = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;
      auth.getUserInfo.and.returnValue({ isAuthenticated: true, userId: 'test-user', ...nutzer } as UserInfo);
    }

    it('zeigt die beim Einwerfen gewaehlten Themen als Liste, ohne Themen keine', () => {
      zeigen(
        einwurfKarte({
          themen: [
            { schluessel: 'klima', name: 'Klima', motiv: 'themen/klima.svg' },
            { schluessel: 'verkehr', name: 'Verkehr' },
          ],
        }),
        { variante: 'einwurf' },
      );
      const liste = element('app-fund-karte .koerper .themen');
      // Motiv dekorativ vor dem Namen, feste Groesse; ohne Motiv nur der Name
      const bilder = Array.from(liste.querySelectorAll('img')) as HTMLImageElement[];
      expect(bilder.length).toBe(1);
      expect(bilder[0].getAttribute('src')).toBe('themen/klima.svg');
      expect(bilder[0].getAttribute('alt')).toBe('');
      expect(liste.getAttribute('aria-label')).toBe('Themen');
      expect(Array.from(liste.querySelectorAll('li')).map((li) => (li as HTMLElement).textContent?.trim())).toEqual([
        'Klima',
        'Verkehr',
      ]);

      zeigen(einwurfKarte(), { variante: 'einwurf' });
      expect(element('app-fund-karte .themen')).toBeNull();
    });

    it('erlaubt Admins das Verwerfen fremder und einwerferloser Einwuerfe', () => {
      alsNutzer({ isAdmin: true });

      zeigen(einwurfKarte(), { variante: 'einwurf' });
      expect(component.darfVerwerfen).toBeTrue();

      zeigen(einwurfKarte({ submitted_by: null }), { variante: 'einwurf' });
      expect(component.darfVerwerfen).toBeTrue();
    });

    it('erlaubt Mitwirkenden ohne Adminrechte nur eigene Einwuerfe', () => {
      alsNutzer({ isAdmin: false });

      zeigen(einwurfKarte(), { variante: 'einwurf' });
      expect(component.darfVerwerfen).toBeFalse();

      zeigen(einwurfKarte({ submitted_by: 'test-user', ist_eigener_einwurf: true }), { variante: 'einwurf' });
      expect(component.darfVerwerfen).toBeTrue();
    });

    it('nennt im Band die Stufe des Einwurfs, wie das Glossar sie nennt', () => {
      zeigen(einwurfKarte(), { variante: 'einwurf' });
      expect(component.stufenName).toBe('Offen');
      expect(element('.karte').classList).toContain('stufe-offen');

      zeigen(
        einwurfKarte({ status: 'in_progress', drafts: [{ id: 's-1', sentence: 'Ein Satz' } as any] }),
        { variante: 'einwurf' },
      );
      expect(component.stufenName).toBe('In einem Satz');

      zeigen(einwurfKarte({ status: 'discarded' }), { variante: 'einwurf' });
      expect(component.stufenName).toBe('Verworfen');

      zeigen(
        einwurfKarte({ status: 'processed', links: [{ content_id: 'c-1', content_type: null, draft_id: null } as any] }),
        { variante: 'einwurf' },
      );
      expect(component.stufenName).toBe('Beantwortet');

      zeigen(
        einwurfKarte({ status: 'processed', links: [{ content_id: 'c-1', content_type: 'commentary', draft_id: null } as any] }),
        { variante: 'einwurf' },
      );
      expect(component.stufenName).toBe('Beantwortet');
      expect(element('app-fund-karte .band .einwurf-stufe').textContent!.trim()).toBe('Beantwortet');
    });

    it('sagt „Du“ im Kopf, wo alle Funde die eigenen sind (Deine Funde)', () => {
      zeigen(
        einwurfKarte({
          submitted_by: 'test-user',
          status: 'processed',
          links: [{ content_id: 'c-1', content_type: 'commentary', draft_id: null } as any],
        }),
        { variante: 'einwurf', stufeZeigen: true },
      );

      expect(element('.einwurf-stufe').textContent!.trim()).toBe('Beantwortet');
      expect(element('app-fund-karte .wort').textContent).toBe('Du hast Gold gefunden');
    });

    it('nennt einen verworfenen Einwurf mit stufeZeigen nur einmal verworfen', () => {
      zeigen(einwurfKarte({ status: 'discarded' }), { variante: 'einwurf', stufeZeigen: true });

      expect(element('.einwurf-stufe').textContent!.trim()).toBe('Verworfen');
      expect(element('.einwurf-verworfen')).toBeNull();
    });

    it('nennt ohne stufeZeigen Stufe und Einwerfer im Kopf', () => {
      zeigen(einwurfKarte(), { variante: 'einwurf' });

      expect(element('app-fund-karte .band .wort').textContent).toMatch(/hat Gold gefunden$/);
      expect(element('app-fund-karte .band .einwurf-stufe').textContent!.trim()).toBe('Offen');
    });

    it('erlaubt auch Admins kein Verwerfen von Ausformuliertem', () => {
      alsNutzer({ isAdmin: true });

      zeigen(einwurfKarte({ status: 'processed' }), { variante: 'einwurf' });

      expect(component.darfVerwerfen).toBeFalse();
    });
  });
  describe('Einwurf-Karte: Kopf, Koerper, Fuss', () => {
    function einwurfKarte(url: string | null = 'https://www.instagram.com/reel/ABC/', bild: string | null = null): KartenDaten {
      return ausEinwurf({
        id: 'e-aufbau',
        content: 'Hinweis',
        url,
        image_url: bild,
        submitted_by: 'bob',
        source_channel: 'web',
        status: 'open',
        created_at: '2026-09-13T12:00:00Z',
        drafts: [],
        links: [],
        themen: [{ schluessel: 'klima', name: 'Klima', motiv: 'themen/klima.svg' }],
      });
    }

    it('ordnet im Kopf ein: Art, Stufe und Alter; die Themen stehen unten auf dem Blatt', () => {
      zeigen(einwurfKarte(), { variante: 'einwurf' });

      const kopf = element('app-fund-karte .band');
      expect(kopf.querySelector('.wort')!.textContent).toMatch(/hat Gold gefunden$/);
      expect(kopf.querySelector('.einwurf-stufe')!.textContent!.trim()).toBe('Offen');
      expect(kopf.querySelector('.einwurf-alter')!.textContent!.trim()).toBeTruthy();
      expect(kopf.querySelector('.thema')).toBeNull();
      expect(element('app-fund-karte .koerper .thema').textContent!.trim()).toBe('Klima');
      expect(kopf.querySelector('.einwurf-titel, .einwurf-linkzeile')).toBeNull();
    });

    it('traegt den Inhalt im Koerper: Hinweis und Link-Zeile', () => {
      zeigen(einwurfKarte(), { variante: 'einwurf' });

      const koerper = element('.einwurf-koerper');
      expect(koerper.querySelector('.einwurf-titel')!.textContent!.trim()).toBe('Hinweis');
      expect(koerper.querySelector('.linkzeile-host')!.textContent).toBe('instagram.com');
      expect(koerper.querySelector('.linkzeile-wort')!.textContent).toBe('Original ansehen');
    });

    it('zeigt das Bildsymbol fuer einen Einwurf nur mit Bild', () => {
      zeigen(einwurfKarte(null, 'https://beispiel.de/bild.jpg'), { variante: 'einwurf' });

      expect(element('.linkzeile-symbol').textContent!.trim()).toBe('image');
      expect(element('.linkzeile-wort').textContent).toBe('Bild ansehen');
    });

    it('zeigt in der Liste neben dem Stapel die Form der Stufe und als Umriss die fehlende (Stufen-Bild V3)', () => {
      zeigen(einwurfKarte(), { variante: 'einwurf', stufenBild: true });

      const daten = einwurfKarte();
      daten.einwurfAngaben = { ...daten.einwurfAngaben!, stufe: 'destilliert' };
      zeigen(daten, { variante: 'einwurf', stufenBild: true });

      const bild = element('app-fund-karte .band .einwurf-stufen-bild');
      const formen = Array.from(bild.querySelectorAll('svg'));
      expect(formen.map((f) => f.classList.contains('stufe-satz'))).toEqual([true, false]);
      expect(formen[1].classList).toContain('stufe-antwort');
      expect(formen[1].classList).toContain('offen');
      expect(formen.every((f) => f.getAttribute('aria-hidden') === 'true')).toBeTrue();
      // nie nur Form: das Wort und was fehlt als Text
      expect(element('.einwurf-stufe .visually-hidden').textContent).toBe(', Satz, Antwort fehlt noch');
      // das Band Fund · Satz · Beitrag sagte dasselbe noch einmal
      expect(element('app-ketten-band')).toBeNull();
    });

    it('zeigt auf Stufe Fund den Kopf wie im Stapel: nur „Goldnugget“, wer und wann, rechts das Nugget (A ⭐ Wie im Stapel)', () => {
      zeigen(einwurfKarte(), { variante: 'einwurf', stufenBild: true });

      const kopf = element('app-fund-karte .band');
      expect(kopf.querySelector('.wort')!.textContent).toMatch(/hat Gold gefunden$/);
      expect(kopf.querySelector('.einwurf-alter')!.textContent!.trim()).toBeTruthy();
      expect(kopf.querySelector('app-fund-icon svg')!.getAttribute('aria-hidden')).toBe('true');
      // Mini-Zettel und „Offen“ fallen weg: Die Stufe zeigt die Bildzeile oben
      expect(kopf.querySelector('.einwurf-stufen-bild, app-stufen-form, .einwurf-stufe')).toBeNull();
      // Für Screenreader steht die Stufe weiter da
      expect(kopf.querySelector('.einwurf-fund-zeile .visually-hidden')!.textContent).toBe(', Fund, Satz fehlt noch, ');
    });

    it('sagt bei Mist in der Liste „hat Mist gefunden“', () => {
      const daten = einwurfKarte();
      daten.einwurfAngaben = { ...daten.einwurfAngaben!, art: 'braun' };
      zeigen(daten, { variante: 'einwurf', stufenBild: true });
      const zeile = element('app-fund-karte .wort').textContent!;
      expect(zeile).toMatch(/hat Mist gefunden$/);
    });

    it('zeigt denselben Zettel auf jeder Stufe, in jeder Liste und im Kopf (ein Fund, ein Aussehen)', () => {
      for (const art of ['gold', 'braun'] as const) {
        for (const stufe of ['offen', 'destilliert', 'ausformuliert', 'verworfen'] as const) {
          for (const eingaben of [
            { variante: 'einwurf', stufenBild: true },
            { variante: 'einwurf', stufeZeigen: true },
            { variante: 'kopf' },
          ] as const) {
            const daten = einwurfKarte();
            daten.typ = stufe === 'ausformuliert' ? 'commentary' : null;
            daten.einwurfAngaben = { ...daten.einwurfAngaben!, art, stufe };
            zeigen(daten, eingaben);
            const fall = `${art} ${stufe} ${JSON.stringify(eingaben)}`;
            const blatt = element('app-fund-karte');
            expect(blatt.classList).withContext(fall).toContain(`art-${art}`);
            expect(blatt.querySelector(`.icon-${art}`)).withContext(fall).toBeTruthy();
            // Papier und Schatten kommen allein von der Fund-Karte, auch mit Beitragstyp
            const huelle = getComputedStyle(element('.karte'));
            expect(huelle.boxShadow).withContext(fall).toBe('none');
            expect(huelle.backgroundColor).withContext(fall).toBe('rgba(0, 0, 0, 0)');
          }
        }
      }
    });

    it('ist nur ein Artikel für Screenreader: die Fund-Karte darin ist eingebettet', () => {
      zeigen(einwurfKarte(), { variante: 'einwurf' });
      const innen = element('app-fund-karte article');
      expect(innen.getAttribute('role')).toBe('presentation');
      expect(innen.hasAttribute('aria-label')).toBeFalse();
    });

    it('zeigt Formen der Stufe nur in der Liste neben dem Stapel, nicht bei Verworfenem', () => {
      zeigen(einwurfKarte(), { variante: 'einwurf' });
      expect(element('.einwurf-stufen-bild')).toBeNull();

      const daten = einwurfKarte();
      daten.einwurfAngaben = { ...daten.einwurfAngaben!, stufe: 'verworfen' };
      zeigen(daten, { variante: 'einwurf', stufenBild: true });
      expect(element('.einwurf-stufen-bild')).toBeNull();
      expect(element('.einwurf-stufe').textContent!.trim()).toBe('Verworfen');
      expect(element('app-fund-karte').classList).toContain('fund-karte--blass');
      expect(element('.funke')).toBeNull();
    });

    it('nennt im Kopf ueber dem Formular nur die Stufe, ohne Einwerfer und Alter', () => {
      zeigen(einwurfKarte(), { variante: 'kopf' });

      expect(element('app-fund-karte .band .einwurf-stufe').textContent!.trim()).toBe('Offen');
      expect(element('app-fund-karte .wort').textContent).toBe('Gold gefunden');
      expect(element('.einwurf-alter')).toBeNull();
    });

    it('stellt ⋮ am verworfenen Einwurf ohne Griff rechts in den Fuss, voll deckend', () => {
      const daten = einwurfKarte();
      daten.einwurfAngaben = { ...daten.einwurfAngaben!, stufe: 'verworfen' };
      zeigen(daten, { variante: 'einwurf' });
      fixture.nativeElement.style.display = 'block';
      fixture.nativeElement.style.width = '400px';

      expect(element('.einwurf-primaer')).toBeNull();
      const fuss = element('.einwurf-fuss').getBoundingClientRect();
      const menue = element('.einwurf-menue').getBoundingClientRect();
      expect(fuss.right - menue.right).toBeLessThan(20);
      expect(getComputedStyle(element('.karte')).opacity).toBe('1');
      expect(getComputedStyle(element('app-fund-karte .band')).opacity).toBe('1');
    });

    for (const schema of ['light', 'dark']) {
      it(`verworfen (${schema}): Text leise statt durchscheinend, mindestens 4,5:1; „Zeigen“ in normaler Farbe`, () => {
        const vorher = document.documentElement.getAttribute('data-theme');
        document.documentElement.setAttribute('data-theme', schema);
        try {
          const daten = einwurfKarte();
          daten.einwurfAngaben = { ...daten.einwurfAngaben!, stufe: 'verworfen' };
          zeigen(daten, { variante: 'einwurf' });
          const luminanz = (farbe: string): number => {
            const [r, g, b] = farbe.match(/[\d.]+/g)!.slice(0, 3).map((v) => {
              const s = Number(v) / 255;
              return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
            });
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
          };
          const kontrast = (text: string, grund: string): number => {
            const [a, b] = [luminanz(getComputedStyle(element(text)).color), luminanz(getComputedStyle(element(grund)).backgroundColor)];
            return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          };
          expect(getComputedStyle(element('.einwurf-koerper')).opacity).toBe('1');
          expect(kontrast('.einwurf-titel', '.fund-karte-huelle')).toBeGreaterThanOrEqual(4.5);
          expect(kontrast('.linkzeile-host', '.linkzeile')).toBeGreaterThanOrEqual(4.5);
          expect(kontrast('.linkzeile-wort', '.linkzeile')).toBeGreaterThanOrEqual(4.5);

          const leise = getComputedStyle(element('.einwurf-titel')).color;
          daten.einwurfAngaben = { ...daten.einwurfAngaben!, art: 'braun' };
          zeigen({ ...daten }, { variante: 'einwurf' });
          expect(getComputedStyle(element('.einwurf-zeigen')).color).not.toBe(leise);
        } finally {
          if (vorher === null) document.documentElement.removeAttribute('data-theme');
          else document.documentElement.setAttribute('data-theme', vorher);
        }
      });
    }

    it('nennt das ⋮ einmal: Tooltip gleich dem Namen, kein zweites Vorlesen ueber aria-describedby', () => {
      zeigen(einwurfKarte(), { variante: 'einwurf' });

      const menue = element('.einwurf-menue');
      const tooltip = fixture.debugElement.query(By.css('.einwurf-menue')).injector.get(MatTooltip);
      expect(tooltip.message).toBe(menue.getAttribute('aria-label')!);
      expect(menue.hasAttribute('aria-describedby')).toBeFalse();
    });

    it('bleibt ohne Hinweis und ohne Link sauber: nur die Saetze im Koerper', () => {
      const daten = ausEinwurf({
        id: 'e-saetze', content: null, url: null, image_url: null, submitted_by: 'bob', source_channel: 'web',
        status: 'in_progress', created_at: '2026-09-13T12:00:00Z',
        drafts: [{ id: 's-1', user_id: 'bob', sentence: 'Ein Satz', updated_at: '2026-09-13T12:00:00Z' }], links: [],
      });
      zeigen(daten, { variante: 'einwurf' });

      expect(element('.einwurf-titel')).toBeNull();
      expect(element('.einwurf-linkzeile')).toBeNull();
      expect(element('.einwurf-koerper .satz-text').textContent!.trim()).toBe('Ein Satz');
      expect(element('.einwurf-fuss .einwurf-primaer')).toBeTruthy();
    });

    it('stellt die Aktionen in den Fuss, unter den Koerper', () => {
      zeigen(einwurfKarte(), { variante: 'einwurf' });
      fixture.nativeElement.style.display = 'block';
      fixture.nativeElement.style.width = '400px';

      const koerper = element('.einwurf-koerper').getBoundingClientRect();
      const griff = element('.einwurf-fuss .einwurf-primaer').getBoundingClientRect();
      expect(griff.top).toBeGreaterThanOrEqual(koerper.bottom);
      expect(element('.einwurf-fuss .einwurf-menue')).toBeTruthy();
    });

    it('zeigt mit Stufen-Bild den Knopf ohne Zeichen, über die Breite, ⋮ an der Kante', () => {
      zeigen(einwurfKarte(), { variante: 'einwurf', stufenBild: true });
      fixture.nativeElement.style.display = 'block';
      fixture.nativeElement.style.width = '400px';

      const knopf = element('.einwurf-fuss .einwurf-primaer');
      expect(knopf.querySelector('.knopf-emoji')).toBeNull();
      expect(knopf.textContent!.trim()).toBe('In einem Satz sagen');
      const menue = element('.einwurf-fuss .einwurf-menue').getBoundingClientRect();
      const fuss = element('.einwurf-fuss').getBoundingClientRect();
      expect(Math.round(fuss.right - menue.right)).toBe(0);
      expect(menue.width).toBeGreaterThanOrEqual(44);
    });
  });
});
