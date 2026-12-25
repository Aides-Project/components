// Read activation witnesses from the protected publisher's own job history.
// An event, a public artifact or an arbitrary check-run name is insufficient.
// Callers must ALSO match these records to signed snapshots and live heads.
const repository = 'Aides-Project/components'
const api = '/repos/' + repository + '/actions'
const publish = 'Rebuild from reviewed Git data and publish enabled channels'
const marker = /^Public registry v([12])\/r([1-9]\d*)\/([a-f0-9]{64})\/(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ)$/
const source = repo => repo?.id === 1497383246 && repo.full_name === repository && repo.owner?.id === 368857922
const passed = item => item?.status === 'completed' && item.conclusion === 'success'
const validID = value => Number.isSafeInteger(value) && value > 0
const timestamp = time => new Date(time).toISOString().replace(/\.\d{3}Z$/, 'Z')

function fromJobs(run, data, after, before) {
  const jobs = data?.jobs
  if (!Array.isArray(jobs) || data.total_count !== jobs.length) throw new Error('Incomplete registry job list')
  const trusted = jobs.filter(job => passed(job) && job.run_id === run.id && job.run_attempt === run.run_attempt &&
    job.head_branch === 'main' && job.head_sha === run.head_sha && job.workflow_name === 'Official registry')
  const step = (name, title) => trusted.find(job => job.name === name)?.steps?.find(s => s.name === title && passed(s))
  const publication = step('reconcile', publish)
  const readback = step('receipts', 'Collect public read-back evidence')
  if (!publication || !readback) return []
  const results = []
  for (const job of trusted) {
    const match = marker.exec(job.name)
    if (!match) continue
    const [,channel,revision,digest,publishedAt] = match
    const time = Date.parse(publishedAt)
    if (validID(+revision) && time >= after && time <= before && timestamp(time) === publishedAt &&
      Date.parse(publication.started_at) <= time && time <= Date.parse(publication.completed_at) &&
      Date.parse(publication.completed_at) <= Date.parse(readback.started_at) &&
      Date.parse(readback.completed_at) <= Date.parse(job.started_at)) {
      results.push({schemaVersion:+channel,revision:+revision,digest,publishedAt,runID:run.id})
    }
  }
  return results
}

export async function activationReceipts({get,after,before = Date.now()}) {
  if (!Number.isSafeInteger(after) || !Number.isSafeInteger(before) || before < after) throw new Error('Invalid registry history window')
  const seen = new Set(), results = []
  // A run can start before the requested activation. Include the publishing
  // job's full timeout and queue time. Split ranges below GitHub's 1000 cap.
  async function scan(from, to) {
    const range = encodeURIComponent(timestamp(from) + '..' + timestamp(to))
    const path = api + '/workflows/registry.yml/runs?branch=main&status=success&created=' + range
    let total, count = 0
    for (let page = 1; page <= 20; page++) {
      const {workflow_runs:runs,total_count} = await get(path + '&per_page=50&page=' + page)
      if (!Array.isArray(runs) || runs.length > 50 || !Number.isSafeInteger(total_count) || total_count < 0 ||
        (page > 1 && total_count !== total)) throw new Error('Inconsistent registry runs')
      total = total_count
      if (total >= 1000) {
        const middle = Math.floor((from+to)/2000)*1000
        if (middle < from || middle >= to) throw new Error('Too many registry runs')
        await scan(from, middle)
        await scan(middle+1000, to)
        return
      }
      for (const run of runs) {
        if (!validID(run.id) || seen.has(run.id)) throw new Error('Invalid or duplicate registry run')
        seen.add(run.id)
        if (!passed(run) || run.workflow_id !== 457630060 || run.path !== '.github/workflows/registry.yml' ||
          !source(run.repository) || !source(run.head_repository) || !validID(run.run_attempt) ||
          run.head_branch !== 'main' || !/^[a-f0-9]{40}$/.test(run.head_sha) ||
          !['schedule','repository_dispatch','workflow_dispatch'].includes(run.event) ||
          Date.parse(run.updated_at) < after || Date.parse(run.run_started_at) > before) continue
        const jobs = await get(api + '/runs/' + run.id + '/attempts/' + run.run_attempt + '/jobs?per_page=100')
        results.push(...fromJobs(run,jobs,after,before))
      }
      count += runs.length
      if (count === total) return
      if (runs.length < 50) break
    }
    throw new Error('Incomplete registry runs')
  }
  await scan(Math.floor(after/1000)*1000 - 86400000, Math.floor(before/1000)*1000)
  return results.sort((a,b) => a.schemaVersion-b.schemaVersion || a.revision-b.revision)
}
