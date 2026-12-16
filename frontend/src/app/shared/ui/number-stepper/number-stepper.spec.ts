import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

import { NumberStepper, parseNumber } from './number-stepper';

describe('parseNumber', () => {
  it.each([
    ['7000', 7000],
    ['2,5', 2.5],
    ['0.25', 0.25],
    [' 3 ', 3],
    ['', null],
    ['abc', null],
  ])('reads %j as %j', (text, expected) => {
    expect(parseNumber(text)).toBe(expected);
  });
});

describe('NumberStepper', () => {
  let fixture: ComponentFixture<NumberStepper>;
  let stepper: NumberStepper;

  const input = () => fixture.nativeElement.querySelector('input') as HTMLInputElement;
  const buttons = () =>
    fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>;

  function create(value: number | null, inputs: { step?: number; min?: number | null } = {}) {
    fixture = TestBed.createComponent(NumberStepper);
    stepper = fixture.componentInstance;
    fixture.componentRef.setInput('value', value);
    Object.entries(inputs).forEach(([name, inputValue]) =>
      fixture.componentRef.setInput(name, inputValue),
    );
    fixture.detectChanges();
  }

  function type(text: string): void {
    input().value = text;
    input().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function press(key: string): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, cancelable: true });
    input().dispatchEvent(event);
    fixture.detectChanges();
    return event;
  }

  it('shows the value and exposes it as a spinbutton', () => {
    create(7000);

    expect(input().value).toBe('7000');
    expect(input().getAttribute('role')).toBe('spinbutton');
    expect(input().getAttribute('aria-valuenow')).toBe('7000');
  });

  it('keeps a typed comma while reporting the number', () => {
    create(2);

    type('2,5');

    expect(stepper.value()).toBe(2.5);
    expect(input().value).toBe('2,5');
  });

  it('reports an empty field as null, not 0', () => {
    create(2);

    type('');

    expect(stepper.value()).toBeNull();
  });

  it('steps with the arrow keys and Page keys, and blocks the default caret move', () => {
    create(7000, { step: 1000 });

    expect(press('ArrowUp').defaultPrevented).toBe(true);
    expect(stepper.value()).toBe(8000);

    press('ArrowDown');
    press('ArrowDown');
    expect(stepper.value()).toBe(6000);

    press('PageUp');
    expect(stepper.value()).toBe(16000);
  });

  it('steps decimals without floating-point noise', () => {
    create(0.2, { step: 0.1 });

    press('ArrowUp');

    expect(stepper.value()).toBe(0.3);
    expect(input().value).toBe('0.3');
  });

  it('does not go below min and disables − there', () => {
    create(0.25, { step: 0.25, min: 0 });

    press('ArrowDown');
    press('ArrowDown');

    expect(stepper.value()).toBe(0);
    expect(buttons()[0].disabled).toBe(true);
  });

  it('starts from 0 when stepping up from an empty field', () => {
    create(null, { step: 5 });

    buttons()[1].click();
    fixture.detectChanges();

    expect(stepper.value()).toBe(5);
  });

  it('points to the message that explains the value', () => {
    create(0);
    fixture.componentRef.setInput('describedBy', 'water-error');
    fixture.detectChanges();

    expect(input().getAttribute('aria-describedby')).toBe('water-error');
  });

  it('keeps the − / + buttons out of the tab order', () => {
    create(1);

    buttons().forEach((button) => expect(button.tabIndex).toBe(-1));
  });
});

@Component({
  imports: [NumberStepper, ReactiveFormsModule],
  template: `<app-number-stepper [formControl]="control" />`,
})
class FormHost {
  readonly control = new FormControl<number | null>(3);
}

describe('NumberStepper in a form', () => {
  it('reads from and writes to the form control', () => {
    const fixture = TestBed.createComponent(FormHost);
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;

    expect(input.value).toBe('3');

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
    expect(fixture.componentInstance.control.value).toBe(4);

    fixture.componentInstance.control.disable();
    fixture.detectChanges();
    expect(input.disabled).toBe(true);
  });
});

@Component({
  imports: [NumberStepper],
  template: `<app-number-stepper [(value)]="value" />`,
})
class SignalHost {
  readonly value = signal<number | null>(1);
}

describe('NumberStepper with a signal', () => {
  it('follows outside changes to the value', () => {
    const fixture = TestBed.createComponent(SignalHost);
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;

    fixture.componentInstance.value.set(42);
    fixture.detectChanges();

    expect(input.value).toBe('42');
  });
});
