// Queue only the current repository. The release CLI repeats the identity
// and registration check just before verifying the signed publications.
import {readFileSync,writeFileSync} from 'node:fs'
import {github, registered, requireThat} from './sources.mts'
import {callerID,selfSource} from './showcase-source.mts'
import {runShowcase,selection} from './showcase-workflow.mts'

export async function componentScope(env:NodeJS.ProcessEnv,get=github,sources=registered()) {
  const component = callerID(env)
  requireThat(['true','false'].includes(env.SHOWCASE_APPLY ?? ''),'Invalid apply mode')
  const inputs = {component,version:env.SHOWCASE_VERSION ?? '',limit:env.SHOWCASE_LIMIT ?? ''}
  const source = await selfSource(env,get,sources)
  if (!source) return
  if (source.retired) return {skipped:'Retired component'}
  const {args} = selection({GITHUB_EVENT_NAME:'workflow_dispatch'},{inputs},[source])
  return {args,apply:env.SHOWCASE_APPLY==='true'}
}

if (import.meta.main) {
  const env = process.env
  if (env.GITHUB_EVENT_NAME==='repository_dispatch') {
    requireThat(JSON.parse(readFileSync(env.GITHUB_EVENT_PATH!,'utf8')).action==='registry-published',
      'Only registry publication notifications may wake this job')
  }
  const scope = await componentScope(env)
  if (scope && 'args' in scope) runShowcase(env,scope.args,scope.apply ? env.GH_TOKEN : undefined,true)
  else {
    const reason = scope?.skipped ?? 'No approved registration yet. Pending components cannot have showcase releases.'
    console.log(reason)
    writeFileSync('showcase-report.json',JSON.stringify({component:callerID(env),rows:[],problems:[],skipped:reason}),{flag:'wx'})
  }
}
