import { ComponentFixture, TestBed } from '@angular/core/testing';

import { GoalEntryDayResponse } from '@models/goalModel';
import { GoalEntry, QUICK_ACTION_DELAY_MS } from './goal-entry';

const DAILY: GoalEntryDayResponse = {
  goal_id: 'g1',
  name: 'Water',
  icon: null,
  color: null,
  unit: 'L',
  period: 'daily',
  target_type: 'min',
  quick_action_type: 'none',
  quick_action_step: null,
  target_value: 2,
  entry_value: 1,
  period_value: 1,
  note: null,
};

// 3 logged before today, 2 today.
const WEEKLY: GoalEntryDayResponse = {
  ...DAILY,
  goal_id: 'g2',
  name: 'Running',
  unit: 'km',
  period: 'weekly',
  target_value: 20,
  entry_value: 2,
  period_value: 5,
};

// 10,000 steps logged today, step of 1,000, with a note.
const STEPS: GoalEntryDayResponse = {
  ...DAILY,
  goal_id: 'g3',
  name: 'Steps',
  unit: 'steps',
  target_value: 10_000,
  entry_value: 10_000,
  period_value: 10_000,
  note: 'evening walk',
  quick_action_type: 'increment',
  quick_action_step: 1_000,
};

const CHECK: GoalEntryDayResponse = {
  ...DAILY,
  goal_id: 'g4',
  name: 'Meditate',
  unit: 'minutes',
  target_value: 10,
  entry_value: null,
  period_value: 0,
  note: null,
  quick_action_type: 'check',
};

