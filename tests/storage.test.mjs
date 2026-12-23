import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { modules } from './harness.mjs'

const { server, result: [{ readQuilt, saveQuilt, readMuted, saveMuted }] } = await modules(['Storage'])
after(() => server.close())
const store = new Map()
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }

test('the quilt and the sound setting are kept', () => {
  const quilt = { '1-1': { time: 41.5, stitches: 60, buttons: [true, false, true] } }
  saveQuilt(quilt); saveMuted(true); assert.deepEqual(readQuilt(), quilt); assert.equal(readMuted(), true)
})
test('bad saved data starts fresh, one square at a time', () => {
  for (const bad of ['', 'quilt', 'null', '4', '[]', '[{"time":3}]', '{"1-1":null}', '{"1-1":{"time":"fast"}}', '{"1-1":{"time":-2}}', '{"9-9":{"time":3}}']) { store.set('patch-dash:quilt', bad); assert.deepEqual(readQuilt(), {}, bad) }
  store.set('patch-dash:quilt', '{"1-1":{"time":30,"stitches":-4,"buttons":"all"},"1-2":7}'); assert.deepEqual(readQuilt(), { '1-1': { time: 30, stitches: 0, buttons: [false, false, false] } })
})
test('storage that is switched off is not an error', () => { globalThis.localStorage = { getItem() { throw new Error('off') }, setItem() { throw new Error('off') } }; saveQuilt({}); assert.deepEqual(readQuilt(), {}) })
