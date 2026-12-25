import test from 'node:test'
import assert from 'node:assert/strict'
import {options,reconcile} from '../../registry/showcase.mts'
import {ownerID} from '../../registry/verify.mts'

const demo = {id:'demo',ownerID,repositoryID:33,repository:'Aides-Project/comp-demo',
  name:'Demo',version:'1.2.0',minAidesVersion:'0.8.0',commit:'a'.repeat(64),digest:'b'.repeat(64),current:true}
const old = {...demo,version:'1.1.0',current:false,commit:'2'.repeat(40),digest:'3'.repeat(64)}
const next = {...demo,id:'notes',repositoryID:34,repository:'Aides-Project/comp-notes'}
const apply = options(['--apply'])
const dry = options([])
function fixture() {
  const writes = [], checks = [], latest = new Map(), records = []
  const api = {
    async verifyTag(e) { checks.push(e.commit) },
    async protectedTag() {},
    async changelog() {
      return '## 1.3.0\n\n- Future\n\n## 1.2.0 (Unreleased)\n\n### Upgrade\n\nReview [grants](docs/grants.md).\n\n## 1.1.0\n\n- Older'
    },
    async releases(e) { return structuredClone(records.filter(r=>r.repo === e.repositoryID)) },
    async latest(e) { return latest.get(e.repositoryID) },
    async create(e,value) {
      writes.push(value)
      const release = {id:records.length+1,repo:e.repositoryID,...value,author:{type:'Bot'},draft:false,prerelease:false,
        html_url:'https://github.com/'+e.repository+'/releases/tag/v'+e.version,assets:[]}
      records.push(release)
      if (value.make_latest === 'true') latest.set(e.repositoryID,release)
    },
    async update(e,id,value) {
      writes.push(value)
      const record = records.find(r=>r.id === id)
      if (value.body) record.body = value.body
      if (value.make_latest === 'true') latest.set(e.repositoryID,record)
      else if (latest.get(e.repositoryID)?.id === id) latest.delete(e.repositoryID)
    }
  }
  return {api,writes,records,checks,latest}
}

test('default preview, limits and explicit version do not manufacture a publication',async()=>{
  const {api,writes} = fixture()
  for (const args of [['--limit','0'],['--version','1.2.0'],['--apply','false'],['--component','../demo']])
    assert.throws(()=>options(args))
  assert.deepEqual(await reconcile([],api,apply),{rows:[],problems:[]})
  const {rows} = await reconcile([demo,old],api,options(['--limit','1']))
  assert.deepEqual(rows.map(r=>[r.tag,r.status,r.makeLatest]),[['v1.1.0','planned',false],['v1.2.0','deferred',true]])
  const pending = await reconcile([demo,old],api,options(['--component','pending','--apply']))
  assert.equal(pending.problems.length,1)
  assert.equal(writes.length,0)
})

test('first publication, cross-channel replay, renewal and old backfill preserve latest',async()=>{
  const {api,writes,checks,records,latest} = fixture()
  const result = await reconcile([demo,demo],api,apply)
  assert.deepEqual(result.problems,[])
  assert.equal(result.rows.length,1)
  assert.equal(writes.length,1)
  assert.deepEqual(checks,[demo.commit,demo.commit,demo.commit])
  const {body,name,tag_name,target_commitish,make_latest} = writes[0]
  assert.deepEqual([name,tag_name,target_commitish,make_latest],['Demo v1.2.0','v1.2.0',demo.commit,'true'])
  for (const part of [demo.digest,demo.commit,'### Upgrade','Requires Aides 0.8.0','https://aides.dev/marketplace/demo',
    'https://github.com/'+demo.repository+'/blob/'+demo.commit+'/docs/grants.md']) assert.ok(body.includes(part))
  assert.doesNotMatch(body,/Future|Older|Unreleased|\.zip/)
  const retry = await reconcile([demo,old,demo],api,apply)
  assert.deepEqual(retry.rows.map(r=>r.action),['create','unchanged'])
  assert.equal(writes[1].make_latest,'false')
  assert.equal(latest.get(demo.repositoryID).id,records[0].id)
  assert.equal((await reconcile([demo,old],api,apply)).problems.length,0)
  assert.equal(writes.length,2)
  latest.clear()
  assert.equal((await reconcile([demo],api,apply)).rows[0].action,'promote')
  assert.equal(writes.length,3)
  assert.equal(records.length,2)
})

