// Prerendering runs this file in Node, where there is no window; fall back to localhost there.
const host = typeof window === 'undefined' ? 'localhost' : window.location.hostname;

export const environment = {
  production: false,
  // Same host the page was opened from, so it works on localhost and from a phone on the LAN.
  apiUrl: `http://${host}:8000/api/v1`,
};
