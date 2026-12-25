export const EQUIPMENT_STATUSES = ['Available', 'In Use', 'Maintenance'] as const;

export type EquipmentStatus = (typeof EQUIPMENT_STATUSES)[number];

export const EQUIPMENT_RULES = {
  nameMaxLength: 100,
  typeMaxLength: 50,
} as const;

export interface Equipment {
  _id: string;
  name: string;
  type: string;
  status: EquipmentStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface EquipmentDto extends Omit<Equipment, 'createdAt' | 'updatedAt'> {
  createdAt: string;
  updatedAt: string;
}

export function toEquipment(dto: EquipmentDto): Equipment {
  return { ...dto, createdAt: new Date(dto.createdAt), updatedAt: new Date(dto.updatedAt) };
}

export interface EquipmentInput {
  name: string;
  type: string;
  status: EquipmentStatus;
}

export interface ChangeMeta {
  by: { id: string; name: string } | null;
  clientId: string | null;
}

export interface EquipmentChangedEvent extends ChangeMeta {
  record: EquipmentDto;
}

export interface EquipmentDeletedEvent extends ChangeMeta {
  id: string;
  name: string;
}

export function isEquipmentStatus(value: unknown): value is EquipmentStatus {
  return typeof value === 'string' && (EQUIPMENT_STATUSES as readonly string[]).includes(value);
}
