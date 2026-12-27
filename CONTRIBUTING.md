# Proposing changes

Follow [the maintainer checklist](AGENTS.md). Describe public behavior and compatibility, include valid and invalid examples, test offline, and document verification steps. Share synthetic minimal reproductions only. Report security-sensitive findings privately to maintainers. Independent components need no listing to work.

## Component documentation and releases

Follow the [creator guide](docs/publication.md) for the project template,
GitHub About, README and changelog. Include the source revision, CLI checks
and any language fallbacks with your review. When changing publication
rules, update the [shared examples](conformance/publication), parser tests
and consumers together. Keep legacy reads separate from new tag checks.

For a first listing, include the numeric repository identity and
[registration evidence](docs/publication.md#request-the-first-official-listing).
Treat registry publication and [GitHub history](docs/publication.md#verify-public-history)
as separate operations. Never include credentials or private test data.

For a Widget, follow [the authoring guide](docs/development.md#add-or-migrate-widgets).
Include entry IDs, source and ZIP checks, sample languages, required host
version and preview results at each size and state. Identify any missing
native checks. Keep private data out of samples and fixtures.

## Managed services

Include the [source binding](docs/services.md#source-bindings), caller and
effect matrix, resource selection, allowed data uses and any provider
review still required. Describe how to cancel, disconnect, preserve user
data and reconcile an interrupted change. Supply a synthetic read and
denial, a write with readback if supported and a recovery case for sync.
Run the [offline and host checks](docs/services.md#review-the-integration).
Report simulated, isolated-host and approved live results separately.
