import { Injectable } from '@angular/core';
import { CanActivate, Router, RouterStateSnapshot, ActivatedRouteSnapshot } from '@angular/router';
import { Observable } from 'rxjs';
import { filter, map, take } from 'rxjs/operators';
import { AuthService, UserInfo } from './auth.service';

/** Rolle „Redaktion“ (GLOSSARY) oder Admin; der Suchdienst prüft jede Anfrage selbst. */
export function istRedaktion(userInfo: UserInfo | null | undefined): boolean {
  return !!userInfo?.isAuthenticated && (!!userInfo.isRedaktion || !!userInfo.isAdmin);
}

@Injectable({ providedIn: 'root' })
export class RedaktionGuard implements CanActivate {
  constructor(
    private authService: AuthService,
    private router: Router,
  ) {}

  canActivate(_route: ActivatedRouteSnapshot, state: RouterStateSnapshot): Observable<boolean> {
    return this.authService.userInfo$.pipe(
      filter((userInfo): userInfo is UserInfo => userInfo !== null),
      take(1),
      map((userInfo) => {
        if (istRedaktion(userInfo)) {
          return true;
        }
        if (!userInfo.isAuthenticated) {
          void this.router.navigate(['/login'], { queryParams: { returnUrl: state.url } });
        } else {
          void this.router.navigate(['/search']);
        }
        return false;
      }),
    );
  }
}