test('withdrawal retains hand-written additions, never recreates, restores or uses the source',async()=>{
  const {api,writes,records} = fixture()
  await reconcile([demo],api,apply)
  records[0].body = 'Human preface\n' + records[0].body + '\nCorrections'
  const revoked = {...demo,withdrawn:true,paused:true,current:false}
  api.changelog = async()=>{throw new Error('offline')}
  const report = await reconcile([revoked,{...old,withdrawn:true},{...next,paused:true}],api,apply)
  assert.deepEqual(report.problems,[])
  assert.deepEqual(report.rows.map(r=>r.action),['skip','withdraw','skip'])
  assert.match(records[0].body,/^Human preface[\s\S]*Withdrawn[\s\S]*Corrections$/)
  assert.doesNotMatch(records[0].body,/aides.dev\/marketplace/)
  assert.equal((await reconcile([revoked],api,apply)).rows[0].action,'unchanged')
  assert.equal(writes.length,2)
  assert.equal(writes[1].make_latest,'false')
})

test('never overwrite drafts, prereleases, humans, edited notes, assets, moved commits or changed digests',async()=>{
  for (const patch of [{draft:true},{prerelease:true},{author:{type:'User'}},{assets:[{name:'package.zip'}]},
    {target_commitish:'a'.repeat(40)},{name:'Custom'},{body:'By hand'}]) {
    const {api,writes,records} = fixture()
    await reconcile([demo],api,apply)
    Object.assign(records[0],patch)
    const before = structuredClone(records[0])
    assert.equal((await reconcile([demo],api,apply)).problems.length,1)
    assert.deepEqual(records[0],before)
    assert.equal(writes.length,1)
  }
  const {api,writes,records} = fixture()
  await reconcile([demo],api,apply)
  assert.equal((await reconcile([{...demo,digest:old.digest}],api,apply)).problems.length,1)
  records[0].body = records[0].body.replace('Review','Altered')
  assert.match((await reconcile([{...demo,withdrawn:true}],api,apply)).problems[0],/Edited/)
  assert.equal(writes.length,1)
})

test('per-version proof conflicts and missing tag do not block unrelated records',async()=>{
  for (const patch of [{commit:'c'.repeat(64)},{digest:old.digest}]) {
    const {api,writes} = fixture()
    api.verifyTag = async e=>{if(e.version === old.version) throw new Error('missing tag')}
    const {rows,problems} = await reconcile([old,demo,{...demo,...patch},next],api,apply)
    assert.equal(problems.length,2)
    assert.deepEqual(rows.map(r=>r.action),['error','error','create'])
    assert.equal(writes.length,1)
  }
})

test('creation timeout reads back before retry and rejects stale latest or assets',async()=>{
  for (const mode of ['accepted','lost','assets','latest']) {
    const {api,writes,records,latest} = fixture()
    const create = api.create
    let calls = 0,reads = 0
    const list = api.releases
    api.releases = async e=>{ reads++; return list(e) }
    api.create = async (...args)=>{
      calls++
      if (mode !== 'lost') await create(...args)
      if (mode === 'assets') records[0].assets.push({})
      if (mode === 'latest') latest.clear()
      throw new Error('timed out')
    }
    const waits = []
    const report = await reconcile([demo],api,apply,async ms=>{waits.push(ms)})
    assert.equal(calls,1)
    const delayed = mode === 'lost' || mode === 'latest'
    assert.deepEqual(waits,delayed?[1000,2000,4000,8000,15000]:[])
    assert.equal(reads,3+waits.length)
    assert.equal(report.problems.length,mode === 'accepted'?0:1)
    if (mode === 'accepted') assert.equal(report.rows[0].recovered,true)
    if (mode === 'lost' || mode === 'accepted') {
      api.create = create
      assert.deepEqual((await reconcile([demo],api,apply)).problems,[])
      assert.equal(writes.length,1)
    }
  }
})

