import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { SocketService } from '../../core/services/socket.service';
import { EquipmentService } from '../../features/equipment/services/equipment.service';
import { Navbar } from '../navbar/navbar';
import { Sidebar } from '../sidebar/sidebar';

@Component({
  selector: 'app-main-layout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, Navbar, Sidebar],
  templateUrl: './main-layout.html',
  styleUrl: './main-layout.css',
})
export class MainLayout implements OnInit {
  private readonly equipment = inject(EquipmentService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly socket = inject(SocketService);

  protected readonly sidebarOpen = signal(false);
  protected readonly userName = computed(() => this.auth.user()?.name ?? '');

  ngOnInit(): void {
    this.equipment.ensureLoaded();
    this.auth.refreshUser().subscribe({ error: () => undefined });
  }

  protected logout(): void {
    this.auth.logout();
    this.router.navigate(['/auth/login']);
  }
}
