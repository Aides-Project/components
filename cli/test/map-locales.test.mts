import {test} from 'node:test'
import assert from 'node:assert/strict'
import {demo} from '../../conformance/controls/demo.mts'
import {pack,unzip} from '../lib/archive.mts'
import {validate} from '../lib/validator.mts'

test('Only the map View uses its argument-free labels. Consent and approvals stay host-owned.',()=>{
  const keys='search geocode query from to walking driving route latitude longitude select center choose clear'
    .split(' ').map(key=>'ui.maps.'+key)
  const reserved=['ui.maps.approval','ui.maps.locate','ui.maps.open']
  function check(type:'map'|'plot',bad?:string) {
    const files=demo(type)
    const path='locales/en.json'
    const dict=JSON.parse(files.get(path)!.toString())
    for(const key of [...keys,...reserved]) dict[key]=key===bad?'{value}':'Text'
    files.set(path,Buffer.from(JSON.stringify(dict)))
    return validate(unzip(pack(files))).locales!.unused.filter(k=>k.startsWith('ui.maps.'))
  }
  assert.deepEqual(check('map'),reserved)
  assert.deepEqual(check('plot'),[...keys,...reserved].sort())
  for(const k of keys) assert.throws(()=>check('map',k),{code:'localization'})
  for(const k of reserved) assert.deepEqual(check('map',k),reserved)
})
