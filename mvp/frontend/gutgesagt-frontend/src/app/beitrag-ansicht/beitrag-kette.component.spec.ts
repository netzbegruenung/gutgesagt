import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BehaviorSubject, of, throwError } from 'rxjs';

import { AuthService } from '../auth/auth.service';
import { Einwurf, EinwurfService } from '../services/einwurf.service';
import { BeitragKetteComponent, DAZU_PASST_EIN_FUNDSTUECK, beitragsKette, fundZumBeitrag, passendeFunde } from './beitrag-kette.component';

/** A wirft ein, Y bringt es auf den Punkt, B formuliert mit Y's Satz aus. */
function einwurf(felder: Partial<Einwurf> = {}): Einwurf {
  return {
    id: 'e-1',
    content: 'Lastenrad-Studie',
    url: null,
    image_url: null,
    submitted_by: null,
    submitted_by_name: 'Anna A.',
    ist_eigener_einwurf: false,
    source_channel: 'web',
    status: 'processed',
    created_at: '2026-11-28T10:00:00Z',
    drafts: [
      { id: 's-a', user_id: null, user_name: 'Anna A.', ist_eigener_satz: false, sentence: 'Satz von A', updated_at: '2026-11-28T10:01:00Z' },
      { id: 's-y', user_id: null, user_name: 'Yara Y.', ist_eigener_satz: false, sentence: 'Satz von Y', updated_at: '2026-11-28T10:02:00Z' },
    ],
    links: [{ content_id: 'b-1', content_type: 'commentary', draft_id: 's-y', processed_by: null, processed_at: '2026-11-28T10:05:00Z' }],
    ...felder,
  };
}

describe('beitragsKette', () => {
  it('ordnet jede Person ihrem Schritt zu: Finderin, Satz-Autorin, Autor des Beitrags', () => {
    const zeilen = beitragsKette([einwurf()], 'b-1', false, 'Bert B.');

    expect(zeilen?.map((z) => `${z.icon} ${z.wer} ${z.name}`)).toEqual([
      'fund gefunden von Anna A.',
      'satz auf den Punkt gebracht von Yara Y.',
      'antwort Antwort von Bert B.',
    ]);
  });

  it('nennt die ansehende Person „dir“, wo sie selbst beteiligt war', () => {
    const eigen = einwurf({ ist_eigener_einwurf: true });
    eigen.drafts![1].ist_eigener_satz = true;

    const zeilen = beitragsKette([eigen], 'b-1', false, 'Bert B.');

    expect(zeilen?.map((z) => z.name)).toEqual(['dir', 'dir', 'Bert B.']);
    expect(beitragsKette([einwurf()], 'b-1', true, 'Bert B.')?.[2].name).toBe('dir');
  });

  it('ohne Anzeigenamen des Autors „jemandem“', () => {
    expect(beitragsKette([einwurf()], 'b-1', false, null)?.[2].name).toBe('jemandem');
  });

  it('keine Kette ohne Verknuepfung mit Satz zu diesem Beitrag', () => {
    expect(beitragsKette([], 'b-1', false, 'Bert B.')).toBeNull();
    expect(beitragsKette([einwurf()], 'anderer', false, 'Bert B.')).toBeNull();
    const ohneSatz = einwurf({ links: [{ content_id: 'b-1', content_type: 'commentary', draft_id: null, processed_by: null, processed_at: '' }] });
    expect(beitragsKette([ohneSatz], 'b-1', false, 'Bert B.')).toBeNull();
  });

  it('nimmt den ersten Einwurf, der eine Kette ergibt', () => {
    const ohneSatz = einwurf({ id: 'e-0', links: [{ content_id: 'b-1', content_type: null, draft_id: null, processed_by: null, processed_at: '' }] });

    expect(beitragsKette([ohneSatz, einwurf()], 'b-1', false, 'Bert B.')?.[1].name).toBe('Yara Y.');
  });
});

