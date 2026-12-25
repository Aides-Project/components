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
