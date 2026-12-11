# Working in this repository

- Read `CONTRIBUTING.md` before changing the plugin and the official contract before changing hooks.
- Keep `plugin.js` synchronous and self-contained. Metadata must contain only literals.
- The fixed community key is `shikelea_mmsp`. Keep upstream settings generic to MMSP.
- Treat hook input as immutable; keep request data in returned state, never module globals.
- Preserve signed history, exact tool argument strings, explicit zero and false.
  MMSP defines null token counts as zero; missing counts are invalid. Report usage, never prices.
- Keep the nonempty literal setup-model list for rc.51 and reject the marker for inference.
- Match versions across metadata, package, lockfile, both changelogs and the release tag.
- Run the checks in `CONTRIBUTING.md` before proposing a release. Never commit keys or local binaries.
- Installation archives contain only `plugin.js`, bilingual README/CHANGELOG files, `LICENSE` and `NOTICE`.
- Preserve the existing AGPL-3.0 license and the full earlier MIT notice in `NOTICE`.
- Ask the owner before committing, tagging or pushing. Never move a published tag.
