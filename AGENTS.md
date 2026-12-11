# Working in this repository

Read `CONTRIBUTING.md` and `docs/development.md` before changing the plugin.
Keep the plugin generic to MMSP: channel Base URLs, keys and real model IDs
belong to administrators, not to one provider.

- `plugin.js` is the only runtime source. Keep it synchronous, self-contained
  and under 1 MiB, with no imports, network calls, filesystem or environment access.
- `meta` must be a plain object literal. Nested values must also be literals.
  Do not reference constants from metadata, even for `models`.
- The community key is `shikelea_mmsp`. Once published, never change it.
- Match the plugin version, package version, both changelogs and root version tag.
- Both changelogs contain only their current version, using the official category order.
- Read the current official Plugin API, types and schema before changing hooks.
  The main branch now keeps these under `pluginkit/`; older tags may use `docs/plugin-api/`.
- Preserve explicit zero and false. MMSP documents null token counts as zero;
  omitted counts are invalid. Report usage, never vendor prices.
- Treat hook input as immutable. Keep conversation state in returned `state`;
  do not put request data or credentials in module globals.
- Preserve signed MMSP items and tool argument strings without reserializing numbers.
- Keep a nonempty literal setup-model list for rc.51 compatibility. Reject the
  setup marker for inference and leave relay model scopes unrestricted.
- Run `npm ci`, `npm run check`, `npm run test:host -- --binary <path>` and
  `npm run pack:release` before proposing a release. Do not report unrun checks as passed.
- Never commit real keys or local binaries. Root is the only marketplace plugin;
  `compat/` files repair previous private uploads and are not separate market releases.
- Preserve the repository's existing AGPL-3.0 license and the MIT attribution
  for earlier compatibility sources in `NOTICE` and `compat/LICENSE`.
- Ask the human before committing, tagging or pushing. Do not move a published tag.
