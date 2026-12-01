import {
  Component,
  computed,
  input,
  signal,
  forwardRef,
  Injector,
  OnInit,
  AfterViewInit,
  OnDestroy,
  inject,
  ViewChild,
  ElementRef,
} from '@angular/core';
import { LucideEye, LucideEyeClosed } from '@lucide/angular';
import {
  AbstractControl,
  ControlValueAccessor,
  NG_VALUE_ACCESSOR,
  NgControl,
  ValidationErrors,
} from '@angular/forms';

let nextInputId = 0;

@Component({
  selector: 'app-input',
  imports: [LucideEye, LucideEyeClosed],
  templateUrl: './input.html',
  styleUrl: './input.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => InputComponent),
      multi: true,
    },
  ],
})
export class InputComponent implements ControlValueAccessor, OnInit, AfterViewInit, OnDestroy {
  readonly label = input('');
  readonly placeholder = input('');
  /** Guidance shown under the field, e.g. a length rule; an error message takes its place. */
  readonly hint = input('');
  readonly type = input<'text' | 'email' | 'password'>('text');
  readonly inputMode = input<
    'text' | 'numeric' | 'decimal' | 'email' | 'tel' | 'search' | 'url' | null
  >(null);
  readonly autoFocus = input(false);
  readonly autoSelect = input(false);
  readonly tabIndex = input<number>(0);
  readonly variant = input<'default' | 'filled' | 'entry'>('default');
  /** Hint for browser and password-manager autofill, e.g. `email`, `current-password`. */
  readonly autocomplete = input<string | null>(null);

  /** Ties the visible label and the error message to the real input. */
  readonly inputId = `app-input-${nextInputId++}`;
  readonly errorId = `${this.inputId}-error`;
  readonly hintId = `${this.inputId}-hint`;
  /**
   * When validation messages become eligible to show: after the field was left (`touched`, the
   * default) or only once the user has changed it (`dirty`). `dirty` keeps a freshly opened,
   * still-empty required field quiet even if focus moves away from it.
   */
  readonly showErrorsOn = input<'touched' | 'dirty'>('touched');

  readonly value = signal<string>('');
  readonly disabled = signal(false);
  readonly passwordVisible = signal(false);
  private readonly validationMessage = signal<string | null>(null);
  private readonly suppressUntilBlur = signal(false);

  readonly min = input<number | null>(null);
  readonly max = input<number | null>(null);
  readonly step = input<number | null>(null);

  private readonly injector = inject(Injector);
  private ngControl: NgControl | null = null;
  private validationTimeout: ReturnType<typeof setTimeout> | null = null;
  private autoSelectPending = false;
  private readonly immediateErrorKeys = new Set([
    'invalidCredentials',
    'serverUnavailable',
    'accountExists',
    'unknownError',
    'tooManyRequests',
    'resetFailed',
  ]);

  @ViewChild('input')
  private input!: ElementRef<HTMLInputElement>;

  ngOnInit(): void {
    this.ngControl = this.injector.get(NgControl, null, { self: true });
  }

  ngAfterViewInit() {
    if (this.autoFocus()) {
      this.input.nativeElement.focus();
    }

    this.ngControl?.control?.statusChanges.subscribe(() => {
      const control = this.ngControl?.control;
      const hasImmediateError = this.hasImmediateError(control?.errors);

      if (hasImmediateError) {
        this.suppressUntilBlur.set(false);
      }

      if (this.isEligibleForErrors(control) || hasImmediateError) {
        this.scheduleValidationUpdate();
      }
    });
  }

  readonly inputType = computed(() => {
    return this.type() === 'password'
      ? this.passwordVisible()
        ? 'text'
        : 'password'
      : this.type();
  });

  private onChange: (value: string | null) => void = () => {};
  private onTouched: () => void = () => {};

  writeValue(value: string | number | null): void {
    const normalizedValue = value === null ? '' : String(value);

    this.value.set(normalizedValue);

    if (this.autoSelect() && this.autoSelectPending && normalizedValue !== '') {
      this.autoSelectPending = false;

      queueMicrotask(() => {
        this.input.nativeElement.select();
      });
    }
  }

  focusAndSelect(): void {
    const element = this.input.nativeElement;

    element.focus({ preventScroll: true });
    element.select();
  }

  handleFocus(): void {
    if (!this.autoSelect()) {
      return;
    }

    if (this.value() === '') {
      this.autoSelectPending = true;
      return;
    }

    queueMicrotask(() => {
      this.input.nativeElement.select();
    });
  }

  registerOnChange(fn: (value: string | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
  }

  handleInput(event: Event): void {
    const inputElement = event.target as HTMLInputElement;
    const value = inputElement.value;

    this.value.set(value);
    this.onChange(value);
    this.suppressUntilBlur.set(true);
  }

  handleBlur(): void {
    this.onTouched();
    this.suppressUntilBlur.set(false);
    this.scheduleValidationUpdate();
  }

  ngOnDestroy(): void {
    if (this.validationTimeout) {
      clearTimeout(this.validationTimeout);
    }
  }

  private scheduleValidationUpdate(): void {
    if (this.validationTimeout) {
      clearTimeout(this.validationTimeout);
    }

    this.validationTimeout = setTimeout(() => {
      this.validationMessage.set(this.getCurrentErrorMessage());
    }, 200);
  }

  private hasImmediateError(errors: ValidationErrors | null | undefined): boolean {
    return Object.keys(errors ?? {}).some((key) => this.immediateErrorKeys.has(key));
  }

  togglePassword() {
    if (this.disabled()) {
      return;
    }
    this.passwordVisible.update((value) => !value);
  }

  hasError(): boolean {
    return !this.suppressUntilBlur() && this.validationMessage() !== null;
  }

  errorMessage(): string | null {
    return this.suppressUntilBlur() ? null : this.validationMessage();
  }

  private isEligibleForErrors(control: AbstractControl | null | undefined): boolean {
    if (!control) {
      return false;
    }

    return this.showErrorsOn() === 'dirty' ? control.dirty : control.touched;
  }

  private getCurrentErrorMessage(): string | null {
    const control = this.ngControl?.control;

    if (!control?.errors) {
      return null;
    }

    if (!this.hasImmediateError(control.errors) && !this.isEligibleForErrors(control)) {
      return null;
    }

    if (control.errors['required']) {
      return `${this.label() || 'This field'} is required.`;
    }

    if (control.errors['email']) {
      return 'Enter a valid email address.';
    }

    if (control.errors['minlength']) {
      const length = control.errors['minlength']['requiredLength'];

      return `Use at least ${length} characters.`;
    }

    if (control.errors['nonNegative']) {
      return 'Enter a number that is 0 or greater.';
    }

    if (control.errors['positive']) {
      return 'Enter a number greater than 0.';
    }

    if (control.errors['passwordMismatch']) {
      return 'Passwords do not match.';
    }

    if (control.hasError('invalidCredentials')) {
      return 'Incorrect email or password.';
    }

    if (control.hasError('serverUnavailable')) {
      return 'The server is unavailable.';
    }

    if (control.hasError('accountExists')) {
      return 'An account with this email already exists.';
    }

    if (control.hasError('unknownError')) {
      return 'An unknown error occurred. Please try again later.';
    }

    // A validator can carry its own wording: `{ someKey: { message: '…' } }`.
    const described = Object.values(control.errors).find(
      (error): error is { message: string } => typeof error?.message === 'string',
    );

    if (described) {
      return described.message;
    }

    return 'The value is invalid.';
  }
}
