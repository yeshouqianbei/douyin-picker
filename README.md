# 拾影 · 抖音图文视频提取

粘贴抖音分享链接或整段分享文案，点击「提取」。支持公开视频预览、视频与封面下载、图文逐张保存、整组下载 ZIP、文案复制和本机提取记录。界面适配手机与电脑。

前端为原生 HTML、CSS 和 JavaScript，后端使用 Node.js 内置模块。无需安装第三方依赖、提供账号 Cookie、申请 API 密钥或配置数据库。只读取抖音公开分享页提供的数据，保留平台返回的媒体版本，视频可能带水印。请仅下载你本人创作或有权保存的作品。

## 手机和电脑使用同一个网址

**电脑关机后也能用**　将仓库连接到 [Render](https://dashboard.render.com/)，选择 New → Blueprint。使用仓库根目录的 `render.yaml`，核对免费方案和权限后部署。完成后，把 Render 服务页显示的 HTTPS 网址分别加入手机和电脑书签。也可以将它添加到手机主屏幕。网址默认可以被知道地址的人访问，使用量会占用你的服务额度。详见下方部署说明。

**家庭 Wi-Fi 临时使用**　电脑安装 Node.js 22.13 或更新版本，解压完整项目后双击 `start-mobile.cmd`，其他系统运行 `npm run mobile`。手机接入同一个可信网络，用浏览器输入电脑窗口显示的网址，包含端口和最后的随机路径。打开期间电脑须保持运行，按 Ctrl+C 关闭共享。重新启动后需要使用新地址。局域网使用 HTTP，路径仅用于区分本次会话，无法替代账户验证。请勿在公共 Wi-Fi 上启用，勿转发链接。

若手机打不开，请检查是否在同一局域网。访客网络、校园网设备隔离或电脑防火墙可能阻止互访，可改用上面的 HTTPS 部署。局域网 HTTP 页面若无法读取剪贴板，可长按输入框粘贴。

**直接双击 HTML 只能预览外观。** 网站提取功能需要后端运行。提取记录保存在各自浏览器中，手机和电脑之间不会同步。

## 只在电脑上打开

安装 [Node.js](https://nodejs.org/) 22.13 或更高版本，推荐使用仍受支持的 LTS 版本。

- **Windows** 解压后双击 `start-windows.cmd`。脚本会打开浏览器，使用期间保留命令行窗口。按 Ctrl+C 停止。
- **其他系统或终端** 进入有 `package.json` 的目录，运行以下命令。

```sh
npm start
```

打开 [http://127.0.0.1:3000](http://127.0.0.1:3000)。直接双击 `public/index.html` 无法使用提取服务。

## 上传到 GitHub

1. 解压源码包，在 GitHub 新建空仓库。
2. 将解压后的**文件和文件夹**提交到仓库根目录。根目录应能直接看到 `package.json`、`server.js`、`public/` 和 `render.yaml`。请勿只上传 ZIP。
3. 想保留隐藏的 `.github` 工作流和忽略规则，建议使用 GitHub Desktop 或在解压目录中运行以下命令。先将 `USERNAME/REPOSITORY` 替换成你自己的用户名和仓库名。

```sh
git init
git add .
git commit -m "Add Shiying Douyin downloader"
git branch -M main
git remote add origin https://github.com/USERNAME/REPOSITORY.git
git push -u origin main
```

## 从仓库部署完整网站

[GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) 只能托管静态页面。提取接口与媒体流需要 Node.js 运行环境。以下方案任选一种。

### Render

在 [Render 控制台](https://dashboard.render.com/) 新建 Blueprint，连接刚才的 GitHub 仓库，选择分支并检查根目录的 [render.yaml](./render.yaml)。确认方案和费用后再创建服务。部署完成后打开生成的 HTTPS 地址。也可以按 [Render 的 Node.js 部署说明](https://render.com/docs/deploy-node-express-app) 手动创建 Web Service。

| 配置 | 值 |
| --- | --- |
| Runtime | Node |
| Build Command | `npm test` |
| Start Command | `npm start` |
| 环境变量 | `HOST=0.0.0.0` |
| 端口 | 使用平台提供的 `PORT` |
| Health Check | `/` |

部署环境需要能访问抖音分享页及其媒体域名。部分云主机出口可能受到平台限制。若本地正常但云端失败，先检查云主机到公开分享页的网络连通性。免费实例的可用性和资源限制以平台为准。

### Docker

在仓库根目录执行以下命令。默认只向本机开放端口。

```sh
docker build -t douyin-picker .
docker run --rm -p 127.0.0.1:3000:3000 douyin-picker
```

对外提供服务时建议在前面配置 HTTPS 反向代理、访问控制及流量限制。粘贴按钮依赖安全上下文和剪贴板权限，无法授权时可手动粘贴。

## 使用边界和隐私

- 支持 `v.douyin.com` 短链、`douyin.com/video/`、`douyin.com/note/`、带 `modal_id` 的链接和常见 `iesdouyin.com/share/` 链接。每次处理一个作品。图文仅提取静态图，最多 100 张。
- 若作品已删除、受限、需要登录或分享页未返回完整媒体，网站会提示失败。无法保证所有公开链接始终可用。页面改版时可维护 `lib/douyin.js`。
- 服务端接收输入文本，只向抖音请求对应短链或作品页。在内存中最多暂存 256 条解析结果，每条有效 20 分钟。重启、过期或被新记录替换后，重新提取即可。默认使用单个进程，多实例部署需要会话保持或共享缓存。
- 图片和视频由本站转发，不将媒体保存在服务器磁盘上。下载会消耗服务器流量。ZIP 在浏览器内生成，合计上限 160 MB，过大时请逐张保存。
- 浏览器本地最多保存 20 条提取记录，包括作品编号、类型、作者、文案摘要和时间。可在「提取记录」中清空。共用电脑请注意隐私。
- 解析接口按直连来源地址每分钟限制 30 次，反向代理后的访客可能共用限额。面向公众部署时建议在网关另行设置分用户限流与带宽预算。

## 本地测试

```sh
npm test
```

测试通过模拟上游响应覆盖分享文案、短链跳转、作品匹配、受限作品、媒体域名限制、ZIP 校验、HTTP 分段下载等行为，无需连接抖音。推送和拉取请求会触发 GitHub Actions。线上验收建议使用自己授权的公开视频、图文各一条，确认服务器环境可获取相应媒体。
