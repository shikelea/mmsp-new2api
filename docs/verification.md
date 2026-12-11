# Verification record

Date: 2026-12-11 (Asia/Shanghai). Plugin: **`shikelea_mmsp` 1.0.0**.

## Results

| Check | Result |
| --- | --- |
| `npm ci` with the committed lockfile | Passed |
| `npm run check` | Passed: literal manifest, English/Chinese release documents and 29 Node tests |
| Release tag precheck for `v1.0.0` | Passed |
| Official rc.51 executable: `plugin lint plugin.js` | `plugin shikelea_mmsp@1.0.0 is valid` |
| Official rc.51 executable: `plugin test plugin.js --fixture fixture.json` | `plugin fixture passed: 32/32 cases` |
| Official rc.52 executable: lint and fixture test | Valid plugin; `32/32` cases passed |
| Manifest JSON Schema | Passed against rc.51, rc.52 and the current main schema |
| CI workflow YAML and local commands | Parsed; local commands passed |
| Release ZIP | Built and all files round-tripped; SHA256 manifest included |

Both official Windows executables were downloaded from the QuantumNous/new-api
release assets. Their sizes and SHA256 digests matched the release metadata
before execution:

| Host | Bytes | SHA256 |
| --- | --- | --- |
| `v1.0.0-rc.51` | 145142784 | `ad86aa5cd09176f141d1a9f8f32b5c566d3aea5817185ba9ae8c877185589060` |
| `v1.0.0-rc.52` | 145709568 | `9971be7b60c1bdbc829106be0a33a1da2096b8bceb21489841c4fc8b07724559` |

The latest release API reported rc.52 during preparation. Current contract files
were read from `pluginkit/` on main, whose commit was
`bdad0460966bd8f20c3931d6d2b04f7f602b450a`. The requested old main
`docs/plugin-api/v1.*` paths returned 404; the remaining README explicitly points
to `pluginkit/`. The installed official `newapi-plugin-dev` skill, development
guide and official plugin release-file examples were also consulted.

## Coverage

The Node tests cover Chat and Responses request conversion, images, controls
including zero and false, function tools, exact large-integer argument strings,
delta/done deduplication, multi-tool indexes, full signed history replay,
request isolation, Responses SSE ordering, completion state, usage, error statuses,
invalid inputs and premature EOF.

The 32 portable host fixtures independently exercise:

- Real upstream model IDs winning over public aliases on both endpoints.
- Invalid token caps, unsupported stateful Responses and setup-marker rejection.
- Model-list conversion and malformed model discovery.
- Documented finish reasons `stop`, `length`, `tool_call` and `unknown`, with
  unexpected reason values and event types rejected. There is no task status
  mapping because this plugin has no asynchronous task part.
- Successful Chat and Responses final bodies, length truncation, in-stream and
  HTTP failures, missing state and EOF.
- Cache/reasoning accounting, explicit zero, MMSP-defined null and omitted
  count rejection.
- Streaming finish/usage/DONE output and idempotence after completion.
- Signed Chat and Responses history, large-integer argument bytes and the
  host's base64url encoding of UTF-8 fidelity data.

The release-file precheck parses JavaScript without executing metadata,
rejects variable references in `meta`, and validates Markdown/YAML structure,
front matter, version consistency, category order and translations. It includes
negative tests for the previous variable-valued manifest, hidden HTML, images,
invalid links, nested entries and version/category drift. It is not the site's
own private marketplace validator.

## Still requires deployment verification

- No authenticated upstream request or paid inference was made; no upstream key
  or target deployment access was supplied.
- The rc.51 provider-picker data contract was reproduced from its source, but
  the complete frontend was not mounted or clicked in a running gateway.
- GitHub Actions has not run remotely; the repository contents are awaiting
  approval to commit, tag and push.
- No community submission or marketplace acceptance has occurred.

The remote repository's initial commit contains an AGPL-3.0 LICENSE. Local
development is based on that commit and preserves its license unchanged.
Earlier MIT source attribution and compatibility-file licensing are retained
in `NOTICE` and `compat/LICENSE`.

The earlier private packages had only Node/schema checks. This repository's
official host lint and fixture runs close that runtime-loading gap, but do not
establish end-to-end behavior of a particular gateway, MMSP server or client.
Use the live smoke-test steps in [development](development.md) before offering
a new upstream/model combination to users.
