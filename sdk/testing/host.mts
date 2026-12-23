// Structural limits shared by the offline CLI and SDK. A live target still
// needs a compatible handler and a separate grant for the requested effect.
import {driveIssue,driveProfile} from './drive.mts'
import {appleIssue} from './apple.mts'
import {oauthIssue} from './oauth.mts'
import type {Effect,HostExecution} from '../typescript/index.d.ts'

type Obj = Record<string,any>
type Matrix = {
  [K in Exclude<HostExecution['capability'],'apple'>]: Record<Extract<HostExecution,{capability:K}>['action'],Effect[]>
}
const effects: Matrix = {
  file:{list:['read'],read:['read'],preview:['read'],create:['create'],update:['update'],move:['update'],delete:['delete']},
  format:{inspect:['read'],render:['read'],transform:['read']},
  account:{status:['read']},
  content:{render:['read']},
  sync:{refresh:['read','outbound']},
  service:{read:['read','outbound'],create:['create','outbound'],send:['create','outbound'],
    update:['update','outbound'],delete:['delete','outbound']},
  system:{sample:['read'],ocr:['read']},
  command:{read:['read','execute'],summary:['read'],status:['read'],history:['read'],branches:['read'],diff:['read'],
    stage:['update','execute'],commit:['update','execute']},
  model:{generate:['execute','outbound']}
}
const actions:Record<string,Record<string,Effect[]>> = effects
const unique=(v:unknown):v is string[]=>Array.isArray(v) && new Set(v).size===v.length && v.every(s=>typeof s==='string'&&s.length)
const profileID=/^[a-z][a-z0-9.-]{0,63}$/

export function hostIssue(op:Obj):string | undefined {
  const e=op.execution
  if (!e || e.adapter!=='host' || Object.keys(e).some(key=>!['adapter','version','capability','action','profile'].includes(key))) return 'execution'
  if (e.version!==1) return 'execution/version'
  if ('profile' in e && (!e.profile || typeof e.profile!=='object' || Object.keys(e.profile).length!==1 ||
      typeof e.profile.id!=='string' || !profileID.test(e.profile.id))) return 'execution/profile'
  if (driveProfile(e.profile?.id)) return driveIssue(op,e.profile.id)
  if (driveProfile(op.connection)) return 'execution/profile'
  if (e.capability==='apple') return appleIssue(op)
  if (e.profile?.id.startsWith('apple.')) return 'execution/profile'
  if (typeof e.capability!=='string' || !Object.hasOwn(actions,e.capability)) return 'execution/capability'
  const available=actions[e.capability]
  if (typeof e.action!=='string'||!Object.hasOwn(available,e.action)) return 'execution/action'
  if (e.capability==='command' && e.action!=='read' && e.profile?.id!=='git') return 'execution/profile'
  if (op.input?.type!=='object') return 'input'
  if (op.output?.type!=='object') return 'output'
  if ('verification' in op) return 'verification'
  if ('resources' in op && !unique(op.resources) ||
    ['file','format','command','system'].includes(e.capability) && !op.resources?.length) return 'resources'
  if ('connection' in op ? !['account','service','sync'].includes(e.capability) || typeof op.connection!=='string' || !op.connection :
    e.capability==='account') return 'connection'
  const expected=available[e.action]
  if (!unique(op.effects)||op.effects.length!==expected.length||!expected.every(x=>op.effects.includes(x))) return 'effects'
  if (!unique(op.availability)||!op.availability.length) return 'availability'
  if (e.profile?.id.startsWith('oauth.')) return oauthIssue(op)
  if (!op.availability.every((caller:string)=>{
    switch(caller){
      case 'view': return true
      case 'agent': return e.capability!=='model'
      case 'widget':
        if (e.capability==='command') return e.action==='summary'
        return expected.includes('read') && (expected.length===1 || e.capability==='service')
      case 'automation': return e.capability==='sync'
      default: return false
    }
  })) return 'availability'
}
