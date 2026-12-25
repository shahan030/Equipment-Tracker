import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, map, tap } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { CLIENT_ID } from '../../../core/client-id';
import { ApiSuccess, getErrorMessage } from '../../../core/models/api-response.model';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { SocketService } from '../../../core/services/socket.service';
import { SOCKET_EVENTS } from '../../../core/socket-events';
import {
  ChangeMeta,
  Equipment,
  EquipmentChangedEvent,
  EquipmentDeletedEvent,
  EquipmentDto,
  EquipmentInput,
  EquipmentStatus,
  toEquipment,
} from '../models/equipment.model';

// Shared equipment store. Updated by this tab's HTTP responses and by socket events
// from other users/tabs, so every page stays in sync.
@Injectable({ providedIn: 'root' })
export class EquipmentService {
  private readonly http = inject(HttpClient);
  private readonly socket = inject(SocketService);
  private readonly auth = inject(AuthService);
  private readonly notify = inject(NotificationService);
  private readonly url = `${environment.apiUrl}/equipment`;

  private readonly _items = signal<Equipment[]>([]);
  private readonly _loading = signal(false);
  private readonly _loaded = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly items = this._items.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly loaded = this._loaded.asReadonly();
  readonly error = this._error.asReadonly();

  readonly counts = computed(() => {
    const count = (status: EquipmentStatus) => this._items().filter((e) => e.status === status).length;
    return {
      total: this._items().length,
      Available: count('Available'),
      'In Use': count('In Use'),
      Maintenance: count('Maintenance'),
    };
  });

  readonly types = computed(() =>
    [...new Set(this._items().map((e) => e.type))].sort((a, b) => a.localeCompare(b)),
  );

  constructor() {
    this.listen<EquipmentChangedEvent>(SOCKET_EVENTS.equipmentCreated, (event) => {
      this.upsert(toEquipment(event.record));
      this.announce(event, `added "${event.record.name}"`);
    });

    this.listen<EquipmentChangedEvent>(SOCKET_EVENTS.equipmentUpdated, (event) => {
      const before = this._items().find((e) => e._id === event.record._id);
      this.upsert(toEquipment(event.record));
      const { name, status } = event.record;
      const statusChanged = before && before.status !== status;
      this.announce(event, statusChanged ? `set "${name}" to ${status}` : `updated "${name}"`);
    });

    this.listen<EquipmentDeletedEvent>(SOCKET_EVENTS.equipmentDeleted, (event) => {
      this.removeLocal(event.id);
      this.announce(event, `deleted "${event.name}"`);
    });

    // Events sent while we were disconnected are lost, so reload after every reconnect.
    this.socket.connected$.pipe(takeUntilDestroyed()).subscribe(() => {
      if (this._loaded()) this.load();
    });

    // Clear the previous user's data when the session changes.
    let previousToken = this.auth.token();
    effect(() => {
      const token = this.auth.token();
      if (token === previousToken) return;
      previousToken = token;
      this._items.set([]);
      this._loaded.set(false);
      this._error.set(null);
    });
  }

  load(): void {
    if (this._loading()) return;
    this._loading.set(true);
    this._error.set(null);

    this.http.get<ApiSuccess<EquipmentDto[]>>(this.url).subscribe({
      next: (res) => {
        this._items.set(res.data.map(toEquipment));
        this._loaded.set(true);
        this._loading.set(false);
      },
      error: (err: unknown) => {
        this._error.set(getErrorMessage(err, 'Failed to load equipment'));
        this._loading.set(false);
      },
    });
  }

  ensureLoaded(): void {
    if (!this._loaded()) this.load();
  }

  create(input: EquipmentInput): Observable<Equipment> {
    return this.saved(this.http.post<ApiSuccess<EquipmentDto>>(this.url, input));
  }

  update(id: string, input: EquipmentInput): Observable<Equipment> {
    return this.saved(this.http.put<ApiSuccess<EquipmentDto>>(`${this.url}/${id}`, input));
  }

  updateStatus(id: string, status: EquipmentStatus): Observable<Equipment> {
    return this.saved(this.http.patch<ApiSuccess<EquipmentDto>>(`${this.url}/${id}/status`, { status }));
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}`).pipe(tap(() => this.removeLocal(id)));
  }

  private saved(request: Observable<ApiSuccess<EquipmentDto>>): Observable<Equipment> {
    return request.pipe(
      map((res) => toEquipment(res.data)),
      tap((item) => this.upsert(item)),
    );
  }

  // Insert or replace by _id, ignoring data older than what we already have.
  private upsert(item: Equipment): void {
    this._items.update((list) => {
      const current = list.find((e) => e._id === item._id);
      if (!current) return [item, ...list];
      if (current.updatedAt > item.updatedAt) return list;
      return list.map((e) => (e._id === item._id ? item : e));
    });
  }

  private removeLocal(id: string): void {
    this._items.update((list) => list.filter((e) => e._id !== id));
  }

  // Before the first load, events are skipped: the load will include those changes.
  private listen<T>(event: string, handler: (payload: T) => void): void {
    this.socket
      .on<T>(event)
      .pipe(takeUntilDestroyed())
      .subscribe((payload) => {
        if (this._loaded()) handler(payload);
      });
  }

  // Toast for changes made somewhere else (not in this tab).
  private announce(event: ChangeMeta, action: string): void {
    if (event.clientId === CLIENT_ID) return;
    const who = !event.by
      ? 'Someone'
      : event.by.id === this.auth.user()?._id
        ? 'You (another tab)'
        : event.by.name;
    this.notify.info(`${who} ${action}`);
  }
}
