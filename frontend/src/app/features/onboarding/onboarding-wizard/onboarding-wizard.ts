import { Component, computed, effect, ElementRef, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { catchError, forkJoin, map, of } from 'rxjs';

import { GoalsService } from '@core/api/goals.service';
import { AuthService } from '@core/services/auth.service';
import { GoalPeriod, GoalTargetType, GoalTemplate, GoalTemplateKey } from '@models/goalModel';
import { Button } from '@shared/ui/button/button';
import { Icon } from '@shared/ui/icon/icon';
import { Modal } from '@shared/ui/modal/modal';
import { NumberStepper } from '@shared/ui/number-stepper/number-stepper';
import { Select, SelectOption } from '@shared/ui/select/select';
import { OnboardingService } from '../onboarding.service';

interface Draft {
  target_type: GoalTargetType;
  /** null = the input is empty. */
  target_value: number | null;
}

export interface WizardRow extends Draft {
  template: GoalTemplate;
  saved: boolean;
  failed: boolean;
  /** Why the target cannot be saved, shown under the row; null when it is fine. */
  error: string | null;
  valid: boolean;
}

/**
 * Rendered only while the wizard is open (see AppLayout), so every run starts from a clean
 * state and templates are fetched only when someone actually opens it.
 */
@Component({
  selector: 'app-onboarding-wizard',
  imports: [Button, FormsModule, Icon, Modal, NumberStepper, Select],
  templateUrl: './onboarding-wizard.html',
  styleUrl: './onboarding-wizard.scss',
})
export class OnboardingWizard {
  private readonly goals = inject(GoalsService);
  private readonly auth = inject(AuthService);
  private readonly onboarding = inject(OnboardingService);
  private readonly router = inject(Router);

  readonly targetTypeOptions: SelectOption<GoalTargetType>[] = [
    { value: 'min', label: 'At least' },
    { value: 'max', label: 'At most' },
  ];

  readonly templates = toSignal(this.goals.getTemplates(), { initialValue: [] });
  readonly step = signal<1 | 2>(1);
  readonly selected = signal<GoalTemplateKey[]>([]);
  /** Only goals edited on step 2 have a draft; the rest use template defaults. */
  private readonly drafts = signal<Partial<Record<GoalTemplateKey, Draft>>>({});

  /** Goals already created in this run: never sent again, so a retry cannot duplicate them. */
  readonly saved = signal<GoalTemplateKey[]>([]);
  readonly failed = signal<GoalTemplateKey[]>([]);
  readonly saving = signal(false);
  readonly confirmingLeave = signal(false);

  /** Continue slides the next step in from the right; Back returns it the same way. */
  private readonly direction = signal<'forward' | 'back'>('forward');
  readonly stepEnterClass = computed(() =>
    this.direction() === 'forward' ? 'wizard--enter-forward' : 'wizard--enter-back',
  );

  private readonly continueSetupButton = viewChild('continueSetupButton', {
    read: ElementRef<HTMLElement>,
  });

  readonly canContinue = computed(() => this.selected().length > 0);

  // Filtering templates (not `selected`) keeps rows in template order.
  readonly rows = computed<WizardRow[]>(() =>
    this.templates()
      .filter((template) => this.selected().includes(template.key))
      .map((template) => {
        const draft = this.drafts()[template.key] ?? {
          target_type: template.target_type,
          target_value: template.target_value,
        };

        const error = targetError(draft);

        return {
          template,
          ...draft,
          saved: this.saved().includes(template.key),
          failed: this.failed().includes(template.key),
          error,
          valid: error === null,
        };
      }),
  );

  /** Selected goals not created yet: what the primary button will send. */
  readonly pendingRows = computed(() => this.rows().filter((row) => !row.saved));

  readonly hasUnsavedWork = computed(() => this.pendingRows().length > 0);

  readonly canSubmit = computed(
    () =>
      !this.saving() &&
      this.pendingRows().length > 0 &&
      this.pendingRows().every((row) => row.valid),
  );

  readonly submitLabel = computed(() => {
    const count = this.pendingRows().length;
    const verb = this.failed().length > 0 ? 'Retry' : 'Create';

    return `${verb} ${count} ${count === 1 ? 'goal' : 'goals'}`;
  });

  constructor() {
    // Default focus goes to "Continue setup", the safe choice, whenever the question shows.
    effect(() => {
      this.continueSetupButton()?.nativeElement.querySelector('button')?.focus();
    });
  }

  isSelected(key: GoalTemplateKey): boolean {
    return this.selected().includes(key);
  }

  toggle(key: GoalTemplateKey): void {
    if (this.saving()) return;

    if (this.isSelected(key)) {
      this.selected.update((keys) => keys.filter((selectedKey) => selectedKey !== key));
      // Deselecting means "not this one": selecting it again starts from the defaults.
      this.drafts.update((drafts) => {
        const next = { ...drafts };
        delete next[key];
        return next;
      });
      this.failed.update((keys) => keys.filter((failedKey) => failedKey !== key));
    } else {
      this.selected.update((keys) => [...keys, key]);
    }
  }

  next(): void {
    if (this.step() === 1 && this.canContinue()) {
      this.direction.set('forward');
      this.step.set(2);
    }
  }

  back(): void {
    if (this.step() === 2 && !this.saving()) {
      this.direction.set('back');
      this.step.set(1);
    }
  }

  setTargetType(key: GoalTemplateKey, target_type: GoalTargetType): void {
    this.updateDraft(key, { target_type });
  }

  setTargetValue(key: GoalTemplateKey, target_value: number | null): void {
    this.updateDraft(key, { target_value });
  }

  /** "L per day", "times per week": what the number next to it counts. */
  targetUnitLabel(template: GoalTemplate): string {
    return `${template.unit} ${PERIOD_LABELS[template.period]}`;
  }

  /** ×, Esc and the backdrop, as reported by the modal. */
  onCloseRequested(): void {
    // An open dropdown is an overlay of its own: Escape should only close that first.
    if (document.querySelector('.select__list')) return;

    this.requestClose();
  }

  /** "Skip for now" and the modal's close requests all end up here. */
  requestClose(): void {
    if (this.saving()) return;

    if (this.confirmingLeave()) {
      // Esc on the question cancels the question, not the whole setup.
      this.continueSetup();
      return;
    }

    if (this.hasUnsavedWork()) {
      this.confirmingLeave.set(true);
      return;
    }

    this.dismiss();
  }

  continueSetup(): void {
    this.confirmingLeave.set(false);
  }

  discardAndExit(): void {
    this.dismiss();
  }

  /** The native dialog can still close on its own (e.g. a second quick Esc in Chrome). */
  onDialogClosed(): void {
    if (this.onboarding.isOpen()) {
      this.dismiss();
    }
  }

  submit(): void {
    if (!this.canSubmit()) return;

    const rows = this.pendingRows();

    this.saving.set(true);
    this.failed.set([]);

    forkJoin(
      rows.map((row) =>
        this.goals
          .createFromTemplate({
            template_key: row.template.key,
            target_type: row.target_type,
            target_value: row.target_value as number,
          })
          .pipe(
            map(() => ({ key: row.template.key, ok: true })),
            // One failure must not cancel the others: report it and carry on.
            catchError(() => of({ key: row.template.key, ok: false })),
          ),
      ),
    ).subscribe((results) => {
      const savedNow = results.filter((result) => result.ok).map((result) => result.key);
      const failedNow = results.filter((result) => !result.ok).map((result) => result.key);

      this.saved.update((keys) => [...keys, ...savedNow]);
      this.failed.set(failedNow);
      this.saving.set(false);

      if (failedNow.length === 0) {
        this.complete();
      }
    });
  }

  private complete(): void {
    this.auth.setOnboardingStatus('completed');
    this.onboarding.showHintOnToday();
    this.onboarding.close();
    void this.router.navigate(['/today']);
  }

  private dismiss(): void {
    this.auth.setOnboardingStatus('dismissed');
    this.onboarding.close();
  }

  private updateDraft(key: GoalTemplateKey, change: Partial<Draft>): void {
    const template = this.templates().find((item) => item.key === key);

    if (!template || this.saving()) return;

    // Later spreads win: template defaults < existing draft < this change.
    this.drafts.update((drafts) => ({
      ...drafts,
      [key]: {
        target_type: template.target_type,
        target_value: template.target_value,
        ...drafts[key],
        ...change,
      },
    }));
  }
}

const PERIOD_LABELS: Record<GoalPeriod, string> = {
  daily: 'per day',
  weekly: 'per week',
  monthly: 'per month',
};

/** Same rule as the backend: a value is required, never negative, and "At least" needs more than 0. */
function targetError({ target_type, target_value }: Draft): string | null {
  if (target_value === null || !Number.isFinite(target_value)) {
    return 'Enter a target.';
  }

  if (target_value < 0) {
    return 'Enter 0 or more.';
  }

  if (target_type === 'min' && target_value === 0) {
    return '"At least" needs a value above 0.';
  }

  return null;
}
