import { Injectable, inject } from '@angular/core';
import { CanActivate, CanActivateFn } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { AuthService } from './auth.service';
import { sitzungPruefen, sitzungsstand } from './sitzung';

@Injectable({
  providedIn: 'root',
})
export class PublicGuard implements CanActivate {
  constructor(
    private http: HttpClient,
    private authService: AuthService
  ) {}

  canActivate(): Observable<boolean> {
    // Ob angemeldet, steht im Feld der Antwort (sitzung.ts); durch geht es in jedem Fall.
    return sitzungPruefen(this.http).pipe(
      map((angemeldet) => {
        this.uebernehmen(angemeldet);
        return true;
      })
    );
  }

  /**
   * Dieselbe Prüfung, während die Seite schon steht. Bleibt sie ohne Antwort (Netz, 5xx beim
   * Deploy), behält eine angemeldete Person ihren Stand, statt beim Lesen zum Besucher zu werden.
   */
  nebenherPruefen(): void {
    sitzungsstand(this.http).subscribe((stand) => {
      if (stand !== 'unbekannt' || !this.authService.getUserInfo()?.isAuthenticated) {
        this.uebernehmen(stand === 'angemeldet');
      }
    });
  }

  private uebernehmen(angemeldet: boolean): void {
    if (angemeldet) {
      this.authService.fetchUserInfo().subscribe();
    } else {
      this.authService.setUserInfo({
        isAuthenticated: false,
        userId: null,
        userName: null,
        claims: null
      });
    }
  }
}

/**
 * Wie PublicGuard, aber die Seite wartet nicht auf die Antwort: Die Prüfung läuft nebenher, der
 * Anmeldestand kommt über userInfo$ nach. Für /result, sonst stand der Start nach „Antwort
 * finden“ bei langsamem Netz still. Schützt nichts, das tut auch PublicGuard nicht; Seiten, die
 * ein Konto brauchen, nehmen AuthGuard.
 */
export const sitzungNebenher: CanActivateFn = () => {
  inject(PublicGuard).nebenherPruefen();
  return true;
};
