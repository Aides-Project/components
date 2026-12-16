# Aides components

Build a component locally with Node.js 24.12 or later. Aides runs the package without Node.js.
Use the [project template](https://github.com/Aides-Project/template-comp-repo) for a new repository.

~~~sh
node cli/index.mts validate examples/writing
node cli/index.mts package examples/writing
node cli/index.mts verify dist/writing-1.0.0.zip dist/writing-1.0.0.zip.sha256
node --test cli/test/*.test.mts
~~~

See the [v1 contract](specifications/v1/README.md), [schema](schemas/v1/component.json)
and [runtime types](sdk/typescript/index.d.ts). Append --json for machine-readable output.

[Development and release guide](docs/development.md) · [Validation cases](conformance) · [Official index](registry/index-v1.json) · [Contributing](CONTRIBUTING.md)

The official index is empty until verified immutable releases are available. Anyone can develop, test and distribute an independent component without a registry entry.
