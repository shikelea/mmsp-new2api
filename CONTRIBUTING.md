# Contributing

This repository publishes the generic MMSP provider plugin `shikelea_mmsp`.
Keep provider addresses, credentials, model IDs and prices configurable by
gateway administrators. Submit changes through an issue or pull request with
a concrete MMSP request/response example stripped of credentials.

Read [development](docs/development.md) and the current official Plugin API
before editing hooks. Run:

```bash
npm ci
npm run check
npm run test:host -- --binary /path/to/new-api
npm run pack:release
```

The Node suite checks conversions and the community release-file contract.
The host suite uses the real New API executable to compile and replay
`fixture.json`; fixtures send no upstream requests. A change to signed history,
usage or an upstream field needs a regression that checks its intended behavior.

Use [the official skill](https://github.com/QuantumNous/skills/tree/main/skills/newapi-plugin-dev)
when available. The sources of truth are linked from the development guide.
Do not copy a task-driver pattern into this provider-only plugin: no task
polling, task usage schema or `parseTaskResult` is required.

Keep `meta` entirely literal. Never put test credentials or machine-specific
paths into source, docs, fixtures or logs. Keep published versions immutable;
follow [releasing](docs/releasing.md) for a new version.

Maintainers and coding agents must obtain the repository owner's approval
before committing, tagging or pushing during assisted release work.
