---
changelogVersion: 1
plugin: shikelea_mmsp
version: 1.0.0
locale: en
translations:
  zh-CN: CHANGELOG.zh-CN.md
---
# Changelog

## [1.0.0]

### Added

- Connect independent MMSP upstreams through per-channel Base URLs and API keys.
- Call conversational models through `/v1/chat/completions` and `/v1/responses`, with streaming and non-streaming replies, image input, reasoning and function tools.
- Fetch real upstream models through `/models` and preserve signed conversation items for clients that replay annotations or Responses output.
- Report cached input and reasoning output in OpenAI usage fields for ordinary New API model pricing.

### Fixed

- Keep a nonempty setup-model list to avoid the rc.51 provider-picker null-list crash, and reject the setup marker for inference.
- Reject missing token-count fields instead of silently treating them as zero; explicit MMSP null counts remain zero as specified by the protocol.

### Migration

- Install `shikelea_mmsp` as a new plugin when migrating manual `mmsp` or `penguin-mmsp` uploads, then rebind channels and verify their Base URLs, real models, keys and groups before disabling the old plugin.
- Apply the matching legacy repair if an enabled old upload still crashes the rc.51 picker; remove `mmsp-fetch-models-first` from the channel model list before saving.
