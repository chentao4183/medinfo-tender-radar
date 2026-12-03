# 依赖许可证盘点

本页记录发布前对 `package-lock.json` 的静态盘点，不替代使用者对依赖版本和分发方式的法律审阅。

盘点对象是锁文件中的 712 个 `node_modules` 条目。许可证元数据主要来自 npm 包清单，包含 MIT、Apache-2.0、BSD、ISC、LGPL、MPL、CC-BY-4.0、Unlicense、BlueOak 等许可；发布编译产物时，应继续保留各依赖要求的版权和许可文本。

锁文件中缺少 `license` 字段的 10 个条目包括 7 个本仓库 workspace 包，以及以下 3 个外部包。已检查其安装包内的许可证说明：

| 包 | 版本 | 安装包内说明 |
|---|---:|---|
| `dom-walk` | 0.1.2 | README 声明 MIT |
| `exif-parser` | 0.1.12 | `LICENSE.md` 为 MIT |
| `domutils`（`open-graph` 的嵌套依赖） | 1.5.1 | `LICENSE` 为 BSD-2-Clause |

`assets/og-fonts/` 的字体许可单独记录在 [NOTICE](../NOTICE) 和字体目录的 LICENSE 文件中。真实公告、图片、Logo、附件和信源页面不属于代码依赖，必须另外核对来源方授权。
