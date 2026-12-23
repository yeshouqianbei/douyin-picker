# 拾影 Android 1.0

独立 Android 10+ 应用。安装 APK 后打开拾影，粘贴抖音公开作品分享链接并点「提取」。也可在系统分享菜单中选择拾影。手机需要可访问抖音的网络，不依赖电脑或远程解析服务。

- 视频与封面可分别下载，图集支持单张或全部保存。应用通过 Android 的 DownloadManager 提交下载，文件保存在公共 Download 目录，完成情况以系统下载管理器为准。
- 仅使用 INTERNET 权限。提取记录在应用内保存，最多 20 条。剪贴板只在主动点击粘贴或复制时使用。只处理本人创作或有权下载的公开作品。
- 若系统 WebView 过旧，可能需要更新。公开页结构、访问地区、内容可见性和 CDN 地址有效期均可能影响结果。部分手机系统限制下载管理器和安装外部 APK。
- 本次验证涵盖离线样本、资源清单、字节码结构与签名，未经手机安装或手机端实际网络测试。

## 源码结构

assets 是最终打包的界面和解析逻辑。dex.py 使用 Python 标准库生成单个 Activity 的 Android 字节码，包含粘贴、系统分享、复制、受限 HTTPS 请求和下载接口。manifest 下为清单，framework 仅包含编译所需的资源编号。sign.mjs 生成 APK v2 签名，verify.mjs 和 check_dex.py 进行本地检查。

## 重新构建

解压并保留目录结构。需要本机安装 Python 3、Node.js 22 和 PowerShell 7.4+，并有可用的 aapt2.exe。进入 Android 目录运行以下命令，替换成本机工具路径。

    ./rebuild.ps1 -Aapt2 "C:\Android\build-tools\34.0.0\aapt2.exe"

安装包生成在Android/build 中。首次重建会在 Android/build 目录生成一组新的本地签名文件，原始私钥未包含在本包中。请妥善备份自己的签名文件，不要上传。不同签名不能直接覆盖安装。
