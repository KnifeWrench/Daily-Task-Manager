import test from 'node:test'
import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { createGroupServer, EMPLOYEE_ID_PATTERN } from '../server/ad-groups.mjs'

test('ad helper validates employee IDs and returns query results', async () => {
  const calls: unknown[][] = []
  const server = createGroupServer(async (...args: unknown[]) => { calls.push(args); return { found: true, groups: [] } })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/ad-groups`
  try {
    assert.equal((await fetch(`${base}?employeeId=${encodeURIComponent("1' -or 1 -eq 1")}`)).status, 400)
    assert.equal(calls.length, 0)
    const ok = await fetch(`${base}?employeeId=E123&nested=1`)
    assert.equal(ok.status, 200)
    assert.deepEqual(calls[0], ['E123', true])
  } finally { server.close() }
  assert.ok(EMPLOYEE_ID_PATTERN.test('E-123.4'))
})
