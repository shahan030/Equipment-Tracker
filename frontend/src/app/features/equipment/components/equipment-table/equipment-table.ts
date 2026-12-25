import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { Equipment, EquipmentStatus } from '../../models/equipment.model';
import { EquipmentStatusComponent } from '../equipment-status/equipment-status';

export interface StatusChangeEvent {
  item: Equipment;
  status: EquipmentStatus;
}

@Component({
  selector: 'app-equipment-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DatePipe, MatIconModule, EquipmentStatusComponent],
  templateUrl: './equipment-table.html',
  styleUrl: './equipment-table.css',
})
export class EquipmentTable {
  readonly items = input.required<Equipment[]>();
  readonly busyId = input<string | null>(null);

  readonly statusChange = output<StatusChangeEvent>();
  readonly remove = output<Equipment>();
}