test('a successful POST can precede both list visibility and Latest without another write',async()=>{
  for (const lostResponse of [false,true]) {
    const {api,writes,records,checks} = fixture()
    const waits = [], create = api.create, list = api.releases, latest = api.latest
    let listReads = 0, latestReads = 0
    api.create = async (...args)=>{
      await create(...args)
      if (lostResponse) throw new Error('confidential transport details')
      return records[0]
    }
    api.releases = async e=>writes.length && ++listReads<=2 ? [] : list(e)
    api.latest = async e=>++latestReads===1 ? undefined : latest(e)
    const report = await reconcile([demo],api,apply,async ms=>{waits.push(ms)})
    assert.deepEqual(report.problems,[])
    assert.equal(report.rows[0].latestAfter,'v1.2.0')
    assert.equal(report.rows[0].recovered,lostResponse)
    assert.doesNotMatch(JSON.stringify(report),/confidential/)
    assert.deepEqual(waits,[1000,2000,4000])
    assert.equal(checks.length,6)
    assert.equal(writes.length,1)
  }
})

test('delayed PATCH reads must match the exact prior body or Latest, including withdrawal',async()=>{
  for (const withdraw of [false,true]) {
    const {api,writes,records,latest} = fixture()
    await reconcile([old,demo],api,apply)
    if (!withdraw) latest.set(old.repositoryID,records[0])
    const previous = structuredClone(records), before = latest.get(demo.repositoryID)
    const list = api.releases, current = api.latest, waits = []
    api.releases = async e=>writes.length===3 && waits.length===0 ? previous : list(e)
    api.latest = async e=>writes.length===3 && waits.length<2 ? before : current(e)
    const result = await reconcile([{...demo,current:!withdraw,withdrawn:withdraw}],api,apply,async ms=>{waits.push(ms)})
    assert.deepEqual(result.problems,[])
    assert.equal(result.rows[0].action,withdraw?'withdraw':'promote')
    assert.equal(result.rows[0].latestAfter,withdraw?null:'v1.2.0')
    assert.deepEqual(waits,[1000,2000])
    assert.equal(writes.length,3)
  }
})

test('read-back rejects conflicts, moved tags and rate limits without polling through an error',async()=>{
  for (const mode of ['identity','body','rate','moved','denied']) {
    const {api,writes,records} = fixture()
    const create = api.create, list = api.releases, waits = []
    api.create = async (...args)=>{
      if (mode==='denied') throw new Error('GitHub POST /releases failed (403, retry-after seconds -1, reset epoch -1)')
      await create(...args)
      return {id:records[0].id}
    }
    api.verifyTag = async()=>{if(mode==='moved' && waits.length) throw new Error('Release tag moved')}
    api.releases = async e=>{
      if (!writes.length) return list(e)
      if (!waits.length) return []
      if (mode==='rate') throw new Error('GitHub rate limit, retry this run later')
      if (mode==='identity') records[0].id++
      const result = await list(e)
      if (mode==='body') result[0].body+='\nHuman update'
      return result
    }
    const result = await reconcile([demo],api,apply,async ms=>{waits.push(ms)})
    assert.equal(result.problems.length,1)
    assert.match(result.problems[0],/read-back mismatch|rate limit|tag moved|403/)
    assert.deepEqual(waits,mode==='denied'?[]:[1000])
    assert.equal(writes.length,mode==='denied'?0:1)
  }
})

test('missing historical text yields signed facts only, ambiguous or unsafe text is isolated',async()=>{
  const {api} = fixture()
  api.changelog = async()=> '## 1.3.0\n\n- Future only'
  const row = (await reconcile([demo],api,dry)).rows[0]
  assert.match(row.issues.join(','),/Missing version/)
  assert.doesNotMatch(row.body,/Future/)
  for (const content of ['## 1.2.0\nA\n## 1.2.0\nB','## 1.2.0\n<script>x</script>',
    '## 1.2.0\n[Download](https://example.test/p.zip)']) {
    api.changelog = async()=>content
    assert.equal((await reconcile([demo],api,apply)).problems.length,1)
  }
})

test('recheck protected refs around creation and preserve concurrent edits',async()=>{
  for (const mode of ['missing','changed','race','moved']) {
    const {api,writes,records} = fixture()
    let count = 0
    api.protectedTag = async()=>{
      if (mode === 'missing') throw new Error('not protected')
      if (mode === 'race') records.push({id:7,repo:demo.repositoryID,tag_name:'v1.2.0',draft:true})
    }
    api.verifyTag = async()=>{
      count++
      if (mode === 'changed' && count === 2 || mode === 'moved' && count === 3) throw new Error('tag moved')
    }
    assert.equal((await reconcile([demo],api,apply)).problems.length,1)
    assert.equal(writes.length,mode === 'moved'?1:0)
  }
})

