# 站点

这个站自己的东西：名字、文案、品牌、页面，以及启用哪些模块。步骤见 [把它改成你的行业](../docs/customize.md)。

| 文件 | 内容 |
|---|---|
| `site.ts` | 站名、招采领域词、首页和关于页文案、招采雷达页面分享图文字、公开接口约定和备案号 |
| `models.ts` | 具名的模型和每一步默认用哪个（没写的步骤用 `.env` 里配的那一个） |
| `brand/` | 图标、Logo（`Logo.tsx`）、分享图和页面字标（`wordmark.svg`、`wordmark-dark.svg`，可选）、关于页的二维码（`contact/`，可选） |
| `pages/` | 使用规则、隐私说明（模板，上线前按实际情况改写） |
| `public/` | 发布在网站根目录的固定文件：`robots.txt`、`manifest.webmanifest`，以及可选的 `.well-known/security.txt` |
| `changelog.json` | 更新日志 |
| `modules/` | 启用哪些可选模块：`index.ts`、`server.ts`、`web.ts` 三份清单，列出仓库根目录 `modules/<名字>/` 里的模块，默认都为空；公共产品主线仍是招投标雷达 |
