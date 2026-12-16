import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';

import { GoalsService } from '@core/api/goals.service';
import { AuthService } from '@core/services/auth.service';
import { GoalResponse, GoalTemplate, GoalTemplateKey } from '@models/goalModel';
import { UserProfile } from '@models/loginModel';
import { OnboardingService } from '../onboarding.service';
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

interface Setup {
  component: OnboardingWizard;
  createFromTemplate: ReturnType<typeof vi.fn>;
  setOnboardingStatus: ReturnType<typeof vi.fn>;
  navigate: ReturnType<typeof vi.fn>;
  onboarding: OnboardingService;
}

function setup(): Setup {
  const createFromTemplate = vi.fn(() => of({} as GoalResponse));
  const setOnboardingStatus = vi.fn();

  TestBed.configureTestingModule({
    imports: [OnboardingWizard],
    providers: [
      provideRouter([]),
      {
        provide: GoalsService,
        useValue: { getTemplates: () => of(TEMPLATES), createFromTemplate },
      },
      {
        provide: AuthService,
        useValue: { currentUser: signal<UserProfile | null>(null), setOnboardingStatus },
      },
    ],
  });

  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true) as never;
  const onboarding = TestBed.inject(OnboardingService);
  onboarding.open();

  return {
    component: TestBed.createComponent(OnboardingWizard).componentInstance,
    createFromTemplate,
    setOnboardingStatus,
    navigate,
    onboarding,
  };
}

/** Selects the given goals and moves to step 2. */
function pick(component: OnboardingWizard, ...keys: GoalTemplateKey[]): void {
  keys.forEach((key) => component.toggle(key));
  component.next();
}

