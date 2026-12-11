# Repairs for previous manual uploads

These files are **optional migration tools**, not separate community releases.
The marketplace plugin lives only at the repository root as `shikelea_mmsp`.
These unchanged legacy sources retain the [MIT license](LICENSE). The root
community release uses the repository's existing AGPL-3.0 license.

| Already installed key | Upload as a new version of that entry | Version |
| --- | --- | --- |
| `mmsp` | `mmsp-1.1.1.js` | `1.1.1` |
| `penguin-mmsp` | `penguin-mmsp-1.0.1.js` | `1.0.1` |

If either old entry remains enabled, rc.51 can crash while opening the provider
picker because the old metadata becomes `models: null`. Upload the matching
repair in `/task-plugins`, activate it and refresh the channel page with Ctrl+F5.
If both old entries are enabled, repair both. Do not remove a plugin while
channels still depend on it.

Then install root `plugin.js` as the new `shikelea_mmsp` plugin, back up and
rebind channels one at a time, verify Base URL and key, fetch real models and
remove `mmsp-fetch-models-first` before saving. Test channels before disabling
old keys. Updating the old entry under its existing key does not require a
channel rebind.

中文：只有已经安装旧标识时才上传本目录的对应文件，并作为旧条目的新版本激活。
根目录 `plugin.js` 是新的社区插件，需要单独安装。先修复旧条目，再迁移渠道；
不要将社区文件当作旧标识的新版本上传。切换提供商后重新核对地址、密钥和真实模型。
