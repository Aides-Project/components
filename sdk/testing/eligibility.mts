import {referencesDrive} from './drive.mts'
import {hostIssue} from './host.mts'
type Obj = Record<string,any>
// Structural eligibility only. The host still checks each live grant and target.
export function eligible(op:Obj,caller:string):boolean {
  const e=op.execution
  if(e?.adapter==='host') return !hostIssue(op) && op.availability.includes(caller)
  if(referencesDrive(op) || typeof e?.profile?.id==='string' && e.profile.id.startsWith('oauth.')) return false
  const read=op.effects.includes('read') && op.effects.every((s:string)=>['read','outbound'].includes(s))
  if(!op.availability.includes(caller)) return false
  switch(caller) {
    case 'view': return true
    case 'widget': return read && e.adapter!=='mcp'
    case 'agent':
      if(e.adapter==='http') return !!(op.connection || op.resources?.length || e.bind?.length) &&
        (e.method==='GET'?read:!!(op.verification?.id || Object.keys(op.verification?.equals??{}).length))
      return ['storage','javascript','cli'].includes(e.adapter)
    case 'script': return read && ['storage','files','http'].includes(e.adapter)
    case 'automation': return read && (['javascript','storage'].includes(e.adapter) && !op.effects.includes('outbound') ||
      e.adapter==='http' && e.method==='GET' && e.refresh===true)
    default: return false
  }
}
