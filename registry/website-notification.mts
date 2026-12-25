// This signal carries no package data or instructions. The website separately
// verifies its own current public inputs, even on a retried or stale event.
import {protectedJob} from './generate.mts'
import {requireThat} from './sources.mts'

export async function notifyWebsite(env: NodeJS.ProcessEnv, request = fetch) {
  protectedJob(env)
  if (!env.WEBSITE_DISPATCH_TOKEN) {
    console.log('::notice::Website dispatch not configured. Scheduled website sync remains active.')
    return
  }
  const event = JSON.parse(env.REGISTRY_NOTIFICATION ?? 'null')
  const {schemaVersion,revision} = event?.client_payload ?? {}
  requireThat(event?.event_type === 'registry-published' && (schemaVersion === undefined || schemaVersion === 2)
    && Number.isSafeInteger(revision) && revision > 0,'Invalid registry signal')
  const response = await request('https://api.github.com/repos/Aides-Project/website/dispatches',{
    method:'POST', redirect:'error', signal:AbortSignal.timeout(15_000),
    headers:{Authorization:'Bearer '+env.WEBSITE_DISPATCH_TOKEN,'Content-Type':'application/json'},
    body:JSON.stringify({event_type:'registry-published',client_payload:{schemaVersion,revision}})
  })
  requireThat(response.status === 204,'Website notification failed (' + response.status + ')')
}

if (import.meta.main) {
  try { await notifyWebsite(process.env) }
  catch {
    console.warn('::warning::Website dispatch failed. Retry the website sync or wait for scheduled reconciliation.')
    process.exitCode = 1
  }
}
