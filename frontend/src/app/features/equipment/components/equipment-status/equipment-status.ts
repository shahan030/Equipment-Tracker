import { ChangeDetectionStrategy, Component, input, linkedSignal, output } from '@angular/core';
import {
  EQUIPMENT_STATUSES,
  EquipmentStatus,
  isEquipmentStatus,
} from '../../models/equipment.model';

export const STATUS_STYLES: Record<
  EquipmentStatus,
  { badge: string; dot: string; accent: string }
> = {
  Available: {
    badge: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
    dot: 'bg-emerald-500',
    accent: 'bg-emerald-50 text-emerald-600',
  },
  'In Use': {
    badge: 'bg-sky-50 text-sky-700 ring-sky-600/20',
    dot: 'bg-sky-500',
    accent: 'bg-sky-50 text-sky-600',
  },
  Maintenance: {
    badge: 'bg-amber-50 text-amber-800 ring-amber-600/20',
    dot: 'bg-amber-500',
    accent: 'bg-amber-50 text-amber-600',
  },
};

@Component({
  selector: 'app-equipment-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './equipment-status.html',
  styleUrl: './equipment-status.css',
})
export class EquipmentStatusComponent {
  readonly status = input.required<EquipmentStatus>();
  readonly editable = input(false);
  readonly busy = input(false);
  readonly label = input('Status');
  readonly statusChange = output<EquipmentStatus>();

  protected readonly statuses = EQUIPMENT_STATUSES;
  protected readonly styles = STATUS_STYLES;

  protected readonly selected = linkedSignal<
    { status: EquipmentStatus; busy: boolean },
    EquipmentStatus
  >({
    source: () => ({ status: this.status(), busy: this.busy() }),
    computation: (source, previous) => (source.busy && previous ? previous.value : source.status),
  });

  protected onChange(value: string): void {
    if (!isEquipmentStatus(value) || value === this.status()) return;
    this.selected.set(value);
    this.statusChange.emit(value);
  }
}
