import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { Equipment, EquipmentStatus } from '../../models/equipment.model';
import { EquipmentStatusComponent } from '../equipment-status/equipment-status';

@Component({
  selector: 'app-equipment-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DatePipe, MatIconModule, EquipmentStatusComponent],
  templateUrl: './equipment-card.html',
  styleUrl: './equipment-card.css',
})
export class EquipmentCard {
  readonly item = input.required<Equipment>();
  readonly busy = input(false);

  readonly statusChange = output<EquipmentStatus>();
  readonly remove = output<void>();
}
