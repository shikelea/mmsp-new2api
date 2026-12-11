# Development

The runtime is the root `plugin.js`; it has no external dependencies. Keep MMSP
upstream addresses, keys, model IDs and prices configurable per channel.

Use Node.js 22 or newer for development:

```bash
npm ci
npm run check
npm run test:host -- --binary /path/to/new-api
npm run pack:release
```

Download the host from [official releases](https://github.com/QuantumNous/new-api/releases).
`tests/fixture.json` runs locally without upstream credentials. CI checks
rc.51 and rc.52. Host tests do not establish live gateway or upstream behavior.
The installation archive excludes all development tools and tests.

Before changing hooks, read the [API specification](https://github.com/QuantumNous/new-api/blob/main/pluginkit/v1.md),
[types](https://github.com/QuantumNous/new-api/blob/main/pluginkit/v1.d.ts),
[schema](https://github.com/QuantumNous/new-api/blob/main/pluginkit/v1.schema.json)
and [MMSP documentation](https://mmsp.penguin.ooo/zh/docs/introduction/).

For a release, match the manifest, package, lockfile and both changelogs, then
tag `v<version>`. Submit `shikelea/mmsp-new2api` to the community marketplace.
Obtain the owner's approval before committing, tagging or pushing; never move
a published tag. Preserve the AGPL license and the attribution in `NOTICE`.
