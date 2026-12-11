# Releasing

The marketplace plugin is the root `plugin.js` only.

| Field | Value for this release |
| --- | --- |
| Owner | `shikelea` |
| Plugin key | `shikelea_mmsp` |
| Plugin version | `1.0.0` |
| Root tag | `v1.0.0` |
| Community repository path | `shikelea/mmsp-new2api` |

## Prepare

1. Read the current official rules for Usage guide, Changelog and Marketplace
   checks. Keep the repository public and under the linked `shikelea` account.
2. Keep `meta` entirely literal. Match `meta.version`, `package.json`, the lockfile,
   both changelog metadata blocks and the single changelog version heading.
3. Replace both changelogs with notes for this version only. Keep translated
   category names and order identical. Explain required migration actions.
4. Run `npm ci`, `npm run check`, the official host lint/fixture checks and
   `npm run pack:release`. Inspect `docs/verification.md` for any unverified scope.
5. Review `git diff` and untracked files. Include no API keys, local binaries,
   node_modules or generated archives. Verify translations are beside `plugin.js`.
6. Obtain the owner's explicit approval for the concrete commit, tag and push.

## Publish after approval

Commit the prepared files, create the matching root version tag and push the
branch and tag. The owner must have write access to the target repository.
If the configured GitHub identity lacks permission, use the owner's authorized
identity or collaborator access; do not silently publish to another repository.

Then the owner submits **`shikelea/mmsp-new2api`** in
[the community page](https://www.newapi.ai/zh/community). A linked GitHub account
and verified email are required. Inspect any market rejection for its file,
line and rule. Do not claim acceptance until the market reports it.

The Actions workflow checks tags but does not create releases or push commits.
No automation bypasses the human approval step.

## Next versions

Keep `shikelea_mmsp` forever after the first accepted release. Bump the version,
write only the new version's notes, repeat the checks, then request approval
before committing, tagging and pushing. Never move an accepted tag or replace
the source of a published version.
