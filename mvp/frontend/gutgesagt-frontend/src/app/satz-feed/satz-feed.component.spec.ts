import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of } from 'rxjs';

import { SatzFeedComponent } from './satz-feed.component';
import { ContentService, SatzFeed } from '../services/content.service';
import { FunktionenService } from '../services/funktionen.service';
import { alterText } from '../shared/satz-feed-texte';

const FEED: SatzFeed = {
  aktiv: true,
  saetze: [
    {
      id: 's-1',
      satz: 'Windkraft schafft Jobs vor Ort',
      themen: [{ schluessel: 'klima', name: 'Klima', motiv: 'themen/klima.svg' }],
      netzwerk: 'Instagram',
      alter_tage: 2,
    },
  ],
};

describe('SatzFeedComponent', () => {
  let fixture: ComponentFixture<SatzFeedComponent>;
  let content: jasmine.SpyObj<ContentService>;

  function erstellen(an: boolean | null, feed: SatzFeed = FEED) {
    content = jasmine.createSpyObj('ContentService', ['getSatzFeed']);
    content.getSatzFeed.and.returnValue(of(feed));
    TestBed.configureTestingModule({
      imports: [SatzFeedComponent, NoopAnimationsModule],
      providers: [
        { provide: ContentService, useValue: content },
        { provide: FunktionenService, useValue: { stand$: () => of(an), an: () => () => an === true } },
      ],
    });
    fixture = TestBed.createComponent(SatzFeedComponent);
    fixture.detectChanges();
  }

  function text(): string {
    return fixture.nativeElement.textContent;
  }

  it('Schalter aus: fragt den Endpunkt nicht und zeigt nichts (Kasten bleibt bei den Zahlen)', fakeAsync(() => {
    erstellen(false);
    tick();
    fixture.detectChanges();

    expect(content.getSatzFeed).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[data-testid="satz-feed"]')).toBeNull();
    fixture.destroy();
  }));

  it('zeigt Satz, Thema, Netzwerk als Wort und Alter, mit Melden', fakeAsync(() => {
    erstellen(true);
    tick();
    fixture.detectChanges();

    expect(text()).toContain('Windkraft schafft Jobs vor Ort');
    expect(text()).toContain('Klima');
    expect(text()).toContain('Instagram');
    expect(text()).toContain('vor 2 Tagen');
    expect(fixture.nativeElement.querySelector('app-report-button')).not.toBeNull();
    fixture.destroy();
  }));

  it('zeigt keine Namen, Links oder Bilder außer dem Themen-Motiv', fakeAsync(() => {
    erstellen(true);
    tick();
    fixture.detectChanges();

    const feed: HTMLElement = fixture.nativeElement.querySelector('[data-testid="satz-feed"]');
    expect(feed.querySelectorAll('a').length).toBe(0);
    const bilder = Array.from(feed.querySelectorAll('img')).map((img) => img.getAttribute('src'));
    expect(bilder).toEqual(['themen/klima.svg']);
    expect(feed.innerHTML).not.toContain('http');
    fixture.destroy();
  }));

  it('aktiv false oder leer: nichts', fakeAsync(() => {
    erstellen(null, { aktiv: false, saetze: [] });
    tick();
    fixture.detectChanges();

    expect(content.getSatzFeed).toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[data-testid="satz-feed"]')).toBeNull();
    fixture.destroy();
  }));

  it('grobes Alter', () => {
    expect(alterText(0)).toBe('heute');
    expect(alterText(1)).toBe('gestern');
    expect(alterText(5)).toBe('vor 5 Tagen');
  });
});
