# 拾影 · 抖音图文与视频提取

复制抖音的公开作品分享链接或整段分享文案，即可下载视频、封面与图片，也可以复制作品文案。两个版本都可独立使用，无需自建服务器。提取新作品时，设备需要联网访问抖音。

## [下载最新版本](https://github.com/yeshouqianbei/douyin-picker/releases/latest)

| 平台 | 下载文件 | 如何使用 |
| --- | --- | --- |
| **Windows** | [Shiying-Windows-v1.1.1.zip](https://github.com/yeshouqianbei/douyin-picker/releases/download/v1.1.1/Shiying-Windows-v1.1.1.zip) | 需要 [Node.js](https://nodejs.org/) 22.13 或更高版本。解压后双击 `start-windows.cmd`，在浏览器中使用。 |
| **Android** | [Shiying-Android-v1.2.0.apk](https://github.com/yeshouqianbei/douyin-picker/releases/download/v1.2.0/Shiying-Android-v1.2.0.apk) | 适用于 Android 10 及以上。安装 APK 后打开「拾影」，粘贴链接或从系统分享菜单发送给拾影。 |

图集有缺图时，两端都会标明缺失的序号，并保留其余图片的原始编号。可用封面单独保存。Windows 可将多张图片打包为 ZIP。

Android 直接将视频保存至 Movies，图片和封面保存至 Pictures。请保持应用打开，等待保存完成后在系统相册查看。下载失败时应用会尝试备用地址，保存进度和结果在应用内显示。旧文件保持原位。提取记录保留在各自设备上，不会跨设备同步。

两端默认预览和下载无抖音水印的视频。若无法获取，应用会提示重试，不会改用已知带水印的下载地址。作者已嵌入画面的文字、标志和片尾会保留。旧文件不会自动更新，需重新提取下载。

请只保存本人创作或获准下载的内容。私密、已删除、限制下载或需要登录的作品可能无法提取。

## Android

**评论区取图**　粘贴抖音作品链接，点击「评论区取图」。等网页加载后，向下滑动或展开回复，再点「查看图片和表情包」，可以单张保存或全部存入相册。只能提取网页已加载的图片，GIF 动图保留动画。网页提供的图片若已有水印，保存时会保留。

安卓应用直接访问抖音的公开分享页，无需电脑开机。仅申请网络权限。已检查 APK 签名、字节码结构和离线样本，尚未进行手机实机安装和联网验证。详见 [Android 源码与构建说明](Android/README.md)。

## Windows

桌面版的 `server.js`、`lib/` 和 `public/` 保留在仓库根目录，方便直接启动。使用 Node.js 内置模块，无需安装第三方依赖或填写 API 密钥。

### 本机启动

安装 [Node.js](https://nodejs.org/) 22.13 或更高版本，推荐使用仍受支持的 LTS 版本。

- **Windows** 解压后双击 `start-windows.cmd`。脚本会打开浏览器，使用期间保留命令行窗口。按 Ctrl+C 停止。
- **其他系统或终端** 进入有 `package.json` 的目录，运行以下命令。

```sh
npm start
```

打开 [http://127.0.0.1:3000](http://127.0.0.1:3000)。直接双击 `public/index.html` 无法使用提取服务。

### 可选的局域网访问

**家庭 Wi-Fi 临时使用**　电脑安装 Node.js 22.13 或更新版本，解压完整项目后双击 `start-mobile.cmd`，其他系统运行 `npm run mobile`。手机接入同一个可信网络，用浏览器输入电脑窗口显示的网址，包含端口和最后的随机路径。打开期间电脑须保持运行，按 Ctrl+C 关闭共享。重新启动后需要使用新地址。局域网使用 HTTP，路径仅用于区分本次会话，无法替代账户验证。请勿在公共 Wi-Fi 上启用，勿转发链接。

若手机打不开，请检查是否在同一局域网。访客网络、校园网设备隔离或电脑防火墙可能阻止互访，可改用独立的 Android 版。局域网 HTTP 页面若无法读取剪贴板，可长按输入框粘贴。

**直接双击 HTML 只能预览外观。** 网站提取功能需要后端运行。提取记录保存在各自浏览器中，手机和电脑之间不会同步。

## 可选的网页部署

[GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) 只能托管静态页面。提取接口与媒体流需要 Node.js 运行环境。以下方案任选一种。

### Render

在 [Render 控制台](https://dashboard.render.com/) 新建 Blueprint，连接本仓库，选择分支并检查根目录的 [render.yaml](./render.yaml)。确认方案和费用后再创建服务。部署完成后打开生成的 HTTPS 地址。也可以按 [Render 的 Node.js 部署说明](https://render.com/docs/deploy-node-express-app) 手动创建 Web Service。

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

测试通过模拟上游响应覆盖分享文案、短链跳转、作品匹配、双端无水印选源、受限作品、媒体域名限制、ZIP 校验、HTTP 分段下载等行为，无需连接抖音。推送和拉取请求会触发 GitHub Actions。线上验收建议使用自己授权的公开视频、图文各一条，确认服务器环境可获取相应媒体。
