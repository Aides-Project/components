# Develop a managed service

Start from the [component guide](development.md) and choose the
[connection type](../specifications/oauth/v1/README.md#choose-a-connection).
Use a [standard action table](../specifications/oauth/v2/README.md) for a
compatible public client. Use an existing dedicated profile only for the
exact route, operation and resource reviewed by the host. If none fits,
request host review and show the missing requirement. A new ID in a package
cannot install an adapter.

## Source bindings

These are development contracts. Each row identifies a service profile in
`execution.profile.id`. It does not certify a live client, enabled connector,
reviewed tool digest, account, license, installation or published package.
Check the selected build and operation before offering any action.

| Component | Profiles | Selection and separation |
| --- | --- | --- |
| Home Assistant | `homeassistant`, `homehistory` | Bind the HTTPS instance and selected entities. Device controls use reviewed Assist MCP. History uses a separate read-only token and View. |
| Zotero | `zotero` | Use the `publiclibrary` entry for public reads without a connection. The private `zotero` entry uses a key and numeric user ID. Bind one `users/ID` or `groups/ID` library. |
| Research | `openalex`, `crossref`, `pubmed` | Keep public reads, keyed operations and provider quotas distinct. Preserve work IDs, DOI and PMID provenance. A PubMed key never replaces the operator contact. |
| Readwise | `readwise`, `reader`, `readwiseagent` | Bind reading highlights and Reader documents independently. Use the separately reviewed MCP connection for Agent search. |
| Bookmarks | `raindrop` | Keep local bookmarks separate. Select private collection IDs for the token connection and authorize both ends of a move. |
| Todoist | `todoist` | Use native OAuth and bind the project. Preserve the provider's recurring-task semantics when changing completion. |
| Linear | `linear`, `linearagent` | Scope native OAuth actions to the selected team. The separate MCP search uses its own authorization. |
| Airtable | `airtable`, `airtableagent` | Bind the approved grid. Recheck schema, field and row before a write. Separate native OAuth from MCP search. |
| Dropbox | `dropbox` | Bind the account, namespace and folder ID together. File handles require separate local permission. Check folder and file revisions before replacing. |
| Canva | `canva` | Require the production tool review and team-scoped MCP authorization. Keep staging, final commit, cancellation and export distinct. |
| WordPress | `wordpress` | Use a self-hosted HTTPS site and application password. Review publication separately from saving a draft. WordPress.com is unavailable through this route. |
| YouTube | `youtubepublic`, `youtube` | Keep public key search separate from OAuth channel and ordinary playlist access. Native display gives no model permission. |
| Movies & TV | `trakt`, `tmdb` | Use the reviewed Trakt app link for the user profile. Require a separate rights review and credential for TMDB metadata. |
| Nutrition | `usda` | Use a key for food lookup. Keep local diary records and portions separate from the display-only food response. |
| Travel | `aeroapi`, `gtfs` | Separate keyed flight status from transit departures. Require a host-reviewed route and timetable before showing transit data. |
| Economics | `worldbank` | Public indicator reads retain the economy, year, unit and source. Preserve missing values when comparing series. |
| Company Research | `sec` | Use the operator contact and selected issuer for filings and facts. Retain filing, period and unit with each value. |
| Paperless | `paperless` | Bind the HTTPS instance, token and tag. A preview cannot authorize upload or metadata changes. |
| Zoom | `zoom`, `zoomagent` | Keep native meeting access separate from MCP search and rescheduling. Review the target meeting, participants and time. |
| Books | `googlebooks`, `googlebookslibrary`, `openlibrary` | Check Google distribution review separately from public key search or personal shelf OAuth. Resolve Open Library editions independently. |
| Calendar | `googlecalendar`, `googlecalendaragent`, `outlookcalendar` | Select the exact calendar ID. Keep Google View, Google MCP and Outlook Graph grants separate. Confirm occurrence versus series and guest effects. |
| Tasks | `googletasks`, `googletasksagent`, `mstodo` | Use the provider's selected list. Keep Google View, Google MCP and Microsoft To Do independent. Preserve dates and parent relationships. |
| Notes | `onenote` | Use delegated Graph access and the selected notebook. The directory lookup cannot authorize page content. |
| Documents | `googledocs`, `googledocsagent` | Bind a document per Google project. Check revision before committing a preview. |
| Spreadsheets | `googlesheets`, `googlesheetsagent` | Bind a spreadsheet per project. Review the selected range and formulas before committing. |
| Presentations | `googleslides`, `googleslidesagent` | Bind a presentation per project. Check page IDs and revision before committing. |
| Photos | `immich` | Bind the server, key, user and album. An optional second album authorizes a specific destination. Removing album membership must preserve the original. |
| Time Tracker | `toggl` | Use a token, numeric user ID and `workspaceID-projectID`. Project zero selects unassigned entries only. Reconcile any running timer first. |

For a bound instance, keep the declared origin (for example,
`https://immich.invalid`) in the connector. The host obtains the actual
HTTPS root and any private-network authorization through account setup.
Never send traffic to the placeholder. Keep credentials out of resource
IDs. For fixed services the host supplies the reviewed endpoint.

Google Calendar and Drive share `https://www.googleapis.com`. Use exactly
one connection named `googlecalendar` in that connector. Only host v1
operations on the matching profile are eligible. Restrict service calls
to View or eligible Widget reads and sync to scheduled refresh. Use a
separate Google project and client for each Workspace product and purpose.
Keep Agent tools on the dedicated Workspace MCP route. For Docs, Sheets
and Slides, use the corresponding Picker selection in each project.
Creating a file does not grant access to unrelated files. Never expose
a human REST result to Agent tools as a workaround. Use distinct delegated
registrations for the Graph products.

## Grouped sources

Follow [grouped source negotiation](../specifications/v1/README.md#grouped-sources)
and [data limits](../specifications/v1/README.md#grouped-source-limits)
for every profile here. Use a separate connector per entry. A user who
has authorized one source can start there and skip the others. Keep the
source, selected account, scope and last successful refresh visible.
Offer reconnect or a narrower selection for a declined source. Keep
unavailable actions disabled when the host lacks registration or approval.

| Component | Source IDs | Selection and separation |
| --- | --- | --- |
| Encyclopedia | `wikipedia`, `wikidata` | Public reads. Keep language, page or entity ID, revision, attribution and license. Carry a cursor only to the same query and caller. |
| Art | `met` | Public object lookup. Check rights again before showing an image through the host. Preserve the museum credit and record link even when an image is unavailable. |
| Project Management | `asana`, `trello`, `jira` | Choose the workspace project, board or Cloud site project independently. Recheck membership and version before assignment, card movement or a workflow transition. |
| Confluence | `confluence` | Bind the Cloud site, space and root page separately from Jira. Preserve drafts on page version conflicts. |
| Miro | `miro` | Select the team and board. Keep board content native and revalidate the target item before editing. |
| Lark | `feishu`, `lark` | Keep region, tenant, subject, approved folder and account client together. Do not transfer permissions between regions. |
| Bot Channels | `discord`, `telegram` | Bind one host-managed bot and authorized conversation. Recheck the sender, audience and subscription before sending. Only [local status](../specifications/v1/README.md#bot-status-widgets) is available to a Widget. |
| Blogger | `blogger` | Match the blog ID and domain. Check the draft version, audience and time zone before confirming publication. |
| Mastodon | `mastodon` | Bind the public HTTPS instance and stable local account. Review the audience and posting identity explicitly. |
| Health | `polar`, `googlehealth` | Start with no selected metrics. Require explicit consent for [native reports](../specifications/v1/README.md#native-health-reports). Preserve dates, time zones, devices, missing values and overlapping coverage. |
| Stripe | `stripe` | Use a restricted test credential and verify the sandbox account and mode. Only inspect records. No financial actions. |
| Shopify | `shopify` | Bind one canonical shop domain and user. Check inventory and order access independently. Protected order data requires additional review. |
| HubSpot | `hubspot` | Select the approved CRM account and reviewed MCP tool. Keep user and object permissions separate. |
| Xero | `xero` | Bind the selected organization. Preserve reporting period and currency. Keep accounting reconciliation read-only. |
| Website Analytics | `ga4`, `searchconsole`, `ga4agent`, `searchconsoleagent` | Use the GA4 account/property pair or exact Search Console site. Each Agent entry needs a distinct approved client and local-model grant. Compare intervals and time zones before displaying separate metrics. |
| Sentry | `sentry` | Bind the organization and project. Redact private event fields before display. |
| Movies & TV | `anilist` | Isolated review example only. Keep the public metadata route disabled and omit it from the ordinary package pending authorization and a reviewed host update. |
| WebDAV | `nextcloud` | Sign in to the selected deployment through the host. Bind one folder root. Authorize local file selection and saving separately. Preserve the existing WebDAV binding. |
| Calendar | `caldav` | Select one Nextcloud calendar and check the event version, recurrence and guest effects before changes. |
| Contacts | `carddav` | Select one Nextcloud address book. Preserve unrelated fields and refuse writes when the card cannot round-trip safely. |

Use the [operation table](../specifications/v1/service-group-routes.json)
to select a caller. Read access through a View gives no implicit Widget
or Agent access. In particular, the following rules apply on both clients.

* For Stripe, Shopify, HubSpot, Xero and Sentry, declare only read operations.
  Widget access is limited respectively to `overdue`, `low`, `due`, `week`
  and `trend`. None can read these services through an Agent. Keep amounts
  and source currencies separate. Never combine partial counts into a
  complete total.
* HubSpot `due` reuses only a recent foreground count, for up to 60 seconds
  on the same device and portal with unchanged authorization. Without it,
  show the sign-in or refresh prompt. A Widget never issues an MCP request.
* Xero requires an approved PKCE app link, a connected organization and
  separate reports access for profit and loss. Local unbinding of one
  organization differs from revoking the entire user connection.
* Search Console preserves the exact URL prefix or domain property selected
  in the native account controls. This selector cannot supply a request
  endpoint. Analytics and Search Console each have an optional Agent
  `compare` read with an independent account and local-model approval.
* For an approved external link, use a manual View action and a result
  column carrying the original reviewed field. The host verifies the row,
  target and permission and asks the user to confirm. Keep unsupported
  links as text. A Widget, Skill, cached snapshot or package-supplied URL
  cannot trigger the jump.

For the three Nextcloud entries, use separate host login flows and
selections. The same deployment and verified user ID do not authorize a
second collection. Confirm any changed path or instance again. Use exact
opaque versions for conditional writes. Preserve local changes and read
back remote state after a conflict or an interrupted request. The only
scheduled operation is a separately approved `refresh` per DAV source.
CardDAV `status` is Widget-only. Only the native `emails` action may start
an approved address handoff. Recheck the exact address and version before
delivery to a local draft or invitation preview. Saving a draft requires
storage approval. Neither path sends a message or adds a calendar event.

Use [the connector schema](../schemas/v1/service-groups.json) and
`serviceGroupConnectorIssue` from the [testing SDK](../sdk/testing/index.mts).
The four public sources omit `connections`. Instance-bound profiles declare
a fixed placeholder such as `https://nextcloud.invalid`. The host replaces
it only through verified setup. Never place an actual tenant, token, client
secret, approval or consent default in the archive.

When using the same API host as another service, match the connector ID,
connection and host profile exactly. On `https://www.googleapis.com`,
keep Drive, Calendar, Blogger and the two Search Console entries distinct.
The Search Console Agent contract is read-only with only the Agent caller.
Calendar alone among these entries permits scheduled refresh on this
origin. A matching hostname gives no permission to run another action.

Keep the existing Home Assistant profile for approved Hue or SmartThings
devices reached through that binding. Do not declare a new connection
for either platform. Last.fm has no active route.

## Implement one operation

1. Start with one read. For [new connector packages](development.md#add-or-migrate-connectors)
   set `minAidesVersion` to at least 0.8.6. Keep schema and execution
   at version 1 and follow the
   [host matrix](../specifications/v1/README.md#host-v1-operations). Use
   the smallest caller set and a closed, bounded projection. Include
   `read` and `outbound` for a remote read even without an account.
2. Bind a View and, when useful, a read-only Widget. Add the selection
   instructions in English and Simplified Chinese under
   `connector.ENTRY.resourceHint` for a resource selector. Use the exact
   manifest entry ID and keep the label free of interpolation arguments.
   Explain where to obtain a stable ID and show a synthetic example. Translate the
   instructions while preserving exact identifiers, units and versions.
3. Give the Skill examples of how to choose a source and clarify ambiguity.
   Check the actual Agent caller and [uses](../specifications/v1/README.md#data-uses).
   Where model use is unavailable, direct the user to the native View.
   A user may still decline an available caller. Keep the choice through
   reconnects and upgrades.
4. Add a separate mutation only when supported. Preview the source,
   account, resource, current version, intended change and external effects.
   Revalidate before sending. Confirm with the provider's receipt or a
   matching readback. Preserve the draft on a conflict. On uncertain
   delivery reconcile the original request before offering to retry.
5. Add [scheduled refresh](../specifications/v1/README.md#scheduled-service-refresh)
   only for a reviewed sync route. The SDK's `EcosystemSyncOperation`
   describes a scheduled read. Keep its caller `["automation"]`. Pair
   it with a separate, narrowly projected display operation. Examples
   include Zotero `refresh` and `cached`, Dropbox `refresh` and `recent`,
   and Reader `readerrefresh` and `readerstatus`. Show stale data explicitly.

## Review the integration

For a grouped source run the [offline connector checks](development.md#check-grouped-sources-offline).
Run the [action table exercise](development.md#check-an-action-table-offline)
for a standard table. The CLI `oauth` check also matches native tables for
Todoist, Linear, Airtable, Dropbox, Zoom and Trakt. It does not qualify
a separate MCP, manual, public or dedicated Workspace connection.
For every package inspect the complete capability set, including local
file access where required. Repeat validation on the canonical archive.

Use these repository tests for the protocol boundary.

~~~sh
node --test cli/test/ecosystem.test.mts cli/test/service-groups*.test.mts cli/test/isolated.test.mts cli/test/drive-contract.test.mts cli/test/drive-locales.test.mts cli/test/oauth-*.test.mts sdk/test/*.test.mts
~~~

Set `AIDES_DEBUG_SERVER` to the absolute path of a compatible debug host
for the [isolated install and upgrade cases](development.md#reproduce-an-isolated-installation).
Without the binary the host cases skip. For a new adapter add synthetic
tests on the host and check the following before requesting approval.

| Exercise | Required observation |
| --- | --- |
| Pair two clients, switch initiator, close a pending browser and revoke a completed login | The callback remains single-use on its initiator. Neither client can reuse withdrawn access. Local permission prompts stay on the target device. |
| Substitute a same-named account, another installation, scope or root between preview and submission | The old approval fails before dispatch. Original local data, disabled choices and other connections survive. |
| Change a tool descriptor, truncate a response, repeat a reply or remove a grant while streaming | No unreviewed tool call, alternate route or stale delivery. A dispatched mutation is reconciled. |
| Deny one purpose at a time and combine two sources with different expiry | Inspect actual recipients, storage, search, vector and automation activity. Restricted fragments never reach disallowed destinations. |
| Deliver overlapping pages, deletion, invalid cursor, partial scan, 429, interrupted commit, pause and restart | No duplicate rows, speculative deletion or client polling. Keep the last complete projection. Check account-wide backoff and request counts. |
| Run on an older peer, upgrade from the previous ZIP and roll back in an isolated workspace | Missing capability fails closed. Retained data and previously revoked permissions stay intact. |

Record the tested host and tools revisions, language coverage and sanitized
results. Separate implementation, isolated tests, approved live tests and
distribution approval in the review. Never infer permission to register a
client, sign, publish or use an actual account from a passing fixture.
