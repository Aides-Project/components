// Match the complete reviewed callers. A pinned uses line alone cannot rule
// out another job, an altered repository guard or an extra token grant.
export function workflowTemplates(pin:string) {
  return {
    check:`name: Checks
on: [push, pull_request, workflow_dispatch]
permissions:
  contents: read
jobs:
  component:
    uses: Aides-Project/components/.github/workflows/check.yml@${pin}
`,
    release:`name: Release
on:
  push:
    tags: ['v*.*.*']
permissions:
  contents: read
jobs:
  official:
    if: github.repository_owner_id == '368857922'
    uses: Aides-Project/components/.github/workflows/check.yml@${pin}
  independent:
    if: github.repository_owner_id != '368857922'
    permissions:
      contents: write
    uses: Aides-Project/components/.github/workflows/release.yml@${pin}
`,
    showcase:`name: Component release showcase
on:
  workflow_dispatch:
    inputs:
      version:
        description: Stable version without v (leave blank for all verified versions)
        type: string
      apply:
        description: Apply verified changes after reviewing the preview
        type: boolean
        default: false
  schedule:
    - cron: '17 */12 * * *'
permissions: {}
jobs:
  reconcile:
    if: >-
      github.repository_owner_id == '368857922' &&
      startsWith(github.repository, 'Aides-Project/comp-') &&
      github.event.repository.visibility == 'public' && !github.event.repository.fork &&
      github.ref == 'refs/heads/main' && github.ref_protected &&
      (github.event_name == 'schedule' || github.event_name == 'workflow_dispatch')
    permissions:
      contents: write
    uses: Aides-Project/components/.github/workflows/showcase-component.yml@${pin}
    with:
      apply: \${{ github.event_name == 'schedule' || inputs.apply == true }}
      version: \${{ inputs.version || '' }}
      limit: '100'
`
  }
}

// Keep the same offset across recreations without storing scheduler state.
export function showcaseMinute(id:string) {
  let hash=0
  for(const byte of Buffer.from(id,'utf8')) hash=(Math.imul(31,hash)+byte)>>>0
  return hash%60
}
