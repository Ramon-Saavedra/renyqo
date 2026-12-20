# Task 03 — Provider member identity platform integration

Extends the Phase 4.5.11 identity presentation from Task 01 using the merged
Task 02 contracts. Presentation is read-only and resource scoped.

## Inspected contracts and consumers

| Contract                                                 | Existing frontend path                                                                  | Integration                                                                                                                    |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| GET /provider/listings and /provider/listings/overview   | provider-listings-overview compact schema and mapper → ListingOverviewItem → ListingRow | Current responsible member below the address                                                                                   |
| The same overview model                                  | provider-dashboard mapper → DashboardObject → SelectedObjectCard                        | Current responsible member below the address                                                                                   |
| The same dashboard model                                 | ListingMatrix → existing ListingPreviewContent                                          | Current responsible member in the existing preview; no employee label added to matrix cells                                    |
| GET /provider/listings/:id                               | mapProviderListingDetail → ListingDetail → DetailHead                                   | Current responsible member below the address                                                                                   |
| GET /provider/listings/:id/application-overview          | No existing frontend consumer found                                                     | Deferred until that consumer exists; no speculative API call                                                                   |
| GET /provider/applications/:id/verification-requirements | Existing WorkflowSession rounds load → useDocumentMetadata → DocumentRows               | Replaces the previous rounds-only document-requests read with one paginated batch shared by round labels and decision metadata |

All five new placement decisions were explicitly approved. Verification decisions
show outcome, historical actor and Berlin-local date beneath the existing file
status. File acknowledgement and verification outcome remain separate concepts.
No decision controls, team selectors or new product sections are introduced.

## Reuse and isolation

ProviderMemberIdentity, AppIcon/Hexagon, the 17 approved inks, current/historical
adapters, identity schemas, workspace context, request client, provider options,
workflow session, document status/actions, typography and timestamp formatter
are reused. ListingResponsibility is a small shared domain composition for the
four approved placements; useMemberViewer derives the viewer without I/O.
DocumentDecisionMetadata composes the existing historical presentation and date
formatter. No additional CSS, palette or member lookup is introduced.

Current responsibility follows the authorized live membership. Explicit null or
invalid overview presentation must not fall back to a potentially stale detail
response; older compact payloads lacking the field may use already-fetched facts.
Unknown colors retain the validated name with neutral ink. Invalid or foreign
workspace identities use the established unavailable label.

Historical attribution uses only decision.actor snapshot V1. Captured names and
colors survive later rename, suspension or removal; current profiles are never
joined. Unsupported, system, Applicant, malformed and legacy actors remain
neutral, without invented names or colors. No decision means no metadata.

The document metadata request uses limit=100 and lifecycleState=ALL, with one
request per page, cursor-cycle protection and ID deduplication. No per-document
or per-member requests occur. Abort and generation-key checks prevent late
responses from crossing application, workspace or membership boundaries. An
unavailable batch omits optional metadata while existing document actions remain.
Applicant consumers and audience schemas are unchanged.

## Responsive layout and contrast

The approved correction removes only ListingRow's global archived opacity.
Existing secondary title/stat colors, the ARCHIVIERT pill, zero-active count,
hover elevation, focus and selected rings remain. The existing lg breakpoint
keeps header metadata stacked on tablet, avoiding a collapsed responsibility
label. No global tokens or approved inks change.

The shared browser contrast measurement composites actual ancestor backgrounds
and opacity. It is reused by both messaging and platform checks. The archived
dark-row identity improved from 3.37:1 to 5.14:1. The accepted six-variant run
measured all 17 inks on each new surface and interaction state: minimum 5.14:1.
Names and decorative hexagons use the same ink; color is never the sole identity.
Long names wrap, timestamps and self markers stay neutral, and forced colors
retain the name/icon relationship.

## Reproduce validation

Use the normal checkout with dependencies resolved locally. Build without
changing Next configuration or dependency versions:

```powershell
$env:NEXT_PUBLIC_API_URL = 'http://127.0.0.1:43119'
$env:NEXT_PUBLIC_SITE_URL = 'http://127.0.0.1:43120'
npm run build
$env:E2E_OUTPUT_DIR = '.tmp/task03-identity/browser'
node e2e/scripts/provider-member-platform.mjs
$env:E2E_OUTPUT_DIR = '.tmp/task03-identity/browser-resilience'
node e2e/scripts/provider-member-platform.mjs --resilience
$env:E2E_OUTPUT_DIR = '.tmp/task03-identity/messaging-browser'
node e2e/scripts/provider-team-messaging.mjs
npm test -- --maxWorkers=2
npm run typecheck
npm run lint
npm run format:check
```

The platform run covers 1440, 820 and 390 CSS pixels in light/dark mode, all five
approved locations, archived/active rows, hover, keyboard focus, selected archive
state, long names and overflow. The focused resilience run also checks live
resizing, forced colors, missing/foreign current identity and legacy decisions.
Existing messaging scenarios cover D1/D2, first reader, retry, sending, activity,
and Applicant agency-only identity. Output stays under ignored .tmp directories.

These are synthetic frontend tests against the production standalone server,
with three authorized Provider fixture members. They do not prove live backend
authorization, database persistence or Cross-Stack acceptance. The archive row
is an explicit synthetic client state; the default backend listing query can
exclude retired resources. No Docker resources or persistent E2E database are
used. Task 06 is the historical implementation milestone. Current Cross-Stack
acceptance is the Phase 07 operator gate (`--suite phase3b`, thirty scenarios
on recorded source identities); these synthetic checks do not establish it.
The persistent E2E database reconciliation belongs to historical Task 05A.

Backend and frontend independently retain the reviewed 17-entry golden contract.
Current ordered identifier/light/dark SHA-256:
9f32b5353ef7c19daaebc512208f1bc7b9e295b3b0b32e95f8b31d3346a3a57b.
There is no automatic cross-repository generation or synchronization.
