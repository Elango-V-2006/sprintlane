import test from 'node:test'
import assert from 'node:assert/strict'
import {demo,stages,priorities,date} from '../app/model.ts'
test('samples stay isolated and have valid references',()=>{
const a=demo(),b=demo()
assert.notEqual(a.tasks,b.tasks)
for(const t of a.tasks){
assert.ok(stages[t.stage])
assert.ok(priorities.includes(t.priority))
assert.ok(!t.cycle||a.cycles.some(c=>c.id===t.cycle))
assert.ok(a.people.some(p=>p.uid===t.person))
}
assert.equal(new Set(a.tasks.map(t=>t.id)).size,a.tasks.length)
})
test('local calendar dates are ordered',()=>{assert.ok(date(-1)<date()&&date()<date(1))})
