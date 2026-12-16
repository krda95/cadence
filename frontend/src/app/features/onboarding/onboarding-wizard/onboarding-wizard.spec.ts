import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { GoalsService } from '@core/api/goals.service';
import { GoalTemplate } from '@models/goalModel';
import { OnboardingWizard } from './onboarding-wizard';

const TEMPLATES: GoalTemplate[] = [
  {
    key: 'steps',
    name: 'Steps',
    icon: 'footprints',
    color: '#9EDBC6',
    unit: 'steps',
    period: 'daily',
    target_type: 'min',
    target_value: 7000,
    quick_action_type: 'increment',
    quick_action_step: 1000,
  },
  {
    key: 'water',
    name: 'Water',
    icon: 'droplet',
    color: '#9EC9DB',
    unit: 'L',
    period: 'daily',
    target_type: 'min',
    target_value: 2,
    quick_action_type: 'increment',
    quick_action_step: 0.25,
  },
  {
    key: 'meditation',
    name: 'Meditation',
    icon: 'flower-2',
    color: '#D2DB9E',
    unit: 'times',
    period: 'daily',
    target_type: 'min',
    target_value: 1,
    quick_action_type: 'check',
    quick_action_step: null,
  },
];

describe('OnboardingWizard: choose and set targets', () => {
  let component: OnboardingWizard;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [OnboardingWizard],
      providers: [{ provide: GoalsService, useValue: { getTemplates: () => of(TEMPLATES) } }],
    });
    component = TestBed.createComponent(OnboardingWizard).componentInstance;
  });

  it('enables Continue only once a goal is selected', () => {
    expect(component.canContinue()).toBe(false);

    component.toggle('water');

    expect(component.canContinue()).toBe(true);
  });

  it('stays on step 1 when next() is called with nothing selected', () => {
    component.next();

    expect(component.step()).toBe(1);
  });

  it('shows rows in template order with default targets', () => {
    component.toggle('meditation');
    component.toggle('steps');
    component.next();

    expect(
      component.rows().map((row) => [row.template.key, row.target_type, row.target_value]),
    ).toEqual([
      ['steps', 'min', 7000],
      ['meditation', 'min', 1],
    ]);
  });

  it('keeps selection and edited values after Back', () => {
    component.toggle('water');
    component.next();
    component.setTargetType('water', 'max');
    component.setTargetValue('water', 3);

    component.back();
    component.next();

    expect(component.isSelected('water')).toBe(true);
    expect(component.rows()[0]).toMatchObject({ target_type: 'max', target_value: 3 });
  });

  it('resets a goal to defaults when it is deselected and selected again', () => {
    component.toggle('water');
    component.setTargetValue('water', 3);

    component.toggle('water');
    component.toggle('water');

    expect(component.rows()[0].target_value).toBe(2);
  });

  it('tracks unsaved work from the selection', () => {
    expect(component.hasUnsavedWork()).toBe(false);

    component.toggle('steps');
    expect(component.hasUnsavedWork()).toBe(true);

    component.toggle('steps');
    expect(component.hasUnsavedWork()).toBe(false);
  });
});
