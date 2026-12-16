import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';

import { AuthService } from '../auth/auth.service';
import { cacheInterceptor } from '../auth/cache.interceptor';
import { MERKER_GILT_MS } from '../start-raster/raster-merker';
import { StartMerker } from './start-merker';

describe('StartMerker', () => {
  let merker: StartMerker;
  let kennung: string | null;

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date('2026-12-16T12:00:00Z'));
    kennung = 'kim';
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([cacheInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { getCurrentUserId: () => kennung } },
      ],
    });
    merker = TestBed.inject(StartMerker);
    expect(laden(of('alt'))).toEqual(['alt']);
  });

  afterEach(() => jasmine.clock().uninstall());

  function laden(quelle: Parameters<StartMerker['mitStand']>[1]): unknown[] {
    const werte: unknown[] = [];
    merker.mitStand('x', quelle).subscribe((w) => werte.push(w));
    return werte;
  }

  function aendern(pfad: string): void {
    TestBed.inject(HttpClient).post(pfad, {}).subscribe();
    TestBed.inject(HttpTestingController).expectOne(pfad).flush({});
  }

  it('zeigt bei der Rückkehr sofort den letzten Stand; die neue Antwort zählt beim nächsten Mal', () => {
    const neu = new Subject<string>();
    const werte = laden(neu);
    neu.next('neu');
    expect(werte).toEqual(['alt']);
    expect(laden(new Subject())).toEqual(['neu']);
  });

  it('scheitert das Auffrischen, bleibt der letzte Stand', () => {
    expect(laden(throwError(() => new Error('502')))).toEqual(['alt']);
  });

  it('gilt nicht für ein anderes Konto', () => {
    kennung = 'robin';
    expect(laden(new Subject())).toEqual([]);
  });

  it('gilt nur kurze Zeit', () => {
    jasmine.clock().tick(MERKER_GILT_MS + 1);
    expect(laden(new Subject())).toEqual([]);
  });

  it('gilt nicht mehr, sobald die Person etwas geändert hat; Zählen und Suchen ändern nichts', () => {
    aendern('/api/v1/usage/track');
    aendern('/api/v1/search/searchByText');
    expect(laden(new Subject())).toEqual(['alt']);
    aendern('/api/v1/rawinput/addRawInput');
    expect(laden(new Subject())).toEqual([]);
  });
});
