---
locale: zh-CN
---
# MMSP 接入 New API

将任意 MMSP 上游接入 New API，通过 OpenAI 兼容的 Chat Completions 和 Responses 调用。插件标识：**`shikelea_mmsp`**。

## 安装配置

1. 从社区市场安装，或在 New API 插件管理中上传 **`plugin.js`** 并启用。**只需要上传这一个文件。**
2. 新增 **任务插件 / Task Plugin** 渠道（类型 **61**），提供商选择 **MMSP**。
3. **Base URL** 填上游的 MMSP API 前缀，例如 `https://mmsp.example.com/api/v1`。插件没有默认地址，不要追加 `/stream` 或 `/models`。
4. **Key** 填上游 API Key，不加 `Bearer `。
5. 获取并选择上游真实模型，删除模型栏里的 **`mmsp-fetch-models-first`** 占位项。
6. 配置渠道分组和模型价格，启用渠道并测试。

无需填写高级自定义，也无需在网关安装 Node.js 或额外服务。已通过 New API **v1.0.0-rc.51 和 rc.52** 宿主验证。若早期手动上传版导致 rc.51 更换提供商报错，在插件管理中停用旧版，再将渠道绑定到 MMSP 即可。

## 支持接口

| New API 接口 | MMSP 上游 |
| --- | --- |
| `POST /v1/chat/completions` | `POST /stream` |
| `POST /v1/responses` | `POST /stream` |
| 渠道获取模型 | `GET /models` |

对话接口均支持流式、非流式、文本、图片输入、推理和函数工具。模型 ID 以上游返回的真实对话模型为准。尚不支持媒体生成、向量接口和 `previous_response_id` 服务端历史。

需要签名的多轮对话，请保留 Chat 助手消息的 `annotations`（流式为 `delta.annotations`），或 Responses 的全部 `output` 项，下一轮通过完整历史回传。工具由客户端执行。

## 计费

在 New API 中按模型设置普通的输入、输出和缓存读取 token 价格，插件只上报用量。

| MMSP 用量字段 | 计费含义 |
| --- | --- |
| `prompt_tokens` | 未命中缓存的输入 token |
| `cached_tokens` | 缓存输入 token，包含在总输入中，并写入缓存读取明细 |
| `thoughts_tokens` | 思考 token，包含在总输出中，并写入推理明细 |
| `response_tokens` | 回答输出 token |

总输入为 `prompt_tokens + cached_tokens`，总输出为 `thoughts_tokens + response_tokens`。思考用量无需重复计费，获取模型不产生推理用量。

## 调用示例

客户端使用 **New API 地址和令牌**，MMSP Key 只填在渠道里。

```bash
curl https://gateway.example.com/v1/chat/completions \
  -H "Authorization: Bearer sk-..." \
  -H "Content-Type: application/json" \
  -d '{"model":"YOUR_UPSTREAM_MODEL_ID","messages":[{"role":"user","content":"你好"}],"stream":false}'
```

Responses 调用 `/v1/responses`，请求体为 `{"model":"YOUR_UPSTREAM_MODEL_ID","input":"你好"}`。流式调用设置 `stream: true`。OpenAI SDK 的 Base URL 为 `https://gateway.example.com/v1`。

[MMSP 文档](https://mmsp.penguin.ooo/zh/docs/introduction/) · [AGPL-3.0 协议](LICENSE) · [版权声明](NOTICE)
