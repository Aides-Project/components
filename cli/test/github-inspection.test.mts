import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mockGitHubInspection,mockHost} from '../../sdk/testing/index.mts'
import {githubReadCodes} from '../../sdk/testing/github.mts'
import fixture from '../../conformance/github/inspection.json' with {type:'json'}
import preview from '../../conformance/github/preview.json' with {type:'json'}
import type {GitHubInspectionInput} from '../../sdk/typescript/index.d.ts'

const parent=fixture.input as GitHubInspectionInput
const {resource,number,sha}=parent
const checks={resource,sha,page:1,per_page:10}
const comments={resource,number,page:1,per_page:20}
const emptyChecks={data:{check_runs:[],total_count:0}}
const emptyComments={items:[]}

test('Synthetic Checks failure leaves comments readable and comment text literal',()=>{
  const host=mockGitHubInspection(parent,fixture)
  const result=host.run((_,{operations})=>{
    assert.throws(()=>operations.read('checks',checks),{code:preview.githubPreview.inspect.checksStatus})
    return operations.read('comments',comments)
  })
  assert.equal(result.items[0].body,preview.githubPreview.inspect.items[1].detail)
  assert.deepEqual(host.calls,[{id:'comments',input:comments}])
  assert.throws(()=>host.run(()=>true),/denied/)
})

test('Unavailable branches never dispatch, revocation cancels even when caught',()=>{
  assert.throws(()=>mockGitHubInspection(parent,{}).run(()=>true),/denied/)
  const host=mockGitHubInspection(parent,{checks:[emptyChecks]})
  host.run((_,{operations})=>{
    assert.throws(()=>operations.read('comments',comments),{code:'denied'})
    assert.deepEqual(operations.read('checks',checks),emptyChecks)
  })
  assert.deepEqual(host.calls,[{id:'checks',input:checks}])
  let active=true
  const revoked=mockGitHubInspection(parent,{active:()=>active,checks:[emptyChecks],comments:[emptyComments]})
  assert.throws(()=>revoked.run((_,{operations})=>{
    operations.read('checks',checks)
    active=false
    assert.throws(()=>operations.read('comments',comments),/denied/)
    active=true
    return 'partial'
  }),/denied/)
  assert.equal(revoked.calls.length,1)
  const generic=mockHost({reads:['checks'],handlers:{checks:()=>emptyChecks},allowed:()=>false})
  assert.throws(()=>generic.sdk.operations.read('checks',checks),error=>error instanceof Error&&!('code' in error))
})

test('Only controlled codes cross the mock boundary, never response fields',()=>{
  assert.deepEqual([...githubReadCodes].sort(),['denied','expired','failed','limit','missing','patChecks','unavailable'])
  for(const code of githubReadCodes) {
    const host=mockGitHubInspection(parent,{checks:[code],comments:[{items:[],code:'failed'} as typeof emptyComments]})
    host.run((_,{operations})=>{
      assert.throws(()=>operations.read('checks',checks),error=>error instanceof Error &&
        error.message==='' && Object.getOwnPropertyDescriptor(error,'code')?.writable===false &&
        Object.keys(error).join()==='code' && 'code' in error && error.code===code)
      assert.deepEqual(operations.read('comments',comments),{items:[],code:'failed'})
    })
  }
  for (const value of ['patChecks','conflict','unknown',{code:'failed',message:'private'}]) {
    const host=mockGitHubInspection(parent,{comments:[value as never]})
    assert.throws(()=>host.run((_,{operations})=>operations.read('comments',comments)),/^Error: fixture$/)
  }
})

test('A failed projected response and a provider denial preserve the other branch',()=>{
  const host=mockGitHubInspection(parent,{pat:true,checks:['denied'],comments:[{items:[null] as never}]})
  host.run((_,{operations})=>{
    assert.throws(()=>operations.read('checks',checks),{code:'patChecks'})
    assert.throws(()=>operations.read('comments',comments),{code:'failed'})
  })
  assert.equal(host.calls.length,2)
})

test('Parent selection, branch shape and eight-request ceiling are mandatory',()=>{
  for(const args of [{...checks,sha:'b'.repeat(40)},{...checks,resource:'other/demo'},{...checks,page:4},
    {...checks,page:0},{...checks,per_page:11},{...checks,number}]) {
    const host=mockGitHubInspection(parent,{checks:[emptyChecks]})
    assert.throws(()=>host.run((_,{operations})=>{
      assert.throws(()=>operations.read('checks',args),/input/)
      return 'partial'
    }),/denied/)
    assert.deepEqual(host.calls,[])
  }
  for(const args of [{...comments,number:18},{...comments,page:6},{...comments,per_page:21}])
    assert.throws(()=>mockGitHubInspection(parent,{comments:[emptyComments]}).run(
      (_,{operations})=>operations.read('comments',args)),/input/)
  const pages={checks:Array(3).fill(emptyChecks),comments:Array(5).fill(emptyComments)}
  const host=mockGitHubInspection(parent,pages)
  assert.throws(()=>host.run((_,{operations})=>{
    for(let page=1;page<=3;page++) operations.read('checks',{...checks,page})
    for(let page=1;page<=5;page++) operations.read('comments',{...comments,page})
    operations.read('checks',checks)
  }),/budget/)
  assert.equal(host.calls.length,8)
})
