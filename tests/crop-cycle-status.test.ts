import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cropCycleStatus } from '../lib/crop-cycle-status'

const active = { startDate:'2026-01-01', plantingDate:'2026-01-10', targetDate:'2026-04-20', completedDate:null, status:'active' } as const

test('the badge maps valid upcoming dates, elapsed cycles and overdue cycles', () => {
  const planned = { ...active, status:'planned' as const, plantingDate:null }
  assert.equal(cropCycleStatus(planned,'2026-01-05').label,'Upcoming')
  assert.equal(cropCycleStatus(active,'2026-02-09').label,'Within estimated window')
  assert.equal(cropCycleStatus(active,'2026-04-20').label,'Within estimated window')
  assert.equal(cropCycleStatus(active,'2026-04-21').label,'Overdue')
})

test('terminal statuses take precedence even with missing dates or an expired estimate', () => {
  assert.equal(cropCycleStatus({ ...active, status:'completed' },'2026-05-02').label,'Completed')
  assert.equal(cropCycleStatus({ ...active, status:'completed', plantingDate:null, targetDate:null },'2026-05-02').label,'Completed')
  assert.equal(cropCycleStatus({ ...active, status:'cancelled' },'2026-05-02').label,'Cancelled')
})

test('insufficient dates fall back to lifecycle instead of asserting an estimate or plan', () => {
  assert.equal(cropCycleStatus({ ...active, plantingDate:null },'2026-03-02').label,'Active')
  assert.equal(cropCycleStatus({ ...active, targetDate:null },'2026-03-02').label,'Active')
  assert.equal(cropCycleStatus({ ...active, status:'planned', plantingDate:null,targetDate:null },'2026-03-02').label,'Dates needed')
})