describe('OnboardingWizard: choose and set targets', () => {
  let component: OnboardingWizard;

  beforeEach(() => {
    ({ component } = setup());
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

describe('OnboardingWizard: leaving setup', () => {
  let s: Setup;

  beforeEach(() => {
    s = setup();
  });

  it('closes at once and records dismissed when nothing is selected', () => {
    s.component.requestClose();

    expect(s.component.confirmingLeave()).toBe(false);
    expect(s.onboarding.isOpen()).toBe(false);
    expect(s.setOnboardingStatus).toHaveBeenCalledWith('dismissed');
  });

  it('asks before leaving when a goal is selected, even with untouched defaults', () => {
    s.component.toggle('water');

    s.component.requestClose();

    expect(s.component.confirmingLeave()).toBe(true);
    expect(s.onboarding.isOpen()).toBe(true);
    expect(s.setOnboardingStatus).not.toHaveBeenCalled();
  });

  it('closes at once again after every goal is deselected', () => {
    s.component.toggle('water');
    s.component.toggle('water');

    s.component.requestClose();

    expect(s.onboarding.isOpen()).toBe(false);
  });

  it('Continue setup keeps the selection and values', () => {
    pick(s.component, 'water');
    s.component.setTargetValue('water', 3);
    s.component.requestClose();

    s.component.continueSetup();

    expect(s.component.confirmingLeave()).toBe(false);
    expect(s.component.step()).toBe(2);
    expect(s.component.rows()[0].target_value).toBe(3);
    expect(s.onboarding.isOpen()).toBe(true);
  });

  it('Esc on the question returns to setup instead of leaving', () => {
    s.component.toggle('water');
    s.component.requestClose();

    s.component.requestClose();

    expect(s.component.confirmingLeave()).toBe(false);
    expect(s.onboarding.isOpen()).toBe(true);
  });

  it('Discard and exit closes and records dismissed', () => {
    s.component.toggle('water');
    s.component.requestClose();

    s.component.discardAndExit();

    expect(s.onboarding.isOpen()).toBe(false);
    expect(s.setOnboardingStatus).toHaveBeenCalledWith('dismissed');
  });

  it('cannot be closed while saving', () => {
    s.createFromTemplate.mockReturnValue(new Subject<GoalResponse>());
    pick(s.component, 'water');
    s.component.submit();

    s.component.requestClose();

    expect(s.component.confirmingLeave()).toBe(false);
    expect(s.onboarding.isOpen()).toBe(true);
  });
});

describe('OnboardingWizard: saving goals', () => {
  let s: Setup;

  beforeEach(() => {
    s = setup();
  });

  it('labels the button with the number of goals to create', () => {
    pick(s.component, 'water');
    expect(s.component.submitLabel()).toBe('Create 1 goal');

    s.component.back();
    pick(s.component, 'steps', 'meditation');
    expect(s.component.submitLabel()).toBe('Create 3 goals');
  });

  it.each([
    ['empty', 'min', null],
    ['negative', 'max', -1],
    ['zero for At least', 'min', 0],
  ] as const)('does not submit an %s value', (_label, targetType, value) => {
    pick(s.component, 'water');
    s.component.setTargetType('water', targetType);
    s.component.setTargetValue('water', value);

    s.component.submit();

    expect(s.component.canSubmit()).toBe(false);
    expect(s.createFromTemplate).not.toHaveBeenCalled();
  });

  it('allows zero for At most', () => {
    pick(s.component, 'water');
    s.component.setTargetType('water', 'max');
    s.component.setTargetValue('water', 0);

    expect(s.component.canSubmit()).toBe(true);
  });

  it('sends one request per goal with only the editable fields', () => {
    pick(s.component, 'water', 'meditation');
    s.component.setTargetType('meditation', 'max');

    s.component.submit();

    expect(s.createFromTemplate.mock.calls).toEqual([
      [{ template_key: 'water', target_type: 'min', target_value: 2 }],
      [{ template_key: 'meditation', target_type: 'max', target_value: 1 }],
    ]);
  });

  it('ignores a second click while saving', () => {
    s.createFromTemplate.mockReturnValue(new Subject<GoalResponse>());
    pick(s.component, 'water');

    s.component.submit();
    s.component.submit();

    expect(s.createFromTemplate).toHaveBeenCalledTimes(1);
  });

  it('keeps failed goals and retries only those', () => {
    s.createFromTemplate.mockImplementation((body: { template_key: string }) =>
      body.template_key === 'water' ? throwError(() => new Error('500')) : of({} as GoalResponse),
    );
    pick(s.component, 'steps', 'water');
    s.component.setTargetValue('water', 3);

    s.component.submit();

    expect(s.component.failed()).toEqual(['water']);
    expect(s.component.rows()[1]).toMatchObject({ failed: true, target_value: 3 });
    expect(s.component.submitLabel()).toBe('Retry 1 goal');
    expect(s.onboarding.isOpen()).toBe(true);

    s.createFromTemplate.mockClear();
    s.createFromTemplate.mockReturnValue(of({} as GoalResponse));
    s.component.submit();

    expect(s.createFromTemplate.mock.calls).toEqual([
      [{ template_key: 'water', target_type: 'min', target_value: 3 }],
    ]);
  });

  it('after a partial failure, leaving still asks first', () => {
    s.createFromTemplate.mockImplementation((body: { template_key: string }) =>
      body.template_key === 'water' ? throwError(() => new Error('500')) : of({} as GoalResponse),
    );
    pick(s.component, 'steps', 'water');
    s.component.submit();

    s.component.requestClose();

    expect(s.component.confirmingLeave()).toBe(true);
  });

  it('when every goal is saved, records completed and opens Today with the hint', () => {
    pick(s.component, 'steps', 'water');

    s.component.submit();

    expect(s.setOnboardingStatus).toHaveBeenCalledWith('completed');
    expect(s.onboarding.isOpen()).toBe(false);
    expect(s.onboarding.showTodayHint()).toBe(true);
    expect(s.navigate).toHaveBeenCalledWith(['/today']);
  });
});

describe('OnboardingWizard: guidance', () => {
  let s: Setup;

  beforeEach(() => {
    s = setup();
  });

  it.each([
    ['min', null, 'Enter a target.'],
    ['max', -1, 'Enter 0 or more.'],
    ['min', 0, '"At least" needs a value above 0.'],
    ['max', 0, null],
  ] as const)('explains a %s target of %s', (targetType, value, message) => {
    pick(s.component, 'water');
    s.component.setTargetType('water', targetType);
    s.component.setTargetValue('water', value);

    expect(s.component.rows()[0].error).toBe(message);
  });

  it('enters step 2 forward and returns to step 1 backward', () => {
    pick(s.component, 'water');
    expect(s.component.stepEnterClass()).toBe('wizard--enter-forward');

    s.component.back();
    expect(s.component.stepEnterClass()).toBe('wizard--enter-back');
  });
});
