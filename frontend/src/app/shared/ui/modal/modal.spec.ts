import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Modal } from './modal';

describe('Modal', () => {
  let component: Modal;
  let fixture: ComponentFixture<Modal>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Modal],
    }).compileComponents();

    fixture = TestBed.createComponent(Modal);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('title', 'Test');
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

@Component({
  imports: [Modal],
  template: `<app-modal title="Profile picture" />`,
})
class StaticTitleHost {}

describe('Modal with a static title', () => {
  it('shows the title in the header without a native tooltip on the host', () => {
    const fixture = TestBed.createComponent(StaticTitleHost);
    fixture.detectChanges();
    const host = fixture.nativeElement.querySelector('app-modal') as HTMLElement;

    expect(host.hasAttribute('title')).toBe(false);
    expect(host.querySelector('.modal__title')?.textContent).toContain('Profile picture');
  });
});
