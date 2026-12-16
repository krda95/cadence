import { Component, computed, forwardRef, input, linkedSignal, model, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { LucideMinus, LucidePlus } from '@lucide/angular';

/**
 * A number field with − / + buttons instead of the browser's spinner.
 *
 * - Keyboard: ArrowUp/ArrowDown change by `step`, PageUp/PageDown by 10 × `step`.
 * - Accepts a comma as the decimal separator ("2,5" → 2.5); an empty field is `null`, not 0.
 * - Works with signals (`[(value)]`) and with forms (`formControlName`).
 */
@Component({
  selector: 'app-number-stepper',
  imports: [LucideMinus, LucidePlus],
  templateUrl: './number-stepper.html',
  styleUrl: './number-stepper.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => NumberStepper),
      multi: true,
    },
  ],
})
export class NumberStepper implements ControlValueAccessor {
  readonly value = model<number | null>(null);
  readonly step = input(1);
  readonly min = input<number | null>(0);
  readonly max = input<number | null>(null);
  readonly ariaLabel = input<string | null>(null);
  /** Id of a message that explains the value, e.g. a validation error under the field. */
  readonly describedBy = input<string | null>(null);
  readonly invalid = input(false);
  readonly disabled = input(false);

  private readonly disabledByForm = signal(false);
  readonly isDisabled = computed(() => this.disabled() || this.disabledByForm());

  /**
   * What the field shows. It follows `value`, except while the text already means that value,
   * so typing "2," or "2,50" is not rewritten under the cursor.
   */
  readonly text = linkedSignal<number | null, string>({
    source: this.value,
    computation: (value, previous) =>
      previous !== undefined && parseNumber(previous.value) === value
        ? previous.value
        : formatNumber(value),
  });

  readonly canDecrease = computed(() => {
    const min = this.min();
    const value = this.value();
    return !this.isDisabled() && (min === null || value === null || value > min);
  });

  readonly canIncrease = computed(() => {
    const max = this.max();
    const value = this.value();
    return !this.isDisabled() && (max === null || value === null || value < max);
  });

  private onChange: (value: number | null) => void = () => {};
  private onTouched: () => void = () => {};

  onInput(event: Event): void {
    const text = (event.target as HTMLInputElement).value;

    this.text.set(text);
    this.commit(parseNumber(text));
  }

  onKeydown(event: KeyboardEvent): void {
    const steps: Record<string, number> = {
      ArrowUp: 1,
      ArrowDown: -1,
      PageUp: 10,
      PageDown: -10,
    };
    const multiplier = steps[event.key];

    if (multiplier === undefined) return;

    event.preventDefault();
    this.stepBy(multiplier);
  }

  onBlur(): void {
    this.onTouched();
  }

  stepBy(multiplier: number): void {
    if (this.isDisabled()) return;

    const step = this.step();
    const current = this.value() ?? 0;
    const decimals = Math.max(countDecimals(step), countDecimals(current));
    // toFixed removes floating-point noise, e.g. 0.1 + 0.2 = 0.30000000000000004.
    const next = Number((current + multiplier * step).toFixed(decimals));

    this.commit(this.clamp(next));
  }

  writeValue(value: number | null): void {
    this.value.set(value ?? null);
  }

  registerOnChange(fn: (value: number | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabledByForm.set(isDisabled);
  }

  private commit(value: number | null): void {
    this.value.set(value);
    this.onChange(value);
  }

  private clamp(value: number): number {
    const min = this.min();
    const max = this.max();

    if (min !== null && value < min) return min;
    if (max !== null && value > max) return max;
    return value;
  }
}

/** "" → null, "2,5" → 2.5, anything that is not a number → null. */
export function parseNumber(text: string): number | null {
  const normalized = text.trim().replace(',', '.');

  if (normalized === '') return null;

  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

function formatNumber(value: number | null): string {
  return value === null ? '' : String(value);
}

function countDecimals(value: number): number {
  return String(value).split('.')[1]?.length ?? 0;
}
