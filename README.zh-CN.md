---
locale: zh-CN
---
# MMSP 接入 New API

将 MMSP 对话接口转换为 OpenAI Chat Completions 和 Responses。每个渠道分别填写 MMSP Base URL 和 Key，同一插件可以接多个上游。

社区标识 **`shikelea_mmsp`**，版本 **1.0.0**，仓库 [shikelea/mmsp-new2api](https://github.com/shikelea/mmsp-new2api)。

## 渠道设置

1. 使用 New API 超级管理员账号，在社区市场安装，或到插件管理 **`/task-plugins`** 上传仓库根目录的 **`plugin.js`**，激活并启用。
2. 新增 **任务插件 / Task Plugin** 渠道，类型编号 **61**，绑定 **MMSP / `shikelea_mmsp`**。无需再填高级自定义的路由 JSON。
3. **Base URL 必填上游的 API 前缀**，本插件没有默认供应商地址。例如 `https://mmsp.example.com/api/v1`；你提供的 Penguin Go 地址是 `https://go.penguin.ooo/api/v1`。
4. **Key 填上游提供的 API Key 本身**，不加 `Bearer `。网关会自动加 Bearer 认证头。
5. 获取上游模型并选择需要的对话模型，或手动填写真实模型 ID。**删除 `mmsp-fetch-models-first` 占位项**；它用于兼容 rc.51 的界面问题，不能用于调用。
6. 配置渠道分组、启用状态，以及每个模型的输入、输出和缓存价格，再进行渠道测试。

插件实际请求 `POST <Base URL>/stream` 和 `GET <Base URL>/models`，保留完整前缀。Base URL 不要包含 `/stream` 或 `/models`，不要重复加 `/api/v1`。上游必须能从网关服务器或容器内访问。

插件使用 Plugin API v1 的提供商转换接口，目标为 rc.51 及支持这些钩子的更新版本。具体完成验证的宿主版本见 [验证记录](docs/verification.md)。New API 服务器无需安装 Node.js、npm 包或额外代理；Node.js 只用于开发本仓库。

## 支持的模型和接口

| 客户端调用 New API | MMSP 上游 | 支持内容 |
| --- | --- | --- |
| `POST /v1/chat/completions` | Base URL 下的 `POST /stream` | 文本、图片理解输入、推理、函数工具；流式和非流式 |
| `POST /v1/responses` | Base URL 下的 `POST /stream` | 完整历史 Responses、图片输入、推理、函数工具；流式和非流式 |
| 渠道内获取模型 | Base URL 下的 `GET /models` | 将上游列表转换为 OpenAI 模型列表 |

真实模型 ID 由上游提供，插件没有写死供应商模型，也没有用静态模型列表限制转换路由。只启用文本、视觉理解和推理对话模型。列表中可能还有生图、视频、语音或向量模型，这些专用接口尚未实现。模型的 `owned_by` 优先保留上游值，缺省时为 `mmsp`。

上游需实现标准 MMSP `messages` / `config` 请求、按序的 `.delta` / `.done` 内容组，以及最终 `stop` 事件。私有修改协议需要另行适配。

## 用量和计费

这是对话提供商转换插件，使用 New API **普通模型的 token 定价**，没有异步任务 `usageSchema` 或插件计费表达式。插件只转换用量事实，不计算价格，也不导入上游价格。

| MMSP 最终 `stop` 字段 | 含义 | Chat 用量字段 |
| --- | --- | --- |
| `prompt_tokens` | 未命中缓存的输入 token | 计入 `prompt_tokens` |
| `cached_tokens` | 缓存读取 token | 计入 `prompt_tokens`，同时写入 `prompt_tokens_details.cached_tokens` |
| `thoughts_tokens` | 思考输出 token | 计入 `completion_tokens`，同时写入 `completion_tokens_details.reasoning_tokens` |
| `response_tokens` | 回答输出 token | 计入 `completion_tokens` |

输入量等于 `prompt_tokens + cached_tokens`，输出量等于 `thoughts_tokens + response_tokens`，总量为两者相加。Responses 使用对应的 `input_tokens`、`output_tokens` 和明细字段。管理员应按实际模型设置输入价、输出价及缓存读取倍率；思考已包含在输出中，不再加一次。

只读取最终 `stop` 的计数一次，不累加 delta。MMSP 规范明确规定 `null` 视为零；字段缺失、负数、小数和溢出会被拒绝，不为格式错误的响应编造用量。获取模型列表不产生推理用量。

## 客户端请求示例

客户端填 **New API 地址和 New API 令牌**，上游 MMSP Key 只放在渠道中。将 `YOUR_UPSTREAM_MODEL_ID` 替换成已启用的真实模型 ID；配置了模型映射时可使用对外别名。

```bash
curl https://gateway.example.com/v1/chat/completions \
  -H "Authorization: Bearer sk-..." \
  -H "Content-Type: application/json" \
  -d '{"model":"YOUR_UPSTREAM_MODEL_ID","messages":[{"role":"user","content":"你好，请介绍一下你自己"}],"stream":false}'
```

```bash
curl https://gateway.example.com/v1/responses \
  -H "Authorization: Bearer sk-..." \
  -H "Content-Type: application/json" \
  -d '{"model":"YOUR_UPSTREAM_MODEL_ID","input":"用一句话介绍你自己","stream":false}'
```

流式调用设置 `stream: true` 并给 curl 加 `-N`。OpenAI SDK 的 Base URL 为 `https://gateway.example.com/v1`。这些是普通对话转发接口，没有 `/v1/tasks/shikelea_mmsp` 的提交、轮询流程。

## 多轮签名和能力边界

部分模型的下一轮请求需要保留思考或工具签名。**Responses** 客户端应保存 `response.output` 全部项，包括带 `encrypted_content` 的推理项，下一轮通过完整历史 `input` 回传。**Chat** 客户端应保存助手消息的 `annotations`；流式时需收集 `delta.annotations`。过滤这些字段的客户端可能无法完成需要签名的多轮工具调用。

`mmsp_v1.` 是 base64url 会话封装，不是额外加密；应像聊天内容一样保存。插件不在其中放 API Key，也不使用跨请求共享会话缓存。

已支持 token 上限、temperature、推理强度、提示缓存键、JSON 函数工具和工具选择。工具由客户端执行。非默认 `top_p`、非零惩罚、停止序列、多候选、logprobs 和强制 JSON Schema 没有对应的通用 MMSP 参数，会明确拒绝。

尚未实现 `previous_response_id` 服务端历史、后台 Responses、内置或 custom tools、生图、视频、语音、向量接口，以及原生 Anthropic、Gemini、Realtime 和 WebSocket 接口。

## 从之前的手动上传版迁移

原来的 `mmsp` 和 `penguin-mmsp` 没有社区作者前缀。**`shikelea_mmsp` 是新标识**，应安装为新插件，不能作为旧标识的新版本上传。先备份渠道设置，再更换提供商并核对地址、真实模型、Key、分组和价格。切换提供商会重填模型栏，保存前请获取真实模型并删除占位项。

如果旧插件使“更换提供商”出现“糟糕，出错了”，先按 [旧版修复说明](compat/README.md) 更新当前旧标识。rc.51 会渲染全部启用条目，只要一个旧条目仍返回空模型列表，整个界面就可能报错。迁移全部渠道并测试完成后，再停用旧插件。

## 开发和发布

开发检查：`npm ci`，然后 `npm run check`。正式宿主验证：`npm run test:host -- --binary 可执行文件路径`。市场从根目录读取插件和发布文件，首版标签为 **`v1.0.0`**；经确认提交、打标签并推送后，在社区提交 **`shikelea/mmsp-new2api`**。

见 [开发指南](docs/development.md)、[贡献说明](CONTRIBUTING.md)、[验证记录](docs/verification.md) 和 [发布清单](docs/releasing.md)。官方开发 skill 的安装命令为 `npx skills add https://github.com/QuantumNous/skills --skill newapi-plugin-dev`。

## 参考

- [MMSP 介绍](https://mmsp.penguin.ooo/zh/docs/introduction/)、[流式协议](https://mmsp.penguin.ooo/zh/docs/streaming/)、[签名数据](https://mmsp.penguin.ooo/zh/docs/fidelity/)、[用量规则](https://mmsp.penguin.ooo/zh/docs/usage/)
- [最新插件规范](https://github.com/QuantumNous/new-api/blob/main/pluginkit/v1.md)、[类型](https://github.com/QuantumNous/new-api/blob/main/pluginkit/v1.d.ts)、[Schema](https://github.com/QuantumNous/new-api/blob/main/pluginkit/v1.schema.json)
- [官方开发指南](https://docs.newapi.ai/zh/docs/plugins/development)、[社区市场](https://www.newapi.ai/zh/community)

独立社区插件，使用仓库原有的 [AGPL-3.0 协议](LICENSE)。早期手动上传版的兼容文件保留 [MIT 协议](compat/LICENSE)，见 [NOTICE](NOTICE)。
