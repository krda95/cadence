import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Switch } from './switch';

describe('Switch', () => {
  let fixture: ComponentFixture<Switch>;
  let emitted: boolean[];

  const button = () => fixture.nativeElement.querySelector('button') as HTMLButtonElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(Switch);
    fixture.componentRef.setInput('label', 'Daily reminder');
    emitted = [];
    fixture.componentInstance.toggled.subscribe((value) => emitted.push(value));
  });

  function render(inputs: Record<string, unknown> = {}): void {
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  }

  it('renders aria-checked from the input', () => {
    render({ checked: false });
    expect(button().getAttribute('aria-checked')).toBe('false');

    render({ checked: true });
    expect(button().getAttribute('aria-checked')).toBe('true');
  });

  it('emits the opposite value on click and does not flip itself', () => {
    render({ checked: false });

    button().click();
    fixture.detectChanges();

    expect(emitted).toEqual([true]);
    expect(button().getAttribute('aria-checked')).toBe('false');
  });

  it('is a native button with the switch role, so Space and Enter work', () => {
    render();

    expect(button().getAttribute('role')).toBe('switch');
    expect(button().type).toBe('button');
  });

  it('does not emit when disabled', () => {
    render({ disabled: true });

    button().click();

    expect(button().disabled).toBe(true);
    expect(emitted).toEqual([]);
  });

  it('does not emit while busy', () => {
    render({ busy: true });

    button().click();

    expect(button().getAttribute('aria-busy')).toBe('true');
    expect(emitted).toEqual([]);
  });

  it('does not dim while busy: it is not disabled, only ignores clicks', () => {
    render({ busy: true, checked: true });

    expect(button().disabled).toBe(false);
    expect(button().getAttribute('aria-checked')).toBe('true');
  });

  it('is labelled by its label text and described by its description', () => {
    render({ description: "A nudge to log today's goals." });

    const host = fixture.nativeElement as HTMLElement;
    const labelId = button().getAttribute('aria-labelledby');
    const descriptionId = button().getAttribute('aria-describedby');

    expect(host.querySelector(`#${labelId}`)?.textContent?.trim()).toBe('Daily reminder');
    expect(host.querySelector(`#${descriptionId}`)?.textContent?.trim()).toBe(
      "A nudge to log today's goals.",
    );
  });

  it('has no description reference without a description', () => {
    render();

    expect(button().hasAttribute('aria-describedby')).toBe(false);
  });
});
