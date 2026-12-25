import { Injectable, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, Subject } from 'rxjs';
import { Socket, io } from 'socket.io-client';
import { environment } from '../../../environments/environment';
import { SOCKET_EVENTS } from '../socket-events';
import { AuthService } from './auth.service';

export type ConnectionState = 'offline' | 'connecting' | 'connected' | 'reconnecting';

@Injectable({ providedIn: 'root' })
export class SocketService {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly _state = signal<ConnectionState>('offline');
  private readonly _connected = new Subject<void>();
  private retryTimer?: ReturnType<typeof setTimeout>;

  readonly state = this._state.asReadonly();
  readonly connected$ = this._connected.asObservable();

  private readonly socket: Socket = io(environment.socketUrl || undefined, {
    autoConnect: false,
    transports: ['websocket', 'polling'],
    auth: (cb) => cb({ token: this.auth.token() }),
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10_000,
    timeout: 5000, // give up on a stalled attempt quickly (default is 20s)
  });

  constructor() {
    const s = this.socket;

    s.on('connect', () => {
      this._state.set('connected');
      this._connected.next();
    });

    s.on('disconnect', (reason) => {
      if (reason === 'io client disconnect') this._state.set('offline');
      // Socket.IO doesn't retry when the server closed the connection, so we do.
      else if (reason === 'io server disconnect') this.retryLater();
      else this._state.set('reconnecting');
    });

    // s.active is false when the server rejected the token; Socket.IO won't retry then.
    s.on('connect_error', () => this._state.set(s.active ? 'reconnecting' : 'offline'));
    s.io.on('reconnect_attempt', () => this._state.set('reconnecting'));

    s.on(SOCKET_EVENTS.sessionExpired, () => {
      this.auth.logout({ revoke: false });
      this.router.navigate(['/auth/login'], { queryParams: { expired: 1 } });
    });

    // Connected while signed in; reconnect with the new token when it changes.
    effect(() => {
      const token = this.auth.token();
      clearTimeout(this.retryTimer);
      s.disconnect();
      if (token) {
        this._state.set('connecting');
        s.connect();
      } else {
        this._state.set('offline');
      }
    });
  }

  on<T>(event: string): Observable<T> {
    return new Observable<T>((subscriber) => {
      const handler = (payload: T) => subscriber.next(payload);
      this.socket.on(event, handler);
      return () => this.socket.off(event, handler);
    });
  }

  private retryLater(): void {
    if (!this.auth.isAuthenticated()) {
      this._state.set('offline');
      return;
    }
    this._state.set('reconnecting');
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => {
      if (this.auth.isAuthenticated() && !this.socket.connected) this.socket.connect();
    }, 2000);
  }
}
