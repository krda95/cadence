import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
} from '@angular/forms';
import { Router } from '@angular/router';
import { LucideChevronRight } from '@lucide/angular';
import { finalize } from 'rxjs';

import { AuthService } from '@core/services/auth.service';
import { Button } from '@shared/ui/button/button';
import { InputComponent } from '@shared/ui/input/input';

const DELETE_CONFIRMATION = 'DELETE';

/** Flags anything typed that is not the confirmation word, with wording the field shows as is. */
const matchesConfirmation: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
  control.value && control.value !== DELETE_CONFIRMATION
    ? { confirmationMismatch: { message: `Type ${DELETE_CONFIRMATION} in capital letters.` } }
    : null;

/**
 * Collapsed "Delete account" row in Settings > Account. Accounts with a password confirm with
 * it; Google-only accounts, which have none, type DELETE instead.
 */
@Component({
  selector: 'app-delete-account',
  imports: [ReactiveFormsModule, InputComponent, Button, LucideChevronRight],
  templateUrl: './delete-account.html',
  styleUrl: './delete-account.scss',
})
export class DeleteAccount {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly secretInput = viewChild.required(InputComponent);

  readonly hasPassword = input.required<boolean>();

  readonly confirmationWord = DELETE_CONFIRMATION;
  readonly isOpen = signal(false);
  readonly isDeleting = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly form = inject(FormBuilder).nonNullable.group({ secret: '' });

  private readonly secret = toSignal(this.form.controls.secret.valueChanges, {
    initialValue: '',
  });

  readonly canDelete = computed(() =>
    this.hasPassword() ? this.secret().length > 0 : this.secret() === DELETE_CONFIRMATION,
  );

  toggle(): void {
    if (this.isOpen()) {
      this.close();
    } else {
      this.open();
    }
  }

  open(): void {
    // The input is only known after creation, so the field's rule is chosen when it opens.
    const secret = this.form.controls.secret;
    secret.setValidators(this.hasPassword() ? null : matchesConfirmation);
    secret.updateValueAndValidity({ emitEvent: false });

    this.isOpen.set(true);

    // The panel is `inert` until this render lands, so focus only after it.
    afterNextRender(() => this.secretInput().focusAndSelect(), { injector: this.injector });
  }

  close(): void {
    if (this.isDeleting()) {
      return;
    }

    this.isOpen.set(false);
    this.errorMessage.set(null);
    this.form.reset();
  }

  submit(): void {
    if (!this.canDelete() || this.isDeleting()) {
      return;
    }

    this.isDeleting.set(true);
    this.errorMessage.set(null);

    const { secret } = this.form.getRawValue();
    const request = this.hasPassword() ? { password: secret } : { confirmation: secret };

    this.authService
      .deleteAccount(request)
      .pipe(finalize(() => this.isDeleting.set(false)))
      .subscribe({
        next: () => {
          this.authService.signOut();
          void this.router.navigate(['/login'], {
            replaceUrl: true,
            state: { accountDeleted: true },
          });
        },
        error: (error: HttpErrorResponse) => this.errorMessage.set(this.describeError(error)),
      });
  }

  private describeError(error: HttpErrorResponse): string {
    if (error.status === 400) {
      return this.hasPassword()
        ? 'Your password is incorrect.'
        : `Type ${DELETE_CONFIRMATION} to confirm.`;
    }

    if (error.status === 0) {
      return "Can't reach Cadence. Check your connection and try again.";
    }

    return "Couldn't delete your account. Try again later.";
  }
}
