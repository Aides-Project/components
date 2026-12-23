// Type-check with tsc --strict --noEmit --module nodenext --allowImportingTsExtensions conformance/apple/types.mts
import type {AppleOperation,HostExecution,Operation} from '../../sdk/typescript/index.d.ts'
import {appleOperation} from '../../sdk/testing/apple.mts'

const shapes={name:'Demo',input:{type:'object',additionalProperties:false},output:{type:'object'}} as const
const lookup=appleOperation('apple.dictionary',{...shapes,id:'lookup',availability:['view']})
const operation:Operation=lookup
const reversed:AppleOperation<'apple.calendar'>={
  ...shapes,id:'create',availability:['agent','view'],effects:['outbound','create'],resources:['apple'],
  execution:{adapter:'host',capability:'apple',version:1,profile:{id:'apple.calendar'},action:'create'}
}
// @ts-expect-error No generic Apple service with an arbitrary action.
const unknown:HostExecution={adapter:'host',capability:'apple',version:1,profile:{id:'apple.custom'},action:'read'}
// @ts-expect-error The profile cannot select another service's operation.
appleOperation('apple.dictionary',{...shapes,id:'list',availability:['view']})
// @ts-expect-error No automatic or Agent execution for a shortcut.
appleOperation('apple.shortcuts',{...shapes,id:'run',availability:['agent']})
// @ts-expect-error The open input would permit arbitrary fields.
appleOperation('apple.dictionary',{...shapes,id:'lookup',availability:['view'],input:{type:'object'}})
// @ts-expect-error The declared callers must be distinct.
appleOperation('apple.dictionary',{...shapes,id:'lookup',availability:['view','view']})
// @ts-expect-error Calendar creates must retain outbound.
const weakened:AppleOperation<'apple.calendar'>={...reversed,effects:['create']}
// @ts-expect-error No execution overrides.
const override:AppleOperation={...lookup,execution:{...lookup.execution,action:'create'}}

const forecast=appleOperation('apple.weather',{...shapes,id:'forecast',availability:['widget','view']})
// @ts-expect-error Apple forecasts require an attributed native display even if a View is also declared.
appleOperation('apple.weather',{...shapes,id:'forecast',availability:['view','agent']})
// @ts-expect-error The selected device owns the forecast location.
const overrideLocation:AppleOperation<'apple.weather'>={...forecast,input:{...shapes.input,properties:{latitude:{type:'number'}}}}

import {applePanelLabels} from '../../sdk/testing/apple-labels.mts'
const panelLabels:string[]=applePanelLabels('apple.weather','widget')
// @ts-expect-error Native UI labels are never selected for an Agent.
applePanelLabels('apple.contacts','agent')
// @ts-expect-error Unknown profiles do not name panels.
applePanelLabels('apple.custom','view')
