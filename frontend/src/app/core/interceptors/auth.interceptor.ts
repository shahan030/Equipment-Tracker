import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { CLIENT_ID } from '../client-id';
import { AuthService } from '../services/auth.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(environment.apiUrl)) return next(req);

  const auth = inject(AuthService);
  const router = inject(Router);
  const token = auth.token();

  const setHeaders: Record<string, string> = { 'X-Client-Id': CLIENT_ID };
  if (token) setHeaders['Authorization'] = `Bearer ${token}`;

  return next(req.clone({ setHeaders })).pipe(
    catchError((error: unknown) => {
      const isAuthEndpoint = /\/auth\/(login|register|logout)$/.test(req.url);
      if (error instanceof HttpErrorResponse && error.status === 401 && token && !isAuthEndpoint) {
        auth.logout({ revoke: false }); // the server already rejects this token
        router.navigate(['/auth/login'], { queryParams: { expired: 1 } });
      }
      return throwError(() => error);
    }),
  );
};
