import {appleInputAllowed} from '../../sdk/testing/apple.mts'
import {eligible} from './eligibility.mts'
import { lstatSync,readFileSync } from 'node:fs'
import { fail } from './archive.mts'
import { matches } from './shapes.mts'

export function checkCases(file:string,connectors:Record<string,any>[]) {
  const stat = lstatSync(file)
  if (!stat.isFile()||stat.size>524288) fail('cases',file,'Provide a regular file below 512 KiB.')
  const cases = JSON.parse(readFileSync(file,'utf8'))
  if (!Array.isArray(cases)||!cases.length||cases.length>1000) fail('cases',file,'Supply a nonempty array of at most 1,000 synthetic cases.')
  for (const [i,v] of cases.entries()) {
    const at = file+'#/'+i
    const connector = connectors.find(c=>c.id===v?.connector)
    const op = connector?.operations?.find((item:any)=>item.id===v?.operation)
    if (!op||!['accept','deny'].includes(v.expect)||typeof v.caller!=='string'||!('input'in v))
      fail('cases',at,'Specify connector, operation, caller, input and expected accept or deny.')
    const valid = eligible(op,v.caller) && matches(op.input,v.input) &&
      (op.execution.capability!=='apple'||appleInputAllowed(v.input)) &&
      (!('output'in v)||matches(op.output,v.output))
    if (valid!==(v.expect==='accept')) fail('cases',at,'The declared contract disagrees with this fixture.')
  }
  return cases.length
}
