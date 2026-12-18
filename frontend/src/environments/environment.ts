// Prerendering runs this file in Node, where there is no window; fall back to localhost there.
const host = typeof window === 'undefined' ? 'localhost' : window.location.hostname;

export const environment = {
  production: false,
  // Same host the page was opened from, so it works on localhost and from a phone on the LAN.
  apiUrl: `http://${host}:8000/api/v1`,
  // Web Push public key (VAPID); must match VAPID_PUBLIC_KEY on the backend.
  vapidPublicKey: 'BMwHQIgPPSuT1pFPazKWeAwZHph5l7466hJMZGbuEeeeZWo6x7DWQnXpYP2Yb_rNaUrzQnxseq3qprdUTmTDBm4',
};
