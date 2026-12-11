# Development

## Contract and sources

The plugin implements the **provider** part of Plugin API v1, with three
conversion hooks: `convertRequest`, `convertResponse` and `convertStreamEvent`.
It is not an asynchronous task plugin and has no submit/query status mapping.
Unknown MMSP event types or finish reasons fail explicitly instead of becoming
a successful or in-progress response.

Read these before changing the implementation:

- [Current API reference](https://github.com/QuantumNous/new-api/blob/main/pluginkit/v1.md),
  [types](https://github.com/QuantumNous/new-api/blob/main/pluginkit/v1.d.ts) and
  [schema](https://github.com/QuantumNous/new-api/blob/main/pluginkit/v1.schema.json).
- [Official development guide](https://docs.newapi.ai/zh/docs/plugins/development)
  and [official examples](https://github.com/QuantumNous/new-api-plugins/tree/main/plugins/tasks).
- [MMSP introduction](https://mmsp.penguin.ooo/zh/docs/introduction/),
  [messages](https://mmsp.penguin.ooo/zh/docs/messages/),
  [streaming](https://mmsp.penguin.ooo/zh/docs/streaming/),
  [fidelity](https://mmsp.penguin.ooo/zh/docs/fidelity/) and
  [usage](https://mmsp.penguin.ooo/zh/docs/usage/).

As of 2026-12-11, `docs/plugin-api/README.md` points to `pluginkit/` on the
main branch. rc.51 keeps the older `docs/plugin-api/v1.*` files. Use the
applicable location for each pinned tag; a 404 at the old main URL is not
permission to guess the contract.

The official skill was installed with:

```bash
npx skills add https://github.com/QuantumNous/skills --skill newapi-plugin-dev
```

## Local checks

Use Node.js 22 or newer. Development dependencies only parse JavaScript and
Markdown/YAML; nothing is imported by uploaded `plugin.js`.

```bash
npm ci
npm run check
```

`scripts/check-release.mjs` statically reads the metadata with Acorn, rejecting
variable references, calls, spreads and template literals. It checks the
author prefix, fixed key, versions and provider shape, then parses both
README and CHANGELOG translations using YAML and CommonMark/GFM. It checks
front matter, headings, category order, entry shape, links and prohibited
HTML/images. This is a local precheck; the community market remains authoritative.

`tests/plugin.test.mjs` freezes hook input and checks conversion behavior,
signed history, tool argument bytes, SSE completion, token accounting,
request isolation and portable fixtures. `tests/provider-picker.test.mjs`
models the rc.51 null-list consumer boundary, not a mounted React UI.
`tests/marketplace.test.mjs` prevents the literal-manifest and release-file
mistakes from returning.

## Official host validation

Download the platform executable from [official releases](https://github.com/QuantumNous/new-api/releases)
and compare its SHA256 with the release asset digest or checksum file before
running it. Keep local binaries outside Git or in ignored `.tools/`.

```bash
npm run test:host -- --binary /path/to/new-api
```

This runs exactly:

```bash
new-api plugin lint plugin.js
new-api plugin test plugin.js --fixture fixture.json
```

Docker is an alternative:

```bash
docker run --rm -v "$PWD:/work" calciumion/new-api:latest plugin lint /work/plugin.js
docker run --rm -v "$PWD:/work" calciumion/new-api:latest plugin test /work/plugin.js --fixture /work/fixture.json
```

The CI downloads official executables for rc.51 and rc.52 with verified hashes.
Fixtures contain no credentials or network requests. Request descriptors are
deterministic: response identity is initialized when processing the first
response event, so a mapped-model request can be compared exactly by the host.

## Protocol invariants

- Upstream `POST /stream` always uses SSE. For a non-streaming OpenAI client,
  return one accumulated JSON body when the valid final `stop` arrives.
- Route `/v1/models` calls the actual upstream and uses only `convertResponse`.
- Resolved `request.model` wins over a client alias in `request.body.model`.
- Preserve complete `.done` items and `fidelity` in the original order. Do not
  parse and reserialize tool argument strings, which may contain large integers.
- Only a valid stop completes a stream. Unknown events, unknown finish reasons,
  malformed content groups, interrupted streams and missing usage fail clearly.
- MMSP explicitly defines `null` token counts as zero. Missing count fields are
  invalid; never invent them. Cache tokens are part of input, reasoning tokens
  are part of output, and each quantity is included once.
- `meta.models` contains a literal setup marker to avoid rc.51's null-list UI
  bug. Relay routes have no model scope and still serve real upstream IDs. The
  marker must be rejected before any inference request is returned.

## Live smoke test

Host lint and fixtures do not send real requests. With a separate test channel
and actual upstream access, activate the plugin, open the provider picker,
fetch real models and test Chat plus Responses in both streaming modes. Check
actual usage and pricing logs, then complete a tool-call/result turn with any
model requiring signatures. Keep credentials out of bug reports.
