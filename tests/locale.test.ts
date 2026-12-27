import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  resolveLocale,
  preferredLocale,
  localURL,
  savedLocale,
  supportedLocale,
} from '../shared/locale.ts'
import { returnPathAfterLogin } from '../shared/auth.ts'
import { resolvePage } from '../server/html.ts'

test('Explicit links, saved selections and device languages have predictable priority', () => {
  const cookie = 'theme=dark; wp_lang=pt; another=value'
  assert.equal(resolveLocale('FR-ca', cookie, 'it'), 'fr')
  assert.equal(resolveLocale(null, cookie, 'it'), 'pt')
  assert.equal(resolveLocale('xx', 'wp_lang=nope', 'it-CH'), 'it')
  assert.equal(savedLocale('not_wp_lang=fr'), undefined)
  assert.equal(resolveLocale([], 'wp_lang=constructor', 'ja-JP,ko'), 'en')
  assert.equal(resolveLocale(undefined), 'en')
  assert.equal(supportedLocale('fr-'), undefined)
  assert.equal(supportedLocale('english'), undefined)
})

test('Browser priorities handle regional variants, unsupported languages, weights and exclusions', () => {
  assert.equal(preferredLocale('zh-Hant, fr-CA;q=0.7, es-MX;q=0.9'), 'es')
  assert.equal(preferredLocale('PT-br,de;q=1'), 'pt')
  assert.equal(preferredLocale('ja, it-IT, de'), 'it')
  assert.equal(preferredLocale('fr;q=0, it;q=1.5, de-AT;q=0.3'), 'de')
  assert.equal(preferredLocale('en;q=0, *;q=0.8, de;q=1'), 'de')
  assert.notEqual(preferredLocale('en;q=0, *'), 'en')
  assert.equal(preferredLocale('fr;q=0, *'), 'en')
  assert.equal(preferredLocale(), 'en')
})

test('Direct page loads default to English and localized URLs preserve filters and fragments', async () => {
  assert.equal(
    (await resolvePage('/install', 'https://example.com', new URLSearchParams())).locale,
    'en',
  )
  assert.equal(localURL('/title/t?season=4#grid', 'fr'), '/title/t?season=4&lang=fr#grid')
  assert.equal(localURL('/?lang=fr&lang=en#grid', 'it'), '/?lang=it#grid')
  assert.equal(returnPathAfterLogin('/install?code=x'), '/install')
  assert.equal(returnPathAfterLogin('/install?lang=fr&code=x'), '/install?lang=fr')
  assert.equal(localURL('//example.com/', 'fr'), '//example.com/')
})
