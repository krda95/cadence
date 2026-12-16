import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import { GoalsService } from '@core/api/goals.service';
import { GoalTargetType, GoalTemplate, GoalTemplateKey } from '@models/goalModel';
import { Button } from '@shared/ui/button/button';
import { Icon } from '@shared/ui/icon/icon';

interface Draft {
  target_type: GoalTargetType;
  /** null = the input is empty. */
  target_value: number | null;
}

export interface WizardRow extends Draft {
  template: GoalTemplate;
}

@Component({
  selector: 'app-onboarding-wizard',
  imports: [Button, Icon],
  templateUrl: './onboarding-wizard.html',
  styleUrl: './onboarding-wizard.scss',
})
export class OnboardingWizard {
  private readonly goals = inject(GoalsService);

  readonly templates = toSignal(this.goals.getTemplates(), { initialValue: [] });
  readonly step = signal<1 | 2>(1);
  readonly selected = signal<GoalTemplateKey[]>([]);
  /** Only goals edited on step 2 have a draft; the rest use template defaults. */
  private readonly drafts = signal<Partial<Record<GoalTemplateKey, Draft>>>({});

  readonly canContinue = computed(() => this.selected().length > 0);
  readonly hasUnsavedWork = computed(() => this.selected().length > 0);

  // Filtering templates (not `selected`) keeps rows in template order.
  readonly rows = computed<WizardRow[]>(() =>
    this.templates()
      .filter((template) => this.selected().includes(template.key))
      .map((template) => ({
        template,
        ...(this.drafts()[template.key] ?? {
          target_type: template.target_type,
          target_value: template.target_value,
        }),
      })),
  );

  isSelected(key: GoalTemplateKey): boolean {
    return this.selected().includes(key);
  }

  toggle(key: GoalTemplateKey): void {
    if (this.isSelected(key)) {
      this.selected.update((keys) => keys.filter((selectedKey) => selectedKey !== key));
      // Deselecting means "not this one": selecting it again starts from the defaults.
      this.drafts.update((drafts) => {
        const next = { ...drafts };
        delete next[key];
        return next;
      });
    } else {
      this.selected.update((keys) => [...keys, key]);
    }
  }

  next(): void {
    if (this.step() === 1 && this.canContinue()) {
      this.step.set(2);
    }
  }

  back(): void {
    if (this.step() === 2) {
      this.step.set(1);
    }
  }

  setTargetType(key: GoalTemplateKey, target_type: GoalTargetType): void {
    this.updateDraft(key, { target_type });
  }

  setTargetValue(key: GoalTemplateKey, target_value: number | null): void {
    this.updateDraft(key, { target_value });
  }

  /** Reads an <input type="number">: an empty field becomes null, not 0. */
  onValueInput(key: GoalTemplateKey, event: Event): void {
    const input = event.target as HTMLInputElement;
    this.setTargetValue(key, input.value === '' ? null : input.valueAsNumber);
  }

  onTypeChange(key: GoalTemplateKey, event: Event): void {
    this.setTargetType(key, (event.target as HTMLSelectElement).value as GoalTargetType);
  }

  private updateDraft(key: GoalTemplateKey, change: Partial<Draft>): void {
    const template = this.templates().find((item) => item.key === key);

    if (!template) return;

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
