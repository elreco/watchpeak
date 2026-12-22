import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import test from 'node:test'
import { prepareApple, type AppleAuth } from '../src/apple.ts'

const client = 'com.example.watch.service'
const origin = 'https://www.example.org'
type Params = Parameters<AppleAuth['init']>[0]

test('Apple JS passe uniquement le jeton et le nonce de cette tentative à Supabase', async () => {
  const requests: Params[] = []
  const sdk: AppleAuth = {
    init: (params) => requests.push(params),
    signIn: async () => ({ authorization: { state: requests.at(-1)?.state, id_token: 'sample' } }),
  }
  const login = await prepareApple(sdk, client, origin)
  assert.equal(requests.length, 0)
  const result = await login()
  const request = requests[0]
  assert.equal(request.clientId, client)
  assert.equal(request.redirectURI, origin + '/auth/callback')
  assert.equal(request.scope, 'email')
  assert.equal(request.usePopup, true)
  assert.equal(result.provider, 'apple')
  assert.equal(result.token, 'sample')
  assert.equal(request.nonce, createHash('sha256').update(result.nonce).digest('hex'))
  await assert.rejects(login(), /already attempted/)
  const retry = await prepareApple(sdk, client, origin)
  await retry()
  assert.notEqual(requests[1].state, request.state)
  assert.notEqual(requests[1].nonce, request.nonce)
})

test('Une réponse Apple incomplète ou liée à une autre tentative est rejetée', async () => {
  let state = ''
  const sdk: AppleAuth = {
    init: (params) => {
      state = params.state
    },
    signIn: async () => ({ authorization: { state: 'foreign', id_token: 'sample' } }),
  }
  await assert.rejects((await prepareApple(sdk, client, origin))(), /Invalid Apple response/)
  sdk.signIn = async () => ({ authorization: { state } })
  await assert.rejects((await prepareApple(sdk, client, origin))(), /Invalid Apple response/)
  await assert.rejects(prepareApple(sdk, client, 'http://example.org'))
  await assert.rejects(prepareApple(sdk, client, origin + '/unexpected'))
})
