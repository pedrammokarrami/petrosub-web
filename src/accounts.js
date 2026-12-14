/**
 * Connected accounts: what each service really offers a third-party app.
 *
 * Nothing here signs anyone in and nothing stores a password or a token. The
 * table is the audit of each service's public developer documentation, so the UI
 * can show a capability as available, approval-gated or unsupported instead of
 * drawing a button that cannot work.
 *
 * signIn:  'oauth' | 'openid' | 'apple' | 'local' | 'none' | 'partner'
 * store:   what a connection keeps on this device — never a credential
 */

export const SERVICES = [
  {
    id: 'psn',
    label: 'PlayStation Network',
    signIn: 'partner',
    identity: true,
    library: false,
    remotePlay: false,
    voice: false,
    review: 'Sony grants PSN sign-in to partners only; there is no public client for an app like this.',
    store: 'nothing'
  },
  {
    id: 'xbox',
    label: 'Xbox / Microsoft',
    signIn: 'oauth',
    identity: true,
    library: false,
    remotePlay: false,
    voice: false,
    review: 'Microsoft identity signs a user in; it exposes no other console’s stream or party audio.',
    store: 'account id only'
  },
  {
    id: 'steam',
    label: 'Steam',
    signIn: 'openid',
    identity: true,
    library: false,
    remotePlay: false,
    voice: false,
    review: 'Steam OpenID returns a profile id; the library and Remote Play Together need a running client.',
    store: 'account id only'
  },
  {
    id: 'discord',
    label: 'Discord',
    signIn: 'oauth',
    identity: true,
    library: false,
    remotePlay: false,
    voice: 'bot',
    review: 'OAuth gives identity and guilds, never a voice channel; only a bot can join and receive audio.',
    store: 'account id only'
  },
  {
    id: 'google',
    label: 'Google',
    signIn: 'oauth',
    identity: true,
    library: false,
    remotePlay: false,
    voice: false,
    review: 'Google sign-in returns a profile; it gives no console or game stream.',
    store: 'account id only'
  },
  {
    id: 'apple',
    label: 'Apple',
    signIn: 'apple',
    identity: true,
    library: false,
    remotePlay: false,
    voice: false,
    review: 'Sign in with Apple returns a profile; it gives no console or game stream.',
    store: 'account id only'
  },
  {
    id: 'ugt',
    label: 'UGT account (this device)',
    signIn: 'local',
    identity: true,
    library: false,
    remotePlay: false,
    voice: false,
    review: 'A local id on this device, so two displays can pair without any account.',
    store: 'device id only'
  }
];

/** A connection is signed in, gated behind approval, or impossible. */
export function signInStatus(service) {
  if (service.signIn === 'local') return 'available';
  if (service.signIn === 'partner') return 'needs-approval';
  if (service.signIn === 'none') return 'unsupported';
  return 'available';
}

/** Voice is the only capability a bot could add, and it needs a server. */
export function voiceStatus(service) {
  if (service.voice === 'bot') return 'needs-approval';
  return service.voice ? 'available' : 'unsupported';
}

/** The rows the panel renders: status per capability, and what is stored. */
export function describeAccounts() {
  return SERVICES.map((service) => ({
    id: service.id,
    label: service.label,
    signIn: service.signIn,
    status: signInStatus(service),
    library: service.library ? 'available' : 'unsupported',
    remotePlay: service.remotePlay ? 'available' : 'unsupported',
    voice: voiceStatus(service),
    store: service.store,
    detail: service.review
  }));
}

/** What a connection is allowed to keep: this list, and nothing else. */
export function tokenPolicy() {
  return {
    stores: ['account id', 'device id'],
    neverStores: ['password', 'access token', 'refresh token', 'console pairing code']
  };
}
