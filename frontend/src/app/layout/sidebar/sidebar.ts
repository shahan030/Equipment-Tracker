import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { IsActiveMatchOptions, RouterLink, RouterLinkActive } from '@angular/router';
import { STATUS_STYLES } from '../../features/equipment/components/equipment-status/equipment-status';
import { EQUIPMENT_STATUSES } from '../../features/equipment/models/equipment.model';
import { EquipmentService } from '../../features/equipment/services/equipment.service';

@Component({
  selector: 'app-sidebar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive, MatIconModule],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.css',
  host: { '(document:keydown.escape)': 'close.emit()' },
})
export class Sidebar {
  readonly open = input(false);
  readonly close = output<void>();

  protected readonly equipment = inject(EquipmentService);
  protected readonly statuses = EQUIPMENT_STATUSES;
  protected readonly styles = STATUS_STYLES;

  protected readonly exactMatch: IsActiveMatchOptions = {
    paths: 'exact',
    queryParams: 'exact',
    matrixParams: 'ignored',
    fragment: 'ignored',
  };
}
