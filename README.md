---
locale: en
translations:
  zh-CN: README.zh-CN.md
---
# MMSP for New API

Connect any MMSP upstream to New API through OpenAI-compatible Chat Completions and Responses. Plugin key: **`shikelea_mmsp`**. [中文说明](README.zh-CN.md).

## Setup

1. Install from the community marketplace, or upload **`plugin.js`** in New API's plugin management and enable it. This is the only file to upload.
2. Create a **Task Plugin** channel (type **61**) and select **MMSP**.
3. Set **Base URL** to your upstream's MMSP API prefix, for example `https://mmsp.example.com/api/v1`. There is no default address. Do not append `/stream` or `/models`.
4. Set **Key** to the upstream API key, without `Bearer `.
5. Fetch and select real upstream models. Remove **`mmsp-fetch-models-first`** from the model field; it is only a setup placeholder.
6. Set the channel group and model prices, enable the channel and test it.

No Advanced Custom configuration, Node.js or separate service is needed on the gateway. Validated with New API **v1.0.0-rc.51 and rc.52**. If an earlier manual upload crashes the rc.51 provider picker, disable that old plugin in plugin management, then rebind its channels to MMSP.

## Supported interfaces

| New API interface | MMSP upstream |
| --- | --- |
| `POST /v1/chat/completions` | `POST /stream` |
| `POST /v1/responses` | `POST /stream` |
| Channel model discovery | `GET /models` |

Both conversation interfaces support streaming, non-streaming, text, image input, reasoning and function tools. Use real conversational model IDs supplied by the upstream. Media generation, embeddings and server-side `previous_response_id` history are unsupported.

For signed multi-turn conversations, preserve the assistant's Chat `annotations` (including streaming `delta.annotations`) or all Responses `output` items and send them back with the next turn's full history. Tools execute in the client.

## Billing

Configure ordinary per-model input, output and cache-read token prices in New API. The plugin reports usage only.

| MMSP usage field | Billing quantity |
| --- | --- |
| `prompt_tokens` | Uncached input tokens |
| `cached_tokens` | Cached input tokens, included in total input and cache-read details |
| `thoughts_tokens` | Reasoning tokens, included in total output and reasoning details |
| `response_tokens` | Answer output tokens |

Total input is `prompt_tokens + cached_tokens`; total output is `thoughts_tokens + response_tokens`. Do not bill reasoning a second time. Model discovery uses no inference tokens.

## Example

Use your **New API address and token**. The MMSP key stays in the channel.

```bash
curl https://gateway.example.com/v1/chat/completions \
  -H "Authorization: Bearer sk-..." \
  -H "Content-Type: application/json" \
  -d '{"model":"YOUR_UPSTREAM_MODEL_ID","messages":[{"role":"user","content":"Hello"}],"stream":false}'
```

For Responses, call `/v1/responses` with `{"model":"YOUR_UPSTREAM_MODEL_ID","input":"Hello"}`. Set `stream` to `true` for streaming. OpenAI SDK Base URL: `https://gateway.example.com/v1`.

[MMSP documentation](https://mmsp.penguin.ooo/zh/docs/introduction/) · [AGPL-3.0](LICENSE) · [Notices](NOTICE)
