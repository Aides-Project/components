// Frozen Observations 1.0.1 anchors the signed v1 examples even when the
// working example is upgraded to a newer host contract.
import paths from '../connector-paths.json' with {type:'json'}

export function legacyObservations() {
  const {files}=paths.find(row=>row.id==='legacy')!
  return new Map(Object.entries(files).map(([name,data])=>[name,Buffer.from(data)]))
}
