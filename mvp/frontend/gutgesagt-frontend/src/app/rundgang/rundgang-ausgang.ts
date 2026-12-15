import { ComponentRef, Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, BaseRouteReuseStrategy, DetachedRouteHandle, Route } from '@angular/router';

/**
 * Die Seite, von der aus „Im Rundgang zeigen“ startete (Sebastian 15.12.2026): Solange der
 * Rundgang auf anderen Seiten spielt, wird sie abgestellt statt zerstört. Danach steht sie wieder
 * da, wie sie war, auch mit einem angefangenen Text, den das Formular nicht selbst sichert.
 *
 * Nur im Arbeitsspeicher und nur diese eine Seite. Jeder andere Seitenwechsel läuft wie sonst.
 * Sie ist dafür die Wiederverwendungs-Regel des Routers (app.config.ts).
 */
@Injectable({ providedIn: 'root' })
export class RundgangAusgang extends BaseRouteReuseStrategy {
  private route: Route | null = null;
  private adresse = '';
  private seite: DetachedRouteHandle | null = null;

  /** Beim nächsten Verlassen diese Seite abstellen. */
  merken(wurzel: ActivatedRouteSnapshot): void {
    this.loslassen();
    let blatt = wurzel;
    while (blatt.firstChild) blatt = blatt.firstChild;
    this.route = blatt.routeConfig;
    this.adresse = adresseVon(blatt);
  }

  /** Die abgestellte Seite wird nicht mehr gebraucht. */
  loslassen(): void {
    // Angular 20 hat keine öffentliche Methode zum Wegwerfen; beim Update prüfen
    const seite = this.seite as { componentRef?: ComponentRef<unknown> } | null;
    this.vergessen();
    seite?.componentRef?.destroy();
  }

  /** Zurück im Browser: eine abgestellte Seite bleibt erreichbar, abgestellt wird nichts mehr. */
  nichtsMehrAbstellen(): void {
    if (!this.seite) this.vergessen();
  }

  override shouldDetach(route: ActivatedRouteSnapshot): boolean {
    return !this.seite && this.istAusgang(route);
  }

  /** Der Router ruft das mit `null` auf, sobald er die Seite wieder eingesetzt hat. */
  override store(_route: ActivatedRouteSnapshot, seite: DetachedRouteHandle | null): void {
    if (seite) this.seite = seite;
    else this.vergessen();
  }

  override shouldAttach(route: ActivatedRouteSnapshot): boolean {
    return !!this.seite && this.istAusgang(route);
  }

  override retrieve(route: ActivatedRouteSnapshot): DetachedRouteHandle | null {
    return this.shouldAttach(route) ? this.seite : null;
  }

  private istAusgang(route: ActivatedRouteSnapshot): boolean {
    return !!this.route && route.routeConfig === this.route && adresseVon(route) === this.adresse;
  }

  private vergessen(): void {
    this.route = null;
    this.adresse = '';
    this.seite = null;
  }
}

function adresseVon(route: ActivatedRouteSnapshot): string {
  return JSON.stringify([route.params, route.queryParams]);
}
