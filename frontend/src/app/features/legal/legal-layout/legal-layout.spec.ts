import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { LegalLayout } from './legal-layout';

describe('LegalLayout', () => {
  let component: LegalLayout;
  let fixture: ComponentFixture<LegalLayout>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LegalLayout],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(LegalLayout);
    fixture.componentRef.setInput('heading', 'Privacy Policy');
    fixture.componentRef.setInput('lastUpdated', 'December 4, 2026');
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('ends with the shared site footer', () => {
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('article app-site-footer'),
    ).toBeTruthy();
  });
});
