import { sha256, unzip } from '../cli/lib/archive.mts'
import { validate, kinds } from '../cli/lib/validator.mts'
import { ownerID, type Entry, type Capability } from './verify.mts'

type Connector = ReturnType<typeof validate>['connectors'][number]
export function capabilities(connectors: Connector[]): Capability[] {
  return connectors.flatMap(c => (c.operations ?? []).map((op: any) => {
    const {adapter,url,program} = op.execution
    const origin = url ?? c.connections?.find((item:any) => item.id === op.connection)?.origin
    return {
      connector:c.id, operation:op.id, effects:op.effects, availability:op.availability, adapter,
      resources:[...new Set<string>((c.resources ?? []).map((item:any) => item.type).filter((type:unknown)=>type!==undefined))],
      ...(op.connection && {connection:op.connection}),
      ...(origin && {destination:new URL(origin).origin}),
      ...(program && {program})
    }
  }))
}
export function describe(zip: Buffer, source: Pick<Entry,'repositoryID'|'category'|'commit'>, mode:'read'|'publish'='read'): Entry {
  const {manifest:m,connectors} = validate(unzip(zip),mode)
  const {repositoryID,category,commit} = source
  return {
    id:m.id, name:m.name, description:m.description ?? '', category,
    repository:'Aides-Project/comp-' + m.id, ownerID, repositoryID, version:m.version,
    minAidesVersion:m.minAidesVersion, filename:m.id + '-' + m.version + '.zip',
    digest:sha256(zip), commit, size:zip.length, ...(m.license && {license:m.license}),
    entries:kinds.flatMap(group => (m[group] ?? []).map((e:any) => ({kind:group.slice(0,-1),id:e.id}))),
    capabilities:capabilities(connectors)
  }
}
