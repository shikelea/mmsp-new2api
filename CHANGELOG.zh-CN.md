---
changelogVersion: 1
plugin: shikelea_mmsp
version: 1.0.0
locale: zh-CN
---
# Changelog

## [1.0.0]

### Added

- 每个渠道分别配置 Base URL 和 API Key，支持多个独立 MMSP 上游。
- 通过 `/v1/chat/completions` 和 `/v1/responses` 调用对话模型，支持流式与非流式、图片理解输入、推理和函数工具。
- 通过 `/models` 获取真实上游模型，并为能回传 annotations 或 Responses 输出项的客户端保留会话签名。
- 将缓存输入和思考输出转换为 OpenAI 用量字段，使用 New API 普通模型定价。

### Fixed

- 用非空配置占位列表兼容 rc.51 提供商选择界面的空值异常，并拒绝使用占位项推理。
- 拒绝缺失 token 计数字段的响应，避免静默视为零；协议明确规定的 null 仍按零处理。

### Migration

- 从手动上传的 `mmsp` 或 `penguin-mmsp` 迁移时，将 `shikelea_mmsp` 安装为新插件，重新绑定渠道并核对地址、真实模型、Key 和分组，测试后再停用旧插件。
- 若启用的旧插件仍使 rc.51 的提供商界面报错，先应用对应旧标识的兼容修复；保存渠道前删除模型列表中的 `mmsp-fetch-models-first`。