describe('fundZumBeitrag', () => {
  it('nennt den Einwurf der Kette, solange es ihn gibt', () => {
    const ohneSatz = einwurf({ id: 'e-0', links: [{ content_id: 'b-1', content_type: null, draft_id: null, processed_by: null, processed_at: '' }] });

    expect(fundZumBeitrag([ohneSatz, einwurf()], 'b-1')).toBe('e-1');
    expect(fundZumBeitrag([einwurf({ status: 'discarded' })], 'b-1')).toBeNull();
    expect(fundZumBeitrag([einwurf()], 'anderer')).toBeNull();
  });

  it('ein nachträglich angehängter Goldnugget ist nie „Entstanden aus“, sondern „Dazu passt ein Fundstück“', () => {
    const angehaengt = einwurf({ id: 'e-9', status: 'open', drafts: [], links: [], herkunft_ids: ['b-1'] });

    expect(fundZumBeitrag([angehaengt], 'b-1')).toBeNull();
    expect(beitragsKette([angehaengt], 'b-1', false, 'Bert B.')).toBeNull();
    expect(passendeFunde([einwurf(), angehaengt], 'b-1')).toEqual(['e-9']);
    expect(DAZU_PASST_EIN_FUNDSTUECK).toBe('Dazu passt ein Fundstück');
    expect(DAZU_PASST_EIN_FUNDSTUECK).not.toContain('Entstanden');
  });
});

describe('BeitragKetteComponent', () => {
  let fixture: ComponentFixture<BeitragKetteComponent>;
  let einwurfService: jasmine.SpyObj<EinwurfService>;

  let userInfo: BehaviorSubject<{ isAuthenticated: boolean } | null>;

  async function zeigen(angemeldet: boolean | null, antwort = of([einwurf()])): Promise<HTMLElement> {
    einwurfService = jasmine.createSpyObj('EinwurfService', ['zuBeitrag']);
    einwurfService.zuBeitrag.and.returnValue(antwort);
    userInfo = new BehaviorSubject(angemeldet === null ? null : { isAuthenticated: angemeldet });
    await TestBed.configureTestingModule({
      imports: [BeitragKetteComponent],
      providers: [
        { provide: EinwurfService, useValue: einwurfService },
        { provide: AuthService, useValue: { userInfo$: userInfo.asObservable() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(BeitragKetteComponent);
    fixture.componentRef.setInput('beitragId', 'b-1');
    fixture.componentRef.setInput('autorEigen', false);
    fixture.componentRef.setInput('autorName', 'Bert B.');
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('zeigt Angemeldeten die Kette klein in einer Zeile, mit einem Satz fuer Screenreader', async () => {
    const element = await zeigen(true);

    const kette = element.querySelector('[data-testid="beitrag-kette"]')!;
    const sichtbar = Array.from(kette.querySelectorAll('[aria-hidden="true"]'))
      .map((e) => e.textContent)
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
    expect(sichtbar).toBe('gefunden von Anna A. · auf den Punkt gebracht von Yara Y. · Antwort von Bert B.');
    // Vorgelesen wird ein Satz in einem versteckten Text, kein aria-label am Absatz
    expect(kette.querySelector('.cdk-visually-hidden')!.textContent).toBe(
      'Gefunden von Anna A., auf den Punkt gebracht von Yara Y., Antwort von Bert B.',
    );
    expect(kette.hasAttribute('aria-label')).toBeFalse();
    expect(einwurfService.zuBeitrag).toHaveBeenCalledOnceWith('b-1');
  });

  it('meldet den Fund für den Link in der Auswertung, beim Abmelden wieder null', async () => {
    const gemeldet: (string | null)[] = [];
    await zeigen(null);
    fixture.componentInstance.fund.subscribe((id) => gemeldet.push(id));

    userInfo.next({ isAuthenticated: true });
    userInfo.next({ isAuthenticated: false });

    expect(gemeldet).toEqual(['e-1', null]);
  });

  it('fragt ohne Anmeldung nicht und zeigt keine Kette', async () => {
    const element = await zeigen(false);

    expect(einwurfService.zuBeitrag).not.toHaveBeenCalled();
    expect(element.querySelector('[data-testid="beitrag-kette"]')).toBeNull();
  });

  it('fragt, sobald die Anmeldung nach dem Beitrag feststeht, und raeumt beim Abmelden ab', async () => {
    const element = await zeigen(null);
    expect(einwurfService.zuBeitrag).not.toHaveBeenCalled();

    userInfo.next({ isAuthenticated: true });
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="beitrag-kette"]')).not.toBeNull();

    userInfo.next({ isAuthenticated: false });
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="beitrag-kette"]')).toBeNull();
  });

  it('bleibt bei einem Fehler still', async () => {
    const element = await zeigen(true, throwError(() => new Error('weg')));

    expect(element.querySelector('[data-testid="beitrag-kette"]')).toBeNull();
  });
});
