import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {notification} from '../../registry/generate.mts'
import {notifyWebsite} from '../../registry/website-notification.mts'

const env = {
  GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:'Aides-Project/components',GITHUB_REPOSITORY_ID:'1497383246',
  GITHUB_REPOSITORY_OWNER_ID:'368857922',GITHUB_REF:'refs/heads/main',GITHUB_REF_PROTECTED:'true',
  GITHUB_SHA:'a'.repeat(40),GITHUB_EVENT_NAME:'schedule',WEBSITE_DISPATCH_TOKEN:'dispatch'
}

test('Each changed channel can signal a public read-back, preferring v2',async()=>{
  const first = {schemaVersion:1 as const,changed:true,revision:12,digest:'abc',expiresAt:'abc'}
  const second = {...first,schemaVersion:2 as const,revision:34}
  for (const changed of [true,false]) {
    const event = notification([first,{...second,changed}])!
    const client_payload = changed ? {schemaVersion:2,revision:34} : {revision:12}
    const extra = {...event,client_payload:{...client_payload,url:'ignore'}}
    await notifyWebsite({...env,REGISTRY_NOTIFICATION:JSON.stringify(extra)},async(url,init)=>{
      assert.equal(url,'https://api.github.com/repos/Aides-Project/website/dispatches')
      assert.equal(init!.redirect,'error')
      assert.equal(init!.method,'POST')
      assert.equal(new Headers(init!.headers).get('Authorization'),'Bearer dispatch')
      assert.deepEqual(JSON.parse(String(init!.body)),{event_type:'registry-published',client_payload})
      return new Response(null,{status:204})
    })
  }
  assert.equal(notification([{...first,changed:false},{...second,changed:false}]),undefined)
})

test('No dispatch from malformed signals, forks or missing credentials. HTTP errors are visible.',async()=>{
  const signal = {...env,REGISTRY_NOTIFICATION:'{"event_type":"registry-published","client_payload":{"revision":12}}'}
  const never = async()=>{throw Error('attempted a network call')}
  await notifyWebsite({...signal,WEBSITE_DISPATCH_TOKEN:''},never)
  await assert.rejects(notifyWebsite({...signal,GITHUB_REPOSITORY_ID:'0'},never),/protected main/)
  await assert.rejects(notifyWebsite({...signal,REGISTRY_NOTIFICATION:'{}'},never),/Invalid registry/)
  await assert.rejects(notifyWebsite(signal,async()=>new Response(null,{status:403})),/403/)
})

test('Website and receipt steps after successful publication cannot block the signer',()=>{
  const workflow = readFileSync(new URL('../../.github/workflows/registry.yml',import.meta.url),'utf8')
  const [publisher,followups] = workflow.split('run: node registry/generate.mts --publish')
  assert.doesNotMatch(publisher,/WEBSITE_DISPATCH_TOKEN|SHOWCASE_/)
  assert.doesNotMatch(followups,/REGISTRY_ED25519_PRIVATE_KEY|R2_|SHOWCASE_|GH_TOKEN/)
  assert.match(followups,/if: steps.publish.outcome == 'success' && steps.publish.outputs.notification != ''/)
  assert.match(followups,/node registry\/website-notification.mts/)
  assert.match(followups,/node registry\/publications.mts --receipts/)
  assert.equal(followups.match(/continue-on-error: true/g)?.length,4)
  for (const channel of [1,2]) {
    assert.ok(followups.includes('name: Public registry ${{ needs.receipts.outputs.proofV'+channel+' }}'))
  }
})
