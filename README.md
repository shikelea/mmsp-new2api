---
locale: en
translations:
  zh-CN: README.zh-CN.md
---
# MMSP for New API

Connect MMSP conversation APIs to New API through OpenAI Chat Completions and Responses. Each channel supplies its own MMSP Base URL and API key; the plugin is independent of any particular upstream provider.

Community plugin: **`shikelea_mmsp`**, version **1.0.0**. Repository: [shikelea/mmsp-new2api](https://github.com/shikelea/mmsp-new2api). Chinese guide: [中文说明](README.zh-CN.md).

## Channel setup

1. Use a New API root account to install the plugin from the community marketplace or upload the root **`plugin.js`** in **Task Plugins** (`/task-plugins`). Activate and enable it.
2. Add a **Task Plugin** channel, type **61**, and bind **MMSP / `shikelea_mmsp`**. No Advanced Custom route JSON is needed.
3. Set **Base URL** to your upstream's MMSP API prefix. There is no default. For example, `https://mmsp.example.com/api/v1`; Penguin Go's supplied address is `https://go.penguin.ooo/api/v1`.
4. Set **Key** to the upstream API key, without the `Bearer ` prefix. The gateway adds Bearer authentication.
5. Fetch the upstream model list and select the conversational models you need, or enter their real IDs. **Remove `mmsp-fetch-models-first`** from the model field. It is a setup marker for an rc.51 UI bug and cannot be called.
6. Set the channel group and enable the channel. Configure input, output and cache pricing for each model in New API, then test it.

The gateway joins `/stream` and `/models` to the Base URL, preserving its complete API prefix. Do not include either endpoint in Base URL. The upstream must be reachable from the gateway server or container.

This uses the provider part of Plugin API v1 and targets New API rc.51 and newer hosts that support these converter hooks. See [verification](docs/verification.md) for the exact versions and checks completed. Node.js is only needed to develop this repository; the gateway needs no npm packages or separate proxy service.

## Models and endpoints

| Gateway endpoint | Upstream endpoint | Support |
| --- | --- | --- |
| `POST /v1/chat/completions` | `POST /stream` under Base URL | Text, image input, reasoning and function tools; streaming and non-streaming |
| `POST /v1/responses` | `POST /stream` under Base URL | Full-history Responses, image input, reasoning and function tools; streaming and non-streaming |
| Channel model discovery | `GET /models` under Base URL | Convert the upstream list into OpenAI model entries |

Real model IDs come from the upstream. The plugin does not hardcode vendor model families or impose a static model allowlist. Only enable conversational text, vision-understanding and reasoning models; specialized image, audio, video and embedding endpoints are not implemented. Model discovery preserves `owned_by` when supplied, falling back to `mmsp`.

The upstream must implement MMSP `messages` / `config`, ordered `.delta` / `.done` content groups and a final `stop` event. Upstreams using a different private protocol need separate adaptation.

## Billing

This is a synchronous provider converter, not an asynchronous task driver. It returns OpenAI usage facts and uses New API's **ordinary model token prices**, without a task `usageSchema` or plugin billing expression. It never calculates prices or imports vendor pricing.

| MMSP field on final `stop` | Meaning | OpenAI Chat usage |
| --- | --- | --- |
| `prompt_tokens` | Uncached input tokens | Part of `prompt_tokens` |
| `cached_tokens` | Cached input tokens | Included in `prompt_tokens` and reported as `prompt_tokens_details.cached_tokens` |
| `thoughts_tokens` | Reasoning output tokens | Included in `completion_tokens` and reported as `completion_tokens_details.reasoning_tokens` |
| `response_tokens` | Answer output tokens | Part of `completion_tokens` |

Input equals `prompt_tokens + cached_tokens`; output equals `thoughts_tokens + response_tokens`; total equals input plus output. Responses uses the corresponding `input_tokens`, `output_tokens` and detail fields. Configure cache-read pricing and the output ratio for reasoning as appropriate to the actual model. Do not add reasoning tokens a second time.

Counts are read once from `stop`, never accumulated from deltas. MMSP defines explicit `null` counts as zero. Omitted, negative, fractional or overflowing counts are rejected; the plugin does not fabricate usage for a malformed final event. Fetching a model list incurs no inference usage.

## Request examples

Clients use the **New API gateway address and New API token**. The upstream MMSP key stays in the channel. Replace `YOUR_UPSTREAM_MODEL_ID` with a real enabled model ID, or a configured public model alias.

```bash
curl https://gateway.example.com/v1/chat/completions \
  -H "Authorization: Bearer sk-..." \
  -H "Content-Type: application/json" \
  -d '{"model":"YOUR_UPSTREAM_MODEL_ID","messages":[{"role":"user","content":"Say hello"}],"stream":false}'
```

```bash
curl https://gateway.example.com/v1/responses \
  -H "Authorization: Bearer sk-..." \
  -H "Content-Type: application/json" \
  -d '{"model":"YOUR_UPSTREAM_MODEL_ID","input":"Say hello","stream":false}'
```

For streaming, set `stream` to `true` and use `curl -N`. For an OpenAI SDK, use `https://gateway.example.com/v1` as its Base URL. These are ordinary relay endpoints; there is no `/v1/tasks/shikelea_mmsp` polling workflow.

## Conversation fidelity and limits

MMSP may return signed reasoning or tool metadata needed in the next turn. For **Responses**, preserve every item in `response.output`, including reasoning items with `encrypted_content`, and include them in the next full-history `input`. For **Chat**, preserve the assistant message's `annotations`; streaming clients must collect `delta.annotations`. Clients dropping these fields may fail later turns on signature-requiring models.

The `mmsp_v1.` capsule is base64url conversation data, not additional encryption. Treat it like message content. It contains no API key, and the plugin keeps no cross-request conversation cache.

Supported controls include token caps, temperature, reasoning effort, prompt cache key, JSON function tools and tool choice. Tools execute in the client. Non-default `top_p`, nonzero penalties, stop sequences, multiple choices, log probabilities and strict JSON-schema output are rejected because there is no equivalent generic MMSP control.

Server-side `previous_response_id` storage, background Responses, hosted/custom tools, media generation, embeddings and native Anthropic/Gemini/Realtime/WebSocket endpoints are not implemented.

## Migrating previous manual uploads

Earlier local packages used `mmsp` or `penguin-mmsp`, without the community author prefix. **`shikelea_mmsp` is a new plugin key**: install it as a new plugin, not as a version of either old key. Back up channel settings, then rebind a channel and verify its Base URL, real model list, key, group and pricing. Switching providers prefills the model field; fetch real models and remove the setup marker before saving.

If an old enabled plugin makes “更换提供商” show “糟糕，出错了”, apply the matching [legacy compatibility repair](compat/README.md) first. One old entry can crash the entire rc.51 picker. After all channels are migrated and tested, disable the old plugin.

## Development and publication

Run `npm ci` and `npm run check`. Then use `npm run test:host -- --binary /path/to/new-api` to run the official host lint and fixture tests. The marketplace reads the root `plugin.js`, README and changelogs from tag **`v1.0.0`**. Submit **`shikelea/mmsp-new2api`** in the community page after the tag is approved and pushed.

See [development](docs/development.md), [contribution guide](CONTRIBUTING.md), [verification](docs/verification.md) and [release checklist](docs/releasing.md). The official development skill can be installed with `npx skills add https://github.com/QuantumNous/skills --skill newapi-plugin-dev`.

## References

- [MMSP introduction](https://mmsp.penguin.ooo/zh/docs/introduction/), [streaming](https://mmsp.penguin.ooo/zh/docs/streaming/), [fidelity](https://mmsp.penguin.ooo/zh/docs/fidelity/) and [usage](https://mmsp.penguin.ooo/zh/docs/usage/)
- [Current Plugin API](https://github.com/QuantumNous/new-api/blob/main/pluginkit/v1.md), [types](https://github.com/QuantumNous/new-api/blob/main/pluginkit/v1.d.ts) and [schema](https://github.com/QuantumNous/new-api/blob/main/pluginkit/v1.schema.json)
- [Official development guide](https://docs.newapi.ai/zh/docs/plugins/development) and [community marketplace](https://www.newapi.ai/zh/community)

Independent community integration under [AGPL-3.0](LICENSE). Earlier manual-upload compatibility files retain their [MIT license](compat/LICENSE); see [NOTICE](NOTICE).
