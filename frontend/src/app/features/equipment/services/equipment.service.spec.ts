import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, Subject, filter, map } from 'rxjs';
import { CLIENT_ID } from '../../../core/client-id';
import { NotificationService } from '../../../core/services/notification.service';
import { SocketService } from '../../../core/services/socket.service';
import { EquipmentDto } from '../models/equipment.model';
import { EquipmentService } from './equipment.service';

/** Stand-in for SocketService: tests push server events by hand. */
class FakeSocket {
  readonly events = new Subject<{ event: string; payload: unknown }>();
  readonly connected$ = new Subject<void>();
  on<T>(event: string): Observable<T> {
    return this.events.pipe(
      filter((e) => e.event === event),
      map((e) => e.payload as T),
    );
  }
  emit(event: string, payload: unknown): void {
    this.events.next({ event, payload });
  }
}

const item = (id: string, overrides: Partial<EquipmentDto> = {}): EquipmentDto => ({
  _id: id,
  name: `Item ${id}`,
  type: 'Laptop',
  status: 'Available',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

const bob = { by: { id: 'u-bob', name: 'Bob' }, clientId: 'other-tab' };

describe('EquipmentService real-time sync', () => {
  let service: EquipmentService;
  let http: HttpTestingController;
  let socket: FakeSocket;
  let toasts: string[];

  beforeEach(() => {
    socket = new FakeSocket();
    toasts = [];
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: SocketService, useValue: socket },
        { provide: NotificationService, useValue: { info: (m: string) => toasts.push(m) } },
      ],
    });
    service = TestBed.inject(EquipmentService);
    http = TestBed.inject(HttpTestingController);

    service.load();
    http.expectOne('/api/equipment').flush({ success: true, data: [item('a'), item('b')] });
  });

  afterEach(() => http.verify());

  it('applies a status change made elsewhere and announces who made it', () => {
    socket.emit('equipmentUpdated', {
      record: item('a', { status: 'Maintenance', updatedAt: '2026-01-02T00:00:00.000Z' }),
      ...bob,
    });
    expect(service.items().find((e) => e._id === 'a')?.status).toBe('Maintenance');
    expect(service.counts().Maintenance).toBe(1);
    expect(toasts).toEqual(['Bob set "Item a" to Maintenance']);
  });

  it('ignores events older than the data it already has', () => {
    socket.emit('equipmentUpdated', {
      record: item('a', { status: 'In Use', updatedAt: '2026-01-03T00:00:00.000Z' }),
      ...bob,
    });
    socket.emit('equipmentUpdated', {
      record: item('a', { status: 'Maintenance', updatedAt: '2026-01-02T00:00:00.000Z' }),
      ...bob,
    });
    expect(service.items().find((e) => e._id === 'a')?.status).toBe('In Use');
  });

  it('adds created items and removes deleted ones', () => {
    socket.emit('equipmentCreated', { record: item('c'), ...bob });
    socket.emit('equipmentDeleted', { id: 'b', name: 'Item b', ...bob });
    expect(service.items().map((e) => e._id)).toEqual(['c', 'a']);
  });

  it("doesn't toast this tab's own changes (already applied from the HTTP response)", () => {
    socket.emit('equipmentCreated', { record: item('c'), by: bob.by, clientId: CLIENT_ID });
    expect(service.items().length).toBe(3);
    expect(toasts).toEqual([]);
  });

  it('re-syncs the whole list after reconnecting', () => {
    socket.connected$.next();
    http.expectOne('/api/equipment').flush({ success: true, data: [item('z')] });
    expect(service.items().map((e) => e._id)).toEqual(['z']);
  });
});

describe('EquipmentService wire format', () => {
  it('converts ISO timestamps from the API into Date objects', () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: SocketService, useValue: new FakeSocket() },
        { provide: NotificationService, useValue: { info: () => undefined } },
      ],
    });
    const service = TestBed.inject(EquipmentService);
    const http = TestBed.inject(HttpTestingController);
    service.load();
    http.expectOne('/api/equipment').flush({ success: true, data: [item('a')] });
    const [loaded] = service.items();
    expect(loaded.createdAt).toBeInstanceOf(Date);
    expect(loaded.updatedAt.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    http.verify();
  });
});
