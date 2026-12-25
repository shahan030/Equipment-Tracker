import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { ConnectionState } from '../../core/services/socket.service';

const CONNECTION_LABELS: Record<ConnectionState, { label: string; title: string }> = {
  connected: { label: 'Live', title: 'Real-time updates are on' },
  connecting: { label: 'Connecting…', title: 'Connecting to real-time updates' },
  reconnecting: {
    label: 'Reconnecting…',
    title: 'Connection lost. Changes from others will appear once reconnected.',
  },
  offline: { label: 'Offline', title: 'Real-time updates are unavailable' },
};

@Component({
  selector: 'app-navbar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatIconModule],
  templateUrl: './navbar.html',
  styleUrl: './navbar.css',
})
export class Navbar {
  readonly userName = input.required<string>();
  readonly connection = input<ConnectionState>('offline');
  readonly sidebarOpen = input(false);
  readonly menuToggle = output<void>();
  readonly logout = output<void>();

  protected readonly connectionInfo = computed(() => CONNECTION_LABELS[this.connection()]);

  protected readonly initials = computed(() =>
    this.userName()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join(''),
  );
}
