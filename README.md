# Aides components

Build a component locally with Node.js 24.12 or later. Aides runs the package without Node.js.
Use the [project template](https://github.com/Aides-Project/template-comp-repo)
and [create a repository](docs/publication.md#create-a-project) with the CLI.
[Verify GitHub About](docs/publication.md#verify-about), write the
[README and changelog](docs/publication.md#write-the-readme), then
[check a version](docs/publication.md#check-a-version) before tagging.

~~~sh
node cli/index.mts validate examples/writing
node cli/index.mts package examples/writing
node cli/index.mts verify dist/writing-1.0.0.zip dist/writing-1.0.0.zip.sha256
node --test cli/test/*.test.mts
~~~

For native presentations 3 and 4, keep English in `component/locales/en.json` and add
one file per optional language. Run `node cli/index.mts locales component`
to list coverage, untranslated keys and unused English messages.

See the [v1 contract](specifications/v1/README.md), [schema](schemas/v1/component.json)
and [runtime types](sdk/typescript/index.d.ts). Append --json for machine-readable output.

[Development and release guide](docs/development.md) · [Validation cases](conformance) · [Official catalog](registry/README.md) · [Contributing](CONTRIBUTING.md)

The official catalog uses a [signed envelope](specifications/registry/v2/README.md) and canonical ZIPs built from verified Git tags. Anyone can develop, test and distribute an independent component without a registry entry.

To add a Widget, [generate a page and check the final archive](docs/development.md#add-or-migrate-widgets).
Use localized synthetic samples and preview each size and state offline.

For a first official listing, review [repository discovery](registry/discovery.md)
and the [registration checklist](docs/publication.md#request-the-first-official-listing).
After public verification, [GitHub Releases](registry/showcase.md) document
published versions for subscribers without uploading installation packages.

Production installation uses the signed official catalog. For local testing, follow the [isolated debug walkthrough](docs/development.md#reproduce-an-isolated-installation).

For a component with [independent service sources](docs/services.md#grouped-sources),
[check an example package offline](docs/development.md#check-grouped-sources-offline).
It includes a public query, a selected project and a native-only result.

For an external account, [choose a connection](specifications/oauth/v1/README.md#choose-a-connection).
A standard OAuth profile supports one fixed read from a View.
Run the [offline reference checks](docs/development.md#check-a-standard-oauth-reference).
Built-in providers have [separate approval requirements](specifications/oauth/v1/README.md#dedicated-services).
For GitHub, keep [PAT and GitHub App bindings](specifications/v1/README.md#github-pull-request-inspection)
separate and [test partial access](docs/development.md#test-github-pull-details-offline).

For device-bound Apple services, see the [Apple v1 contract](specifications/v1/README.md#apple-services),
[operation table](specifications/v1/apple-routes.json) and
[offline declaration example](docs/development.md#declare-an-apple-service).

For Google Drive, review the separate [View and Agent contracts](specifications/v1/README.md#google-drive-services)
and [check both declarations offline](docs/development.md#check-google-drive-declarations-offline).
