import { TestBed } from '@angular/core/testing';
import { SwUpdate, UnrecoverableStateEvent } from '@angular/service-worker';
import { Subject } from 'rxjs';

import { PAGE_RELOAD, SwRecoveryService } from './sw-recovery.service';

describe('SwRecoveryService', () => {
  let unrecoverable: Subject<UnrecoverableStateEvent>;
  let reload: ReturnType<typeof vi.fn>;

  function setup(isEnabled: boolean): void {
    unrecoverable = new Subject<UnrecoverableStateEvent>();
    reload = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        { provide: SwUpdate, useValue: { isEnabled, unrecoverable } },
        { provide: PAGE_RELOAD, useValue: reload },
      ],
    });
    TestBed.inject(SwRecoveryService);
  }

  it('reloads the page once when the service worker is unrecoverable', () => {
    setup(true);

    unrecoverable.next({ type: 'UNRECOVERABLE_STATE', reason: 'cache evicted' });

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the service worker is disabled', () => {
    setup(false);

    unrecoverable.next({ type: 'UNRECOVERABLE_STATE', reason: 'cache evicted' });

    expect(reload).not.toHaveBeenCalled();
    expect(unrecoverable.observed).toBe(false);
  });
});
