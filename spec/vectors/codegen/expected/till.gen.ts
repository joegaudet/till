// Do not edit. Source: till.yml. Written by `till gen`.
import { Enum } from '@real-enums/core'
import {
  bool,
  defineManifest,
  int,
  json,
  number,
  publicKey,
  secret,
  server,
  string,
  url,
} from '@till-ts/core'

export class CheckoutMode extends Enum {
  static Hosted = CheckoutMode.of('hosted')
  static Embedded = CheckoutMode.of('embedded')
}

export const manifest = defineManifest({
  /** The primary PostgreSQL database. */
  DATABASE_URL: secret(url),
  STRIPE_SECRET_KEY: secret(string),
  STRIPE_PUBLISHABLE_KEY: publicKey(string),
  CHECKOUT_MODE: publicKey(CheckoutMode, 'hosted'),
  WEB_CONCURRENCY: server(int, 2),
  SAMPLE_RATE: publicKey(number, 0.25),
  MAINTENANCE: server(bool, false),
  FEATURE_LIMITS: server(json, { uploads: 10 }),
  SENTRY_DSN: publicKey(url, undefined, { optional: true }),
})