test('pilot, limited batches and retries converge without changing a newer Latest',async()=>{
  const {api,writes} = fixture()
  const entries = [demo,next,old]
  const pilot = options(['--component','demo','--version','1.2.0','--apply','--limit','1'])
  assert.deepEqual((await reconcile(entries,api,pilot)).rows.map(r=>r.tag),['v1.2.0'])
  const batch = options(['--apply','--limit','1'])
  const first = await reconcile(entries,api,batch)
  assert.deepEqual(first.rows.map(r=>r.status),['done','done','deferred'])
  assert.equal(first.rows[0].latestAfter,'v1.2.0')
  assert.deepEqual((await reconcile(entries,api,batch)).rows.map(r=>r.action),['unchanged','unchanged','create'])
  assert.deepEqual((await reconcile(entries,api,batch)).rows.map(r=>r.action),['unchanged','unchanged','unchanged'])
  assert.equal(writes.length,3)
  const regression = await reconcile([{...old,current:true}],api,apply)
  assert.match(regression.problems[0],/newer/)
  assert.equal(writes.length,3)
})

test('preview reports unreadable tag protection without attempting any write', async()=>{
  const {api,writes} = fixture()
  api.protectedTag = async()=>{throw new Error('Protection unavailable')}
  const {rows,problems} = await reconcile([demo],api,dry)
  assert.equal(rows[0].status,'error')
  assert.match(problems[0],/Protection unavailable/)
  assert.deepEqual(writes,[])
})

test('a retry limited to a stale Latest reports the mismatch without touching either release',async()=>{
  const {api,writes,records,latest} = fixture()
  await reconcile([demo,old],api,apply)
  latest.set(old.repositoryID,records[0])
  for (const mode of [dry,apply]) {
    const report = await reconcile([demo,old],api,{...mode,component:old.id,version:old.version})
    assert.equal(report.rows[0].status,'error')
    assert.match(report.problems[0],/Historical version.*latest/)
    assert.equal(report.rows[0].latestBefore,'v1.1.0')
  }
  assert.equal(writes.length,2)
  assert.equal(latest.get(old.repositoryID),records[0])
})

test('a full batch can create or promote the current release after a stale Latest',async()=>{
  for (const present of [false,true]) {
    const {api,writes,records,latest} = fixture()
    await reconcile(present ? [old,demo] : [old],api,apply)
    latest.set(old.repositoryID,records[0])
    const before = writes.length
    const preview = await reconcile([demo,old],api,dry)
    assert.deepEqual(preview.problems,[])
    assert.equal(preview.rows[1].status,'planned')
    assert.equal(writes.length,before)
    const report = await reconcile([demo,old],api,apply)
    assert.deepEqual(report.problems,[])
    assert.deepEqual(report.rows.map(r=>r.action),['unchanged',present?'promote':'create'])
    assert.equal(report.rows[0].latestAfter,'v1.2.0')
    assert.equal(writes.length,before+1)
    assert.equal(latest.get(old.repositoryID),records[1])
  }
})

test('an unexpected first Latest is only accepted after a final read confirms the current version',async()=>{
  for (const mode of ['repaired','deferred','drift']) {
    const {api,writes,records,latest} = fixture()
    const create = api.create
    api.create = async(e,value)=>{
      await create(e,value)
      if (e.version!==old.version) return
      assert.equal(value.make_latest,'false')
      latest.set(e.repositoryID,records[0])
    }
    let reads = 0
    api.latest = async e=>{
      if (mode==='drift' && latest.get(e.repositoryID)===records[1] && ++reads>1) return records[0]
      return latest.get(e.repositoryID)
    }
    const report = await reconcile([demo,old],api,{...apply,limit:mode==='deferred'?1:2})
    if (mode==='repaired') {
      assert.deepEqual(report.problems,[])
      assert.equal(report.rows[0].latestAfter,'v1.2.0')
    } else {
      assert.match(report.problems[0],/Historical version.*latest/)
      assert.equal(report.rows[0].status,'error')
    }
    assert.equal(writes.length,mode==='deferred'?1:2)
  }
})
