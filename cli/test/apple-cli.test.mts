import assert from 'node:assert/strict'
import {test} from 'node:test'
import {supportsAppleVersion} from '../lib/fields.mts'

test('Apple descriptors require the stable host floor, independently of capability negotiation',()=>{
  for(const version of ['0.7.99','0.8.0','0.8.0+build.1','0.8.1-rc.1','0.8.1-beta+build.2'])
    assert.equal(supportsAppleVersion(version),false,version)
  for(const version of ['0.8.1','0.8.1+build.1','0.8.2-beta.1','0.8.10','0.10.0','1.0.0'])
    assert.equal(supportsAppleVersion(version),true,version)
})