describe('GoalEntry', () => {
  let fixture: ComponentFixture<GoalEntry>;
  let component: GoalEntry;

  function render(goal: GoalEntryDayResponse, isEditing = false): void {
    fixture.componentRef.setInput('goal', goal);
    fixture.componentRef.setInput('isEditing', isEditing);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [GoalEntry] }).compileComponents();

    fixture = TestBed.createComponent(GoalEntry);
    component = fixture.componentInstance;
  });

  it('allows saving 0 so an entry can be corrected downwards', () => {
    render(DAILY, true);
    component.entryValue.set(0);

    expect(component.canSave()).toBe(true);
  });

  it('does not allow a weekly total below what was logged before today', () => {
    render(WEEKLY, true);

    component.entryValue.set(2);
    expect(component.canSave()).toBe(false);

    component.entryValue.set(3);
    expect(component.canSave()).toBe(true);
  });

  it("emits only today's contribution for weekly goals", () => {
    render(WEEKLY, true);
    const saved: { goalId: string; value: number; note: string | null }[] = [];
    component.entrySaved.subscribe((event) => saved.push(event));

    component.entryValue.set(7);
    component.entryNote.set('  felt good  ');
    component.save();

    expect(saved).toEqual([{ goalId: 'g2', value: 4, note: 'felt good' }]);
  });

  it('treats an empty input as a delete when an entry exists, and warns about the note', () => {
    render(DAILY, true);
    const deleted: { goalId: string }[] = [];
    const saved: unknown[] = [];
    component.entryDeleted.subscribe((event) => deleted.push(event));
    component.entrySaved.subscribe((event) => saved.push(event));

    component.onEntryValueChange('');
    fixture.detectChanges();

    expect(component.isDeleting()).toBe(true);
    expect(component.canSave()).toBe(true);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      "delete today's entry, including its note",
    );

    component.save();

    expect(deleted).toEqual([{ goalId: 'g1' }]);
    expect(saved).toEqual([]);
  });

  it('deletes a weekly entry even though the total would drop below the earlier days', () => {
    render(WEEKLY, true);
    const deleted: { goalId: string }[] = [];
    component.entryDeleted.subscribe((event) => deleted.push(event));

    component.onEntryValueChange('');
    component.save();

    expect(deleted).toEqual([{ goalId: 'g2' }]);
  });

  it('does not offer a delete when there is no entry to remove', () => {
    render({ ...DAILY, entry_value: null, period_value: 0 }, true);

    component.onEntryValueChange('');
    fixture.detectChanges();

    expect(component.isDeleting()).toBe(false);
    expect(component.canSave()).toBe(false);
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('including its note');
  });

  it('does not treat invalid text as a delete', () => {
    render(DAILY, true);

    component.onEntryValueChange('abc');

    expect(component.isDeleting()).toBe(false);
    expect(component.canSave()).toBe(false);
  });

  describe('daily impact tag', () => {
    const tag = () =>
      (fixture.nativeElement as HTMLElement)
        .querySelector('.goal-entry__impact')
        ?.textContent?.trim();

    function renderWeekly(
      goal: GoalEntryDayResponse,
      impact: { adjustmentPp: number; countedScore: number | null } | null,
    ): void {
      fixture.componentRef.setInput('dailyImpact', impact);
      render(goal);
    }

    it('shows a bonus for a weekly minimum below its target', () => {
      renderWeekly(WEEKLY, { adjustmentPp: 5, countedScore: null });
      expect(tag()).toBe('Bonus');
    });

    it('shows a penalty for a weekly maximum that is still within its limit', () => {
      renderWeekly({ ...WEEKLY, target_type: 'max' }, { adjustmentPp: -5, countedScore: null });
      expect(tag()).toBe('Penalty');
    });

    it('shows that a crossed threshold counts in the average', () => {
      renderWeekly({ ...WEEKLY, target_type: 'max' }, { adjustmentPp: 0, countedScore: 0 });
      expect(tag()).toBe('Breached');

      renderWeekly(WEEKLY, { adjustmentPp: 0, countedScore: 100 });
      expect(tag()).toBe('Reached');
    });

    it('shows nothing without an entry today or for daily goals', () => {
      renderWeekly(
        { ...WEEKLY, entry_value: null, period_value: 3 },
        {
          adjustmentPp: 5,
          countedScore: null,
        },
      );
      expect(tag()).toBeUndefined();

      renderWeekly(DAILY, { adjustmentPp: 5, countedScore: null });
      expect(tag()).toBeUndefined();

      renderWeekly(WEEKLY, null);
      expect(tag()).toBeUndefined();
    });
  });

  describe('quick actions', () => {
    const root = () => fixture.nativeElement as HTMLElement;
    const button = (label: string) =>
      root().querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!;

    function collectSaves(): { goalId: string; value: number; note: string | null }[] {
      const saved: { goalId: string; value: number; note: string | null }[] = [];
      component.entrySaved.subscribe((event) => saved.push(event));
      return saved;
    }
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    function clickAndSettle(label: string): void {
      button(label).click();
      vi.advanceTimersByTime(QUICK_ACTION_DELAY_MS);
    }

    it('adds one step and keeps the note, even above the target', () => {
      render(STEPS);
      const saved = collectSaves();

      clickAndSettle('Increase Steps');

      expect(saved).toEqual([{ goalId: 'g3', value: 11_000, note: 'evening walk' }]);
    });

    it('saves one step from an empty entry', () => {
      render({ ...STEPS, entry_value: null, period_value: 0, note: null });
      const saved = collectSaves();

      clickAndSettle('Increase Steps');

      expect(saved).toEqual([{ goalId: 'g3', value: 1_000, note: null }]);
    });

    it('disables decrease when the entry is empty or zero', () => {
      render({ ...STEPS, entry_value: null });
      expect(button('Decrease Steps').disabled).toBe(true);

      render({ ...STEPS, entry_value: 0 });
      expect(button('Decrease Steps').disabled).toBe(true);

      render(STEPS);
      expect(button('Decrease Steps').disabled).toBe(false);
    });

    it('never decreases below zero', () => {
      render({ ...STEPS, entry_value: 400 });
      const saved = collectSaves();

      clickAndSettle('Decrease Steps');

      expect(saved[0].value).toBe(0);
    });

    it('does not leak floating-point noise into fractional steps', () => {
      render({ ...STEPS, entry_value: 0.2, quick_action_step: 0.1 });
      const saved = collectSaves();

      clickAndSettle('Increase Steps');

      expect(saved[0].value).toBe(0.3);
    });

    it("changes today's entry for weekly goals, not the weekly total", () => {
      // Entry today is 2, the week so far is 5.
      render({ ...WEEKLY, quick_action_type: 'increment', quick_action_step: 1 });
      const saved = collectSaves();

      clickAndSettle('Increase Running');

      expect(saved[0].value).toBe(3);
    });

    it('derives the checkbox from the saved value', () => {
      const checked = () => button('Meditate completed').getAttribute('aria-checked');

      render(CHECK);
      expect(checked()).toBe('false');

      render({ ...CHECK, entry_value: 4 });
      expect(checked()).toBe('false');

      render({ ...CHECK, entry_value: 10 });
      expect(checked()).toBe('true');

      // A manual edit above the target still counts as done.
      render({ ...CHECK, entry_value: 25 });
      expect(checked()).toBe('true');
    });

    it('saves the target when switched on, keeping the note', () => {
      render({ ...CHECK, note: 'felt calm' });
      const saved = collectSaves();

      clickAndSettle('Meditate completed');

      expect(saved).toEqual([{ goalId: 'g4', value: 10, note: 'felt calm' }]);
    });

    it('saves an explicit 0 when switched off, also above the target, and never deletes', () => {
      render({ ...CHECK, entry_value: 25 });
      const saved = collectSaves();
      const deleted = vi.fn();
      component.entryDeleted.subscribe(deleted);

      clickAndSettle('Meditate completed');

      expect(saved).toEqual([{ goalId: 'g4', value: 0, note: null }]);
      expect(deleted).not.toHaveBeenCalled();
    });

    it('renders no quick controls when disabled or while the editor is open', () => {
      render(DAILY);
      expect(root().querySelector('.goal-entry__quick')).toBeNull();

      render(STEPS, true);
      expect(root().querySelector('.goal-entry__quick')).toBeNull();
    });

    it('keeps the buttons usable during a save and sends the newest value once it ends', () => {
      render(STEPS);
      const saved = collectSaves();

      // First burst goes out and the parent starts saving.
      button('Increase Steps').click();
      vi.advanceTimersByTime(QUICK_ACTION_DELAY_MS);
      fixture.componentRef.setInput('isSaving', true);
      fixture.detectChanges();
      expect(saved).toHaveLength(1);

      // The user keeps going while that request is still running.
      expect(button('Increase Steps').disabled).toBe(false);
      button('Increase Steps').click();
      vi.advanceTimersByTime(QUICK_ACTION_DELAY_MS);

      // Still one request at a time...
      expect(saved).toHaveLength(1);

      // ...and the waiting value follows as soon as the save ends.
      fixture.componentRef.setInput('isSaving', false);
      fixture.detectChanges();

      expect(saved.map((event) => event.value)).toEqual([11_000, 12_000]);
    });

    it('does not resend a value that is already on its way', () => {
      render(STEPS);
      const saved = collectSaves();

      button('Increase Steps').click();
      vi.advanceTimersByTime(QUICK_ACTION_DELAY_MS);
      fixture.componentRef.setInput('isSaving', true);
      fixture.detectChanges();

      // + then − while the first request runs lands on the value that was already sent.
      button('Increase Steps').click();
      button('Decrease Steps').click();
      vi.advanceTimersByTime(QUICK_ACTION_DELAY_MS);
      fixture.componentRef.setInput('isSaving', false);
      fixture.detectChanges();

      expect(saved).toHaveLength(1);
    });

    it('shows a save error outside the editor', () => {
      render(STEPS);
      fixture.componentRef.setInput('saveError', "Couldn't save your entry. Try again.");
      fixture.detectChanges();

      expect(root().querySelector('[role="alert"]')?.textContent).toContain("Couldn't save");
    });

    const current = () => root().querySelector('.goal-entry__current')?.textContent?.trim();

    it('combines rapid clicks into one save after the pause', () => {
      render(STEPS);
      const saved = collectSaves();

      for (let i = 0; i < 4; i++) {
        button('Increase Steps').click();
        vi.advanceTimersByTime(100);
      }

      // 100 ms after the last click, the pause has not passed yet.
      expect(saved).toEqual([]);

      vi.advanceTimersByTime(QUICK_ACTION_DELAY_MS);

      expect(saved).toEqual([{ goalId: 'g3', value: 14_000, note: 'evening walk' }]);
    });

    it('shows the new value at once, before anything is saved', () => {
      render(STEPS);
      const saved = collectSaves();

      button('Increase Steps').click();
      fixture.detectChanges();

      expect(current()).toBe('11,000');
      expect(saved).toEqual([]);
    });

    it('shows the weekly total with the pending change, leaving earlier days alone', () => {
      // Entry today is 2, earlier days 3, week total 5.
      render({ ...WEEKLY, quick_action_type: 'increment', quick_action_step: 1 });

      button('Increase Running').click();
      fixture.detectChanges();

      expect(current()).toBe('6');
      expect(root().querySelector('.goal-entry__day')?.textContent?.trim()).toBe('+3 today');
    });

    it('does not save clicks that cancel out', () => {
      render(STEPS);
      const saved = collectSaves();

      button('Increase Steps').click();
      button('Decrease Steps').click();
      vi.advanceTimersByTime(QUICK_ACTION_DELAY_MS);

      expect(saved).toEqual([]);
    });

    it('does not create an entry when clicks from an empty day cancel out', () => {
      render({ ...STEPS, entry_value: null, period_value: 0, note: null });
      const saved = collectSaves();

      button('Increase Steps').click();
      fixture.detectChanges(); // enables the decrease button
      button('Decrease Steps').click();
      vi.advanceTimersByTime(QUICK_ACTION_DELAY_MS);

      expect(saved).toEqual([]);
    });

    it('rolls back to the stored value when the save fails', () => {
      render(STEPS);

      button('Increase Steps').click();
      vi.advanceTimersByTime(QUICK_ACTION_DELAY_MS);
      fixture.detectChanges();
      expect(current()).toBe('11,000');

      fixture.componentRef.setInput('saveError', "Couldn't save your entry. Try again.");
      fixture.detectChanges();

      expect(current()).toBe('10,000');
    });

    it('saves unsaved clicks when the card is destroyed', () => {
      render(STEPS);
      const saved = collectSaves();

      button('Increase Steps').click();
      fixture.destroy();

      expect(saved).toEqual([{ goalId: 'g3', value: 11_000, note: 'evening walk' }]);
    });

    it('hands unsaved clicks to the editor instead of saving them in the background', () => {
      render(STEPS);
      const saved = collectSaves();

      button('Increase Steps').click();
      component.startEditing();
      vi.advanceTimersByTime(QUICK_ACTION_DELAY_MS);

      expect(component.entryValue()).toBe(11_000);
      expect(saved).toEqual([]);
    });

    it('moves the ring together with the pending value', () => {
      render({ ...STEPS, entry_value: 5_000, period_value: 5_000 });
      const ring = () => root().querySelector('.goal-entry__ring')?.getAttribute('aria-label');
      expect(ring()).toBe('50% of target');

      button('Increase Steps').click();
      fixture.detectChanges();

      expect(ring()).toBe('60% of target');
    });

    it('marks the number as unconfirmed until fresh data arrives', () => {
      const dimmed = () => root().querySelector('.goal-entry__current--unconfirmed') !== null;

      render(STEPS);
      expect(dimmed()).toBe(false);

      button('Increase Steps').click();
      fixture.detectChanges();
      expect(dimmed()).toBe(true);

      render({ ...STEPS, entry_value: 11_000, period_value: 11_000 });
      expect(dimmed()).toBe(false);
    });

    it('offers Retry after a failed save and sends the same value again', () => {
      render(STEPS);
      const saved = collectSaves();

      button('Increase Steps').click();
      vi.advanceTimersByTime(QUICK_ACTION_DELAY_MS);
      fixture.componentRef.setInput('saveError', "Couldn't save your entry. Try again.");
      fixture.detectChanges();

      const retry = root().querySelector<HTMLButtonElement>('.goal-entry__retry');
      expect(retry).not.toBeNull();

      retry!.click();

      expect(saved.map((event) => event.value)).toEqual([11_000, 11_000]);
    });

    it('groups decrease and increase in one labelled control', () => {
      render(STEPS);

      const group = root().querySelector('.goal-entry__stepper');
      expect(group?.getAttribute('role')).toBe('group');
      expect(group?.querySelectorAll('button')).toHaveLength(2);
    });
  });

  describe("a weekly goal's day share", () => {
    const el = () => fixture.nativeElement as HTMLElement;
    const day = () => el().querySelector('.goal-entry__day');

    function renderOn(goal: GoalEntryDayResponse, isToday: boolean): void {
      fixture.componentRef.setInput('isToday', isToday);
      render(goal);
    }

    it('labels the big number as the running week total', () => {
      renderOn(WEEKLY, true);

      expect(el().querySelector('.goal-entry__period')?.textContent).toContain('Week so far');
    });

    it("highlights today's own entry next to the total", () => {
      renderOn(WEEKLY, true);

      expect(day()?.textContent?.trim()).toBe('+2 today');
      expect(day()?.classList).toContain('goal-entry__day--logged');
    });

    it('says plainly when nothing was logged today yet', () => {
      renderOn({ ...WEEKLY, entry_value: null, period_value: 3 }, true);

      expect(day()?.textContent?.trim()).toBe('Nothing logged yet');
      expect(day()?.classList).not.toContain('goal-entry__day--logged');
    });

    it('keeps a logged zero apart from no entry, without a plus sign', () => {
      renderOn({ ...WEEKLY, entry_value: 0, period_value: 3 }, true);

      expect(day()?.textContent?.trim()).toBe('0 today');
    });

    it('does not say "today" for a past day', () => {
      renderOn(WEEKLY, false);
      expect(day()?.textContent?.trim()).toBe('+2 logged');

      renderOn({ ...WEEKLY, entry_value: null, period_value: 3 }, false);
      expect(day()?.textContent?.trim()).toBe('Nothing logged');
    });

    it('is not shown for a daily goal', () => {
      renderOn(DAILY, true);

      expect(el().querySelector('.goal-entry__period')).toBeNull();
    });

    it('shows the same line in the editor, with no leftover "Earlier this week"', () => {
      fixture.componentRef.setInput('isToday', true);
      render(WEEKLY, true);
      component.startEditing();
      fixture.detectChanges();

      expect(el().querySelector('.goal-entry__period')?.textContent).toContain('Week so far');
      expect(day()?.textContent?.trim()).toBe('+2 today');
      expect(el().textContent).not.toContain('Earlier this week');
    });

    it('keeps the line as it was while a new total is typed, as a reference', () => {
      fixture.componentRef.setInput('isToday', true);
      render(WEEKLY, true);
      component.startEditing();

      component.onEntryValueChange('7');
      fixture.detectChanges();

      expect(day()?.textContent?.trim()).toBe('+2 today');
    });

    it('explains why a week total below the earlier days cannot be saved', () => {
      render(WEEKLY, true);
      component.startEditing();

      component.onEntryValueChange('2');
      fixture.detectChanges();

      const error = el().querySelector('.goal-entry__error[role="alert"]');
      expect(error?.textContent).toContain('Earlier days already add up to 3 km.');
      expect(day()?.textContent?.trim()).toBe('+2 today');
      expect(component.canSave()).toBe(false);
    });

    it('shows no such error once the total covers the earlier days', () => {
      render(WEEKLY, true);
      component.startEditing();

      component.onEntryValueChange('3');
      fixture.detectChanges();

      expect(component.isBelowEarlierDays()).toBe(false);
      expect(el().textContent).not.toContain('Earlier days already add up');
    });
  });

  it('keeps the editor open after saving; the parent closes it on success', () => {
    render(DAILY, true);
    let cancelled = 0;
    component.editCancelled.subscribe(() => cancelled++);

    component.entryValue.set(1.5);
    component.save();

    expect(cancelled).toBe(0);
  });

  it('blocks saving and cancelling while a save is in flight', () => {
    render(DAILY, true);
    fixture.componentRef.setInput('isSaving', true);
    fixture.detectChanges();

    let saved = 0;
    let cancelled = 0;
    component.entrySaved.subscribe(() => saved++);
    component.editCancelled.subscribe(() => cancelled++);

    component.entryValue.set(1.5);
    component.save();
    component.cancelEditing();

    expect(saved).toBe(0);
    expect(cancelled).toBe(0);
  });

  it('shows the save error inside the editor', () => {
    render(DAILY, true);
    fixture.componentRef.setInput('saveError', "Couldn't save");
    fixture.detectChanges();

    const alert = (fixture.nativeElement as HTMLElement).querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("Couldn't save");
  });

  it('saves when Enter is pressed in the value input', () => {
    render(DAILY, true);
    component.entryValue.set(1.5);
    const saved = vi.fn();
    component.entrySaved.subscribe(saved);

    const input = fixture.nativeElement.querySelector('.goal-entry__persistent-input input');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('gives the action button an accessible name that includes the goal', () => {
    render(DAILY);

    const button = (fixture.nativeElement as HTMLElement).querySelector('.goal-entry__action');
    expect(button?.getAttribute('aria-label')).toBe('Enter value for Water');
  });
});
