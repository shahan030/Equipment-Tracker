import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { FieldError, getErrorMessage } from '../../../../core/models/api-response.model';
import { USER_RULES } from '../../../../core/models/user.model';
import { AuthService } from '../../../../core/services/auth.service';
import { HttpErrorResponse } from '@angular/common/http';

function passwordsMatch(group: AbstractControl): ValidationErrors | null {
  const password = group.get('password')?.value;
  const confirm = group.get('confirmPassword')?.value;
  return confirm && password !== confirm ? { mismatch: true } : null;
}

type Field = 'name' | 'email' | 'password' | 'confirmPassword';

@Component({
  selector: 'app-register',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, MatIconModule],
  templateUrl: './register.html',
  styleUrl: '../login/login.css',
})
export class Register {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly rules = USER_RULES;
  protected readonly showPassword = signal(false);
  protected readonly submitting = signal(false);
  protected readonly serverError = signal<string | null>(null);
  protected readonly serverFieldErrors = signal<Partial<Record<Field, string>>>({});

  protected readonly form = inject(FormBuilder).nonNullable.group(
    {
      name: [
        '',
        [
          Validators.required,
          Validators.pattern(/\S/),
          Validators.maxLength(USER_RULES.nameMaxLength),
        ],
      ],
      email: ['', [Validators.required, Validators.email]],
      password: [
        '',
        [
          Validators.required,
          Validators.minLength(USER_RULES.passwordMinLength),
          Validators.maxLength(USER_RULES.passwordMaxLength),
        ],
      ],
      confirmPassword: ['', [Validators.required]],
    },
    { validators: passwordsMatch },
  );

  protected error(field: Field): string | null {
    const c = this.form.controls[field];
    const server = this.serverFieldErrors()[field];
    if (server && !c.dirty) return server;
    if (!c.touched) return null;

    if (field === 'confirmPassword') {
      if (c.hasError('required')) return 'Please confirm your password';
      return this.form.hasError('mismatch') ? 'Passwords do not match' : null;
    }
    if (!c.invalid) return null;
    if (c.hasError('required') || c.hasError('pattern')) {
      return { name: 'Name', email: 'Email', password: 'Password' }[field] + ' is required';
    }
    if (c.hasError('email')) return 'Enter a valid email address';
    if (c.hasError('minlength')) return `Use at least ${USER_RULES.passwordMinLength} characters`;
    if (c.hasError('maxlength')) {
      const max = field === 'name' ? USER_RULES.nameMaxLength : USER_RULES.passwordMaxLength;
      return `Must be at most ${max} characters`;
    }
    return 'Invalid value';
  }

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { name, email, password } = this.form.getRawValue();
    this.submitting.set(true);
    this.serverError.set(null);
    this.serverFieldErrors.set({});

    this.auth.register({ name: name.trim(), email, password }).subscribe({
      next: () => this.router.navigate(['/equipment']),
      error: (err: unknown) => {
        this.submitting.set(false);
        const fieldErrors = (err instanceof HttpErrorResponse && err.error?.errors) as
          | FieldError[]
          | undefined;
        if (Array.isArray(fieldErrors) && fieldErrors.length) {
          const map: Partial<Record<Field, string>> = {};
          for (const e of fieldErrors) map[e.field as Field] = e.message;
          this.serverFieldErrors.set(map);
          Object.values(this.form.controls).forEach((c) => c.markAsPristine());
        } else {
          this.serverError.set(getErrorMessage(err, 'Could not create your account.'));
        }
      },
    });
  }
}
