import { Routes } from '@angular/router';

export const EQUIPMENT_ROUTES: Routes = [
  {
    path: '',
    title: 'Dashboard · Equipment Tracker',
    loadComponent: () =>
      import('./pages/equipment-list/equipment-list').then((m) => m.EquipmentList),
  },
  {
    path: 'new',
    title: 'Add equipment · Equipment Tracker',
    loadComponent: () =>
      import('./pages/equipment-create/equipment-create').then((m) => m.EquipmentCreate),
  },
  {
    path: ':id',
    title: 'Equipment details · Equipment Tracker',
    loadComponent: () =>
      import('./pages/equipment-details/equipment-details').then((m) => m.EquipmentDetails),
  },
  {
    path: ':id/edit',
    title: 'Edit equipment · Equipment Tracker',
    loadComponent: () =>
      import('./pages/equipment-create/equipment-create').then((m) => m.EquipmentCreate),
  },
];
