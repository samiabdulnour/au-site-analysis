// A Loriini lease, checked: who may read the server's copies from Loriini
// (src/dataApi.ts).
//
// Loriini, the Archicad tool that draws these sheets' styles into a project,
// keeps a lease from its licence service (licence.loriini.app): a few dozen
// bytes saying "licence 0042 is in force on this computer until 24 December",
// signed with the vendor's Ed25519 key. Loriini sends it as it keeps it,
//
//   Authorization: Loriini-Lease <the lease, base64url>
//
// and it is believed here exactly as Loriini believes it
// (sun_study/licence_lease.py in the loriini repository): the signature over
// "Loriini licence lease\0" and the payload, the format's version, the grant,
// and its days. Nothing else is asked of the licence service: a lease is its
// word already, and the service need not be up for a drawing to be read.
//
// The payload, big-endian:
//
//   version u8 · granted u8 · reason u8 · licence u32 · computer 16 bytes ·
//   given u16 · until u16 · paid to u16 · seats u16 · in use u16 ·
//   build (u8 length, ASCII) · notice (u16 length, UTF-8)
//
// then the 64-byte signature. Days are days after 1 January 2024. A lease is
// taken from the day before it was given to the day after its last, as UTC
// keeps them: a computer in the Americas is a day behind the service, and one
// in Sydney a day ahead of this server's clock in the small hours.
//
// LORIINI_LEASE_PUBLIC_KEY (64 hex digits) names another key, for tests.

import { createPublicKey, verify, type KeyObject } from 'node:crypto';

/** The public half of the key Loriini's leases are signed with (sun_study/licence_public_key.py). */
export const LORIINI_PUBLIC_KEY = '8e492b9f33f4c72b836e2dff7f08238b68d7b5564f35dd7ed80311081d2b48a8';

const DOMAIN = Buffer.from('Loriini licence lease\0', 'latin1');
const VERSION = 1;
const SIGNATURE = 64;
const HEAD = 33;
const EPOCH = Date.UTC(2024, 0, 1);
const DAY = 86_400_000;
/** An Ed25519 public key in SPKI's DER, less its 32 bytes. */
const SPKI_ED25519 = Buffer.from('302a300506032b6570032100', 'hex');

export interface Lease {
  /** The licence number, as Loriini shows it: four digits at least. */
  number: string;
  serial: number;
  given: string;
  until: string;
  /** The last day paid for; null for a licence not paid for by the period. */
  paidTo: string | null;
  seats: number;
  inUse: number;
  build: string;
}

export type LeaseCheck = { ok: true; lease: Lease } | { ok: false; why: string };

const keys = new Map<string, KeyObject>();
function keyOf(hex: string): KeyObject | null {
  if (!/^[0-9a-f]{64}$/i.test(hex)) return null;
  let k = keys.get(hex);
  if (!k) {
    k = createPublicKey({ key: Buffer.concat([SPKI_ED25519, Buffer.from(hex, 'hex')]), format: 'der', type: 'spki' });
    keys.set(hex, k);
  }
  return k;
}

const dayOf = (n: number) => new Date(EPOCH + n * DAY).toISOString().slice(0, 10);

/** The lease an Authorization header carries, or null when it carries none. */
export function leaseFromHeader(header: string | string[] | undefined): string | null {
  const h = Array.isArray(header) ? header[0] : header;
  const m = h?.match(/^\s*Loriini-Lease\s+(\S+)\s*$/i);
  return m ? m[1] : null;
}

/** Whether `text` is a lease Loriini's vendor signed, granted, and in force at `now`. */
export function checkLease(text: string, opts: { publicKeyHex?: string; now?: number } = {}): LeaseCheck {
  const key = keyOf(opts.publicKeyHex ?? (process.env.LORIINI_LEASE_PUBLIC_KEY?.trim() || LORIINI_PUBLIC_KEY));
  if (!key) return { ok: false, why: 'this server has no key to check a lease against' };
  // Buffer's base64url reader skips what is not base64 rather than refusing it: refused here first.
  if (text.length > 8000 || !/^[A-Za-z0-9_-]+={0,2}$/.test(text)) return { ok: false, why: 'the lease is damaged' };
  const body = Buffer.from(text, 'base64url');
  if (body.length < HEAD + 3 + SIGNATURE) return { ok: false, why: 'the lease is damaged' };
  const payload = body.subarray(0, body.length - SIGNATURE), signature = body.subarray(body.length - SIGNATURE);
  if (payload[0] !== VERSION) return { ok: false, why: 'the lease is in a format this server does not read' };
  if (!verify(null, Buffer.concat([DOMAIN, payload]), key, signature)) return { ok: false, why: 'the lease was not given by the licence service' };

  const granted = payload[1], serial = payload.readUInt32BE(3);
  const given = payload.readUInt16BE(23), until = payload.readUInt16BE(25), paidTo = payload.readUInt16BE(27);
  const seats = payload.readUInt16BE(29), inUse = payload.readUInt16BE(31);
  let at = HEAD;
  const buildLength = payload[at];
  const build = payload.subarray(at + 1, at + 1 + buildLength).toString('latin1');
  at += 1 + buildLength;
  if (at + 2 > payload.length) return { ok: false, why: 'the lease is damaged' };
  const noticeLength = payload.readUInt16BE(at);
  if (at + 2 + noticeLength !== payload.length) return { ok: false, why: 'the lease is damaged' };

  if (granted !== 1) return { ok: false, why: 'the lease is a refusal: the licence is not in force' };
  const today = Math.floor(((opts.now ?? Date.now()) - EPOCH) / DAY);
  if (today < given - 1) return { ok: false, why: `the lease was given on ${dayOf(given)}, after today` };
  if (today > until + 1) return { ok: false, why: `the lease ran out on ${dayOf(until)}` };
  return {
    ok: true,
    lease: {
      number: String(serial).padStart(4, '0'), serial, given: dayOf(given), until: dayOf(until),
      paidTo: paidTo === 0xffff ? null : dayOf(paidTo), seats, inUse, build,
    },
  };
}
