import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { getErrorMessage, getFieldErrors } from '../../../../core/models/api-response.model';
import { NotificationService } from '../../../../core/services/notification.service';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { LoadingSpinner } from '../../../../shared/components/loading-spinner/loading-spinner';
import { EquipmentForm } from '../../components/equipment-form/equipment-form';
import { Equipment, EquipmentInput } from '../../models/equipment.model';
import { EquipmentService } from '../../services/equipment.service';

// Used for both /equipment/new and /equipment/:id/edit.
@Component({
  selector: 'app-equipment-create',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatIconModule, EmptyState, LoadingSpinner, EquipmentForm],
  templateUrl: './equipment-create.html',
  styleUrl: './equipment-create.css',
})
export class EquipmentCreate implements OnInit {
  readonly id = input<string>();

  protected readonly equipment = inject(EquipmentService);
  private readonly notify = inject(NotificationService);
  private readonly router = inject(Router);

  protected readonly saving = signal(false);
  protected readonly serverErrors = signal<Record<string, string>>({});
  protected readonly initialValue = signal<EquipmentInput | null>(null);
  private readonly loadedVersion = signal<number | null>(null);
  private filledFromId: string | null = null;

  protected readonly isEdit = computed(() => !!this.id());
  protected readonly item = computed(() => this.equipment.items().find((e) => e._id === this.id()));
  protected readonly notFound = computed(() => this.isEdit() && this.equipment.loaded() && !this.item());

  // Someone else saved this item after the form was filled.
  protected readonly changedElsewhere = computed(() => {
    const item = this.item();
    const loaded = this.loadedVersion();
    return !!item && !!loaded && item.updatedAt.getTime() !== loaded && !this.saving();
  });

  constructor() {
    // Fill the form once per item, so live updates don't overwrite what the user is typing.
    effect(() => {
      const item = this.item();
      if (item && item._id !== this.filledFromId) {
        this.filledFromId = item._id;
        this.fillFrom(item);
      }
    });
  }

  ngOnInit(): void {
    this.equipment.ensureLoaded();
  }

  protected loadLatest(): void {
    const item = this.item();
    if (item) this.fillFrom(item);
  }

  protected save(input: EquipmentInput): void {
    const id = this.id();
    const request = id ? this.equipment.update(id, input) : this.equipment.create(input);

    this.saving.set(true);
    this.serverErrors.set({});
    request.subscribe({
      next: (saved) => {
        this.loadedVersion.set(saved.updatedAt.getTime());
        this.saving.set(false);
        this.notify.success(`"${saved.name}" ${id ? 'updated' : 'added'}`);
        this.router.navigate(['/equipment', saved._id]);
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.serverErrors.set(getFieldErrors(err));
        this.notify.error(getErrorMessage(err, 'Failed to save equipment'));
      },
    });
  }

  protected cancel(): void {
    const id = this.id();
    this.router.navigate(id ? ['/equipment', id] : ['/equipment']);
  }

  private fillFrom(item: Equipment): void {
    this.loadedVersion.set(item.updatedAt.getTime());
    this.initialValue.set({ name: item.name, type: item.type, status: item.status });
  }
}
