import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, map, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiSuccess } from '../models/api-response.model';
import { AuthSession, LoginInput, RegisterInput, User } from '../models/user.model';

const SESSION_KEY = 'et_session';
const MAX_TIMEOUT = 2_147_483_647; // setTimeout limit (~24.8 days)

// Expiry time (ms) from the JWT payload. Only the server verifies the token.
function tokenExpiry(token: string): number | null {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

function readSession(): AuthSession | null {
  try {
    const session = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as AuthSession | null;
    if (!session?.token || !session.user) return null;
    const exp = tokenExpiry(session.token);
    return exp === null || exp > Date.now() ? session : null;
  } catch {
    return null;
  }
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly url = `${environment.apiUrl}/auth`;

  private readonly session = signal<AuthSession | null>(readSession());
  private expiryTimer?: ReturnType<typeof setTimeout>;

  readonly token = computed(() => this.session()?.token ?? null);
  readonly user = computed(() => this.session()?.user ?? null);
  readonly isAuthenticated = computed(() => !!this.session());

  constructor() {
    this.scheduleExpiry();

    // Sign-in / sign-out in another tab applies here too.
    const onStorage = (event: StorageEvent) => {
      if (event.key !== SESSION_KEY) return;
      const wasSignedIn = this.isAuthenticated();
      this.session.set(readSession());
      this.scheduleExpiry();
      if (wasSignedIn !== this.isAuthenticated()) {
        this.router.navigate([this.isAuthenticated() ? '/equipment' : '/auth/login']);
      }
    };
    window.addEventListener('storage', onStorage);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('storage', onStorage));
  }

  login(input: LoginInput): Observable<User> {
    return this.http
      .post<ApiSuccess<AuthSession>>(`${this.url}/login`, input)
      .pipe(map((res) => this.signIn(res.data)));
  }

  register(input: RegisterInput): Observable<User> {
    return this.http
      .post<ApiSuccess<AuthSession>>(`${this.url}/register`, input)
      .pipe(map((res) => this.signIn(res.data)));
  }

  refreshUser(): Observable<User> {
    return this.http.get<ApiSuccess<User>>(`${this.url}/me`).pipe(
      map((res) => res.data),
      tap((user) => {
        const session = this.session();
        if (session) this.save({ ...session, user });
      }),
    );
  }

  // revoke: also invalidate the token on the server. Skip it when the token is already invalid.
  logout({ revoke = true } = {}): void {
    const token = this.token();
    if (revoke && token) {
      this.http
        .post(`${this.url}/logout`, null, { headers: { Authorization: `Bearer ${token}` } })
        .subscribe({ error: () => undefined });
    }
    this.save(null);
  }

  private signIn(session: AuthSession): User {
    this.save(session);
    return session.user;
  }

  private save(session: AuthSession | null): void {
    try {
      if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      else localStorage.removeItem(SESSION_KEY);
    } catch {
      // Storage unavailable (private mode): keep the session in memory only.
    }
    this.session.set(session);
    this.scheduleExpiry();
  }

  private scheduleExpiry(): void {
    clearTimeout(this.expiryTimer);
    const token = this.token();
    const exp = token ? tokenExpiry(token) : null;
    if (exp === null) return;

    this.expiryTimer = setTimeout(
      () => {
        this.logout({ revoke: false });
        this.router.navigate(['/auth/login'], { queryParams: { expired: 1 } });
      },
      Math.min(Math.max(exp - Date.now(), 0), MAX_TIMEOUT),
    );
  }
}
