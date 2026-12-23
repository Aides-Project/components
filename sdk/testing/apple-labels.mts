// Build-time only. Labels describe the native panel and grant no access.
// Page-authored @l10n references are validated independently.
import type {AppleProfile} from '../typescript/index.d.ts'
import table from '../../specifications/v1/apple-panel-labels.json' with {type:'json'}

type Surface = 'view' | 'widget'
const panels = new Map<string,Partial<Record<Surface,string[]>>>(Object.entries(table))

export function applePanelLabels(profile:AppleProfile, caller:Surface):string[] {
  const panel=panels.get(profile)
  return [...(caller==='view' ? panel?.view??[] : caller==='widget' ? panel?.widget??[] : [])]
}
