import { ChangeDetectionStrategy, Component, effect, inject, input, output } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import {
  EQUIPMENT_RULES,
  EQUIPMENT_STATUSES,
  EquipmentInput,
  EquipmentStatus,
} from '../../models/equipment.model';

function notBlank(control: AbstractControl): ValidationErrors | null {
  const value = control.value;
  return typeof value === 'string' && value.length > 0 && !value.trim() ? { blank: true } : null;
}

type FieldName = 'name' | 'type';

@Component({
  selector: 'app-equipment-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule],
  templateUrl: './equipment-form.html',
  styleUrl: './equipment-form.css',
})
export class EquipmentForm {
  readonly initialValue = input<EquipmentInput | null>(null);
  readonly saving = input(false);
  readonly submitLabel = input('Save');
  readonly typeSuggestions = input<string[]>([]);
  readonly serverErrors = input<Record<string, string>>({});

  readonly save = output<EquipmentInput>();
  readonly cancel = output<void>();

  protected readonly statuses = EQUIPMENT_STATUSES;
  protected readonly rules = EQUIPMENT_RULES;

  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: [
      '',
      [Validators.required, notBlank, Validators.maxLength(EQUIPMENT_RULES.nameMaxLength)],
    ],
    type: [
      '',
      [Validators.required, notBlank, Validators.maxLength(EQUIPMENT_RULES.typeMaxLength)],
    ],
    status: ['Available' as EquipmentStatus, Validators.required],
  });

  constructor() {
    effect(() => {
      const value = this.initialValue();
      if (value) this.form.reset(value);
    });
    effect(() => {
      if (Object.keys(this.serverErrors()).length) this.form.markAsPristine();
    });
  }

  protected fieldError(field: FieldName): string | null {
    const control = this.form.controls[field];
    const server = this.serverErrors()[field];
    if (server && !control.dirty) return server;
    if (!control.invalid || !(control.touched || control.dirty)) return null;
    const label = field === 'name' ? 'Name' : 'Type';
    if (control.hasError('required') || control.hasError('blank')) return `${label} is required`;
    const maxLength = control.getError('maxlength') as { requiredLength: number } | null;
    if (maxLength) return `${label} must be at most ${maxLength.requiredLength} characters`;
    return `${label} is invalid`;
  }

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { name, type, status } = this.form.getRawValue();
    this.save.emit({ name: name.trim(), type: type.trim(), status });
  }
}
