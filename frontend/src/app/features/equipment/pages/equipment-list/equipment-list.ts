import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { filter, finalize, switchMap, tap } from 'rxjs';
import { getErrorMessage } from '../../../../core/models/api-response.model';
import { NotificationService } from '../../../../core/services/notification.service';
import { ConfirmationDialogService } from '../../../../shared/components/confirmation-dialog/confirmation-dialog';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { LoadingSpinner } from '../../../../shared/components/loading-spinner/loading-spinner';
import { EquipmentCard } from '../../components/equipment-card/equipment-card';
import { STATUS_STYLES } from '../../components/equipment-status/equipment-status';
import { EquipmentTable } from '../../components/equipment-table/equipment-table';
import {
  EQUIPMENT_STATUSES,
  Equipment,
  EquipmentStatus,
  isEquipmentStatus,
} from '../../models/equipment.model';
import { EquipmentService } from '../../services/equipment.service';

@Component({
  selector: 'app-equipment-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    MatIconModule,
    MatPaginatorModule,
    EmptyState,
    LoadingSpinner,
    EquipmentTable,
    EquipmentCard,
  ],
  templateUrl: './equipment-list.html',
  styleUrl: './equipment-list.css',
})
export class EquipmentList {
  protected readonly equipment = inject(EquipmentService);
  private readonly confirmation = inject(ConfirmationDialogService);
  private readonly notify = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly statuses = EQUIPMENT_STATUSES;
  protected readonly pageSizeOptions = [5, 10, 25];
  protected readonly search = signal('');
  protected readonly typeFilter = signal('');
  protected readonly pageSize = signal(10);
  protected readonly busyId = signal<string | null>(null);

  private readonly queryParams = toSignal(this.route.queryParamMap);

  protected readonly statusFilter = computed<EquipmentStatus | null>(() => {
    const value = this.queryParams()?.get('status');
    return isEquipmentStatus(value) ? value : null;
  });

  protected readonly filtered = computed(() => {
    const term = this.search().trim().toLowerCase();
    const status = this.statusFilter();
    const type = this.typeFilter();
    return this.equipment
      .items()
      .filter(
        (e) =>
          (!status || e.status === status) &&
          (!type || e.type === type) &&
          (!term || e.name.toLowerCase().includes(term) || e.type.toLowerCase().includes(term)),
      );
  });

  protected readonly pageIndex = linkedSignal({
    source: () => [this.search(), this.typeFilter(), this.statusFilter(), this.pageSize()],
    computation: () => 0,
  });

  protected readonly currentPage = computed(() => {
    const lastPage = Math.max(0, Math.ceil(this.filtered().length / this.pageSize()) - 1);
    return Math.min(this.pageIndex(), lastPage);
  });

  protected readonly paged = computed(() => {
    const start = this.currentPage() * this.pageSize();
    return this.filtered().slice(start, start + this.pageSize());
  });

  protected readonly hasFilters = computed(
    () => !!this.search().trim() || !!this.typeFilter() || !!this.statusFilter(),
  );

  protected readonly stats = computed(() => {
    const c = this.equipment.counts();
    return [
      {
        label: 'Total equipment',
        value: c.total,
        icon: 'inventory_2',
        accent: 'bg-indigo-50 text-indigo-600',
        status: null,
      },
      {
        label: 'Available',
        value: c.Available,
        icon: 'check_circle',
        accent: STATUS_STYLES.Available.accent,
        status: 'Available',
      },
      {
        label: 'In use',
        value: c['In Use'],
        icon: 'person',
        accent: STATUS_STYLES['In Use'].accent,
        status: 'In Use',
      },
      {
        label: 'Maintenance',
        value: c.Maintenance,
        icon: 'build',
        accent: STATUS_STYLES.Maintenance.accent,
        status: 'Maintenance',
      },
    ];
  });

  protected setStatusFilter(value: string): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { status: isEquipmentStatus(value) ? value : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected onPage(event: PageEvent): void {
    this.pageSize.set(event.pageSize);
    this.pageIndex.set(event.pageIndex);
  }

  protected clearFilters(): void {
    this.search.set('');
    this.typeFilter.set('');
    this.setStatusFilter('');
  }

  protected changeStatus(item: Equipment, status: EquipmentStatus): void {
    this.busyId.set(item._id);
    this.equipment.updateStatus(item._id, status).subscribe({
      next: (updated) => {
        this.busyId.set(null);
        this.notify.success(`"${updated.name}" is now ${updated.status}`);
      },
      error: (err: unknown) => {
        this.busyId.set(null);
        this.notify.error(getErrorMessage(err, 'Failed to update status'));
      },
    });
  }

  protected delete(item: Equipment): void {
    this.confirmation
      .confirm({
        title: 'Delete equipment?',
        message: `"${item.name}" will be permanently removed. This cannot be undone.`,
        confirmText: 'Delete',
        danger: true,
      })
      .pipe(
        filter(Boolean),
        tap(() => this.busyId.set(item._id)),
        switchMap(() => this.equipment.delete(item._id)),
        finalize(() => this.busyId.set(null)),
      )
      .subscribe({
        next: () => this.notify.success(`"${item.name}" deleted`),
        error: (err: unknown) =>
          this.notify.error(getErrorMessage(err, 'Failed to delete equipment')),
      });
  }
}
