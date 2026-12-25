import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { filter, finalize, switchMap, tap } from 'rxjs';
import { getErrorMessage } from '../../../../core/models/api-response.model';
import { NotificationService } from '../../../../core/services/notification.service';
import { ConfirmationDialogService } from '../../../../shared/components/confirmation-dialog/confirmation-dialog';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { LoadingSpinner } from '../../../../shared/components/loading-spinner/loading-spinner';
import { EquipmentStatusComponent } from '../../components/equipment-status/equipment-status';
import { Equipment, EquipmentStatus } from '../../models/equipment.model';
import { EquipmentService } from '../../services/equipment.service';

@Component({
  selector: 'app-equipment-details',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    DatePipe,
    MatIconModule,
    EmptyState,
    LoadingSpinner,
    EquipmentStatusComponent,
  ],
  templateUrl: './equipment-details.html',
  styleUrl: './equipment-details.css',
})
export class EquipmentDetails implements OnInit {
  readonly id = input.required<string>();

  protected readonly equipment = inject(EquipmentService);
  private readonly confirmation = inject(ConfirmationDialogService);
  private readonly notify = inject(NotificationService);
  private readonly router = inject(Router);

  protected readonly statusBusy = signal(false);
  protected readonly deleting = signal(false);

  protected readonly item = computed(() => this.equipment.items().find((e) => e._id === this.id()));
  protected readonly notFound = computed(() => this.equipment.loaded() && !this.item());

  ngOnInit(): void {
    this.equipment.ensureLoaded();
  }

  protected changeStatus(item: Equipment, status: EquipmentStatus): void {
    this.statusBusy.set(true);
    this.equipment.updateStatus(item._id, status).subscribe({
      next: (updated) => {
        this.statusBusy.set(false);
        this.notify.success(`"${updated.name}" is now ${updated.status}`);
      },
      error: (err: unknown) => {
        this.statusBusy.set(false);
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
        tap(() => this.deleting.set(true)),
        switchMap(() => this.equipment.delete(item._id)),
        finalize(() => this.deleting.set(false)),
      )
      .subscribe({
        next: () => {
          this.notify.success(`"${item.name}" deleted`);
          this.router.navigate(['/equipment']);
        },
        error: (err: unknown) =>
          this.notify.error(getErrorMessage(err, 'Failed to delete equipment')),
      });
  }
}
