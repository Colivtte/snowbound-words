# 雪笺（Snowbound Words）动静分离部署指南（阿里云 OSS + 静态托管）

本方案将 **627.5 MB / 37,575 个词库素材（`public/atlas/`）** 托管到阿里云 OSS，将 **~14 MB 的应用代码与原神剧情数据** 部署到 Cloudflare Pages / Vercel，兼顾秒级构建更新与流畅加载体验。

---

## 第一步：在阿里云 OSS 创建 Bucket 并配置 CORS

1. 登录阿里云控制台 → **对象存储 OSS** → **创建 Bucket**：
   - **地域**：选离你最近的国内地域（如华东1·杭州 / 华北2·北京）；
   - **读写权限**：选择 **公共读**（或配合自有域名 + CDN 回源）。
2. **配置跨域访问 CORS（必做，否则网页无法 `fetch` 词库 JSON 与生成分享卡片）**：
   - 进入 Bucket → **数据安全 → 跨域设置 → 创建规则**：
     - **来源（Allowed Origins）**：填你的网站域名（例如 `https://your-site.pages.dev`、`https://your-domain.com`，测试期也可先加 `http://127.0.0.1:5173`）
     - **允许 Methods**：勾选 `GET`、`HEAD`
     - **允许 Headers**：`*`
     - **暴露 Headers**：`ETag`
     - **缓存时间（秒）**：`86400`
3. **（建议）防盗链 / Referer 与访问安全**：
   - 可以在 Bucket → **数据安全 → 防盗链** 中将白名单设为你的网站域名（允许空 Referer 按需选择），避免流量被陌生网站盗刷。
4. 记录下你的公网访问地址前缀，例如：
   - 默认外网域名：`https://<你的Bucket名>.oss-cn-<地域>.aliyuncs.com/atlas`
   - 或已绑定的自定义加速域名：`https://media.yourdomain.com/atlas`

---

## 第二步：用 `ossutil` 一次性上传 `public/atlas/`

> 请勿在网页控制台手动拖拽 3.7 万个文件，推荐使用阿里云官方命令行工具 `ossutil` 并发同步（支持断点续传）。

1. 下载并配置 `ossutil`（阿里云文档搜索 `ossutil` 下载 Windows 版），执行初始化配置：
   ```powershell
   ossutil config
   ```
   按提示填入 Endpoint（如 `oss-cn-hangzhou.aliyuncs.com`）、AccessKey ID、AccessKey Secret（建议新建一个仅有该 Bucket 读写权限的 RAM 子账号 Key）。

2. 并发上传 `public/atlas/` 到 Bucket 的 `atlas/` 目录：
   ```powershell
   ossutil cp -r -u --jobs 16 --parallel 4 "C:\STUDY\Anti\word-atlas-main\public\atlas" "oss://<你的Bucket名>/atlas/"
   ```
   - `-r` 递归目录，`-u` 增量更新（中断后重跑会自动跳过已传文件）。

3. **上传验证**：在浏览器打开 `https://<你的OSS域名>/atlas/index.json`，能直接看到 JSON 数据即表示上传成功。

---

## 第三步：本地测试 OSS 动静分离打包

在 `C:\STUDY\Anti\word-atlas-main` 目录运行（PowerShell）：

```powershell
$env:VITE_ATLAS_CDN="https://<你的OSS域名>/atlas"
npm.cmd run build
```

构建完成后检查 `dist/` 目录：
- 不包含 `dist/atlas/`（由插件自动跳过），整包只有约 **14 MB**，几秒即可构建完成；
- 启动预览验证：
  ```powershell
  npx.cmd vite preview --host 127.0.0.1 --port 4173
  ```
  打开 `http://127.0.0.1:4173/#/quests`，按 F12 打开 Network 面板，确认 `index.json`、词卡图片与发音均从你的 OSS 域名正常加载（HTTP 200）。

---

## 第四步：推送轻量仓库并连上 Cloudflare Pages / Vercel

1. `.gitignore` 已自动忽略 `public/atlas/`、`data/`、`docs/assets/`，整个 Git 仓库仅约 **15 MB**。
2. 在 GitHub 创建 **Private（私有）仓库** 并推送本项目代码。
3. 在 **Cloudflare Pages**（或 **Vercel**）导入该私有仓库：
   - **Build command**：`npm run build`
   - **Build output directory**：`dist`
   - **Environment variable（环境变量）**：
     - `VITE_ATLAS_CDN` = `https://<你的OSS域名>/atlas`
4. 点击部署，约 30–60 秒即可获得 HTTPS 访问链接；建议在 Cloudflare Zero Trust → Access 中开启个人邮箱验证保护，仅限自己访问。
