import { detectIos, resolveDeviceStatus } from './push-platform';

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const MAC_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15';
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';

describe('detectIos', () => {
  it('detects an iPhone', () => {
    expect(detectIos(IPHONE_UA, 'iPhone', 5)).toBe(true);
  });

  it('detects iPadOS, which reports itself as a Mac with touch', () => {
    expect(detectIos(MAC_UA, 'MacIntel', 5)).toBe(true);
  });

  it('does not treat a Mac without touch as iOS', () => {
    expect(detectIos(MAC_UA, 'MacIntel', 0)).toBe(false);
  });

  it('does not treat Android as iOS', () => {
    expect(detectIos(ANDROID_UA, 'Linux armv81', 5)).toBe(false);
  });
});

describe('resolveDeviceStatus', () => {
  const desktop = { isBrowser: true, hasPushApi: true, isIos: false, isStandalone: false };
  const subscription = {} as PushSubscription;

  it('is ios-install when iOS and not installed', () => {
    expect(
      resolveDeviceStatus({
        swEnabled: true,
        platform: { ...desktop, isIos: true, hasPushApi: false },
        permission: 'default',
        subscription: null,
      }),
    ).toBe('ios-install');
  });

  it('is not ios-install once installed on iOS', () => {
    expect(
      resolveDeviceStatus({
        swEnabled: true,
        platform: { ...desktop, isIos: true, isStandalone: true },
        permission: 'default',
        subscription: null,
      }),
    ).toBe('available');
  });

  it('is unsupported when the service worker is off', () => {
    expect(
      resolveDeviceStatus({
        swEnabled: false,
        platform: desktop,
        permission: 'granted',
        subscription: null,
      }),
    ).toBe('unsupported');
  });

  it('is unsupported without the Push API', () => {
    expect(
      resolveDeviceStatus({
        swEnabled: true,
        platform: { ...desktop, hasPushApi: false },
        permission: 'default',
        subscription: null,
      }),
    ).toBe('unsupported');
  });

  it('is unsupported on the server', () => {
    expect(
      resolveDeviceStatus({
        swEnabled: false,
        platform: { isBrowser: false, hasPushApi: false, isIos: false, isStandalone: false },
        permission: 'default',
        subscription: undefined,
      }),
    ).toBe('unsupported');
  });

  it('is denied when permission is denied', () => {
    expect(
      resolveDeviceStatus({
        swEnabled: true,
        platform: desktop,
        permission: 'denied',
        subscription: undefined,
      }),
    ).toBe('denied');
  });

  it('is checking while the subscription is unknown', () => {
    expect(
      resolveDeviceStatus({
        swEnabled: true,
        platform: desktop,
        permission: 'granted',
        subscription: undefined,
      }),
    ).toBe('checking');
  });

  it('is enabled when granted and subscribed', () => {
    expect(
      resolveDeviceStatus({ swEnabled: true, platform: desktop, permission: 'granted', subscription }),
    ).toBe('enabled');
  });

  it('is available when granted but not subscribed', () => {
    expect(
      resolveDeviceStatus({
        swEnabled: true,
        platform: desktop,
        permission: 'granted',
        subscription: null,
      }),
    ).toBe('available');
  });

  it('is available when permission is default', () => {
    expect(
      resolveDeviceStatus({
        swEnabled: true,
        platform: desktop,
        permission: 'default',
        subscription: null,
      }),
    ).toBe('available');
  });
});
