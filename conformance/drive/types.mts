import type {DriveConnector,DriveInputs,DriveOperation,Operation} from '../../sdk/typescript/index.d.ts'
import {driveConnector} from '../../sdk/testing/drive.mts'

const view:DriveConnector<'googledrive'>=driveConnector('googledrive')
const agent=driveConnector('googledriveagent')
const op:Operation=agent.operations[0]
const query:DriveInputs['googledriveagent']['find']={query:'sample'}
// @ts-expect-error No arbitrary profile.
driveConnector('oauth.googledrive')
// @ts-expect-error No shared account or switching callers.
const wrong:DriveConnector<'googledrive'>=agent
// @ts-expect-error No transfer operation for the Agent.
const transfer:DriveOperation<'googledriveagent'>={...agent.operations[0],id:'upload'}
// @ts-expect-error No combined caller lists.
const mixed:DriveOperation<'googledrive'>={...view.operations[0],availability:['view','agent']}
// @ts-expect-error No raw tools.
const raw:DriveInputs['googledriveagent']['find']={...query,tool:'search_files'}
// @ts-expect-error Export formats are finite.
const unsupported:DriveInputs['googledrive']['export']['format']='zip'
