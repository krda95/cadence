import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';

import { AuthService } from '@core/services/auth.service';
import { environment } from '../../../../environments/environment';
import { DeleteAccount } from './delete-account';

describe('DeleteAccount', () => {
  let fixture: ComponentFixture<DeleteAccount>;
  let component: DeleteAccount;
  let http: HttpTestingController;
  let navigate: ReturnType<typeof vi.fn>;

  const url = `${environment.apiUrl}/auth/account`;

  async function create(hasPassword: boolean): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [DeleteAccount],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true) as never;

    fixture = TestBed.createComponent(DeleteAccount);
    // The component requires this input; set it before the first render.
    fixture.componentRef.setInput('hasPassword', hasPassword);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function type(value: string): void {
    component.form.controls.secret.setValue(value);
  }

  afterEach(() => http.verify());

  it('starts collapsed', async () => {
    await create(true);

    expect(component.isOpen()).toBe(false);
  });

  it('asks an account with a password for that password', async () => {
    await create(true);
    component.open();

    expect(component.canDelete()).toBe(false);
    type('secret');
    expect(component.canDelete()).toBe(true);
  });

  it('asks a Google-only account to type DELETE exactly', async () => {
    await create(false);
    component.open();

    type('delete');
    expect(component.canDelete()).toBe(false);
    type('DELETE');
    expect(component.canDelete()).toBe(true);
  });

  it('tells a Google-only account what is wrong with the typed word', async () => {
    vi.useFakeTimers();
    await create(false);
    component.open();

    const field = (fixture.nativeElement as HTMLElement).querySelector('input')!;
    field.value = 'delet';
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new Event('blur'));
    vi.advanceTimersByTime(250);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Type DELETE in capital letters.',
    );
    vi.useRealTimers();
  });

  it('never flags a password, whatever is typed', async () => {
    await create(true);
    component.open();

    type('anything');

    expect(component.form.controls.secret.errors).toBeNull();
  });

  it('sends the password, signs out and returns to sign-in', async () => {
    await create(true);
    const logout = vi.spyOn(TestBed.inject(AuthService), 'signOut');
    component.open();
    type('secret');

    component.submit();

    const request = http.expectOne(url);
    expect(request.request.method).toBe('DELETE');
    expect(request.request.body).toEqual({ password: 'secret' });
    request.flush(null, { status: 204, statusText: 'No Content' });

    expect(logout).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/login'], {
      replaceUrl: true,
      state: { accountDeleted: true },
    });
  });

  it('sends the typed confirmation for a Google-only account', async () => {
    await create(false);
    component.open();
    type('DELETE');

    component.submit();

    expect(http.expectOne(url).request.body).toEqual({ confirmation: 'DELETE' });
  });

  it('keeps the account and the form when the password is wrong', async () => {
    await create(true);
    const logout = vi.spyOn(TestBed.inject(AuthService), 'signOut');
    component.open();
    type('nope');

    component.submit();
    http
      .expectOne(url)
      .flush({ detail: 'Password is incorrect' }, { status: 400, statusText: 'Bad Request' });

    expect(logout).not.toHaveBeenCalled();
    expect(component.isOpen()).toBe(true);
    expect(component.errorMessage()).toBe('Your password is incorrect.');
  });

  it('says the account is untouched when the server fails, so retrying is safe', async () => {
    await create(true);
    component.open();
    type('secret');

    component.submit();
    http.expectOne(url).flush(null, { status: 502, statusText: 'Bad Gateway' });

    expect(component.errorMessage()?.toLocaleLowerCase()).contains('try again');
  });

  it('forgets what was typed when collapsed', async () => {
    await create(true);
    component.open();
    type('secret');

    component.close();

    expect(component.form.getRawValue().secret).toBe('');
  });
});
