import {hostIssue} from './host.mts'
import {oauthConnectorIssue} from './oauth.mts'

type Projection=Record<string,string|number|boolean>
type Fixture={
  entry:string
  origin:string
  operation:string
  projection:Projection
  active:()=>boolean
}

const size=(value:string)=>new TextEncoder().encode(value).length
const object=(value:unknown):value is Record<string,any>=>
  !!value && typeof value==='object' && Object.getPrototypeOf(value)===Object.prototype

function valid(value:unknown,type:string) {
  switch(type) {
    case 'boolean': return typeof value==='boolean'
    case 'integer': return Number.isSafeInteger(value)
    case 'number': return typeof value==='number' && Math.abs(value)<=Number.MAX_SAFE_INTEGER
    case 'string': return typeof value==='string' && value.isWellFormed() && size(value)<=8192 &&
      !/[\p{Cc}\p{Cf}\uFFFD]/u.test(value.replace(/[\t\n\r\u200c\u200d]/g,''))
    default: return false
  }
}

// Use a validated connector and synthetic data only. This is a mock of a
// projected View read, not a signature verifier or a network transport.
export function mockOAuthRead(connector:unknown,fixture:Fixture) {
  const {entry,origin,operation,active}=fixture
  if (!object(connector) || oauthConnectorIssue(connector,entry) ||
      connector.connections[0].origin!==origin || typeof active!=='function' ||
      typeof operation!=='string' || !/^[a-z][a-z0-9_-]{0,63}$/.test(operation)) throw new Error('fixture')
  const op=connector.operations[0]
  if (op.id!==operation || op.execution.profile.id!=='oauth.'+entry || hostIssue(op)) throw new Error('fixture')
  const projection=structuredClone(fixture.projection)
  if (!object(projection) || Object.keys(projection).length!==op.output.required.length ||
      !op.output.required.every((key:string)=>Object.hasOwn(projection,key) &&
        valid(projection[key],op.output.properties[key].type)) ||
      size(JSON.stringify(projection).replaceAll('/','\\/'))>32768) throw new Error('projection')
  const calls:string[]=[]
  function read(caller:string,input:unknown) {
    if (caller!=='view' || !object(input) || Reflect.ownKeys(input).length || active()!==true) throw new Error('denied')
    calls.push(operation)
    if (active()!==true) throw new Error('denied')
    return structuredClone(projection)
  }
  return {read,calls}
}
