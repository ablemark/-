# 微信模拟器 · 零配置云端自动编译 Windows (.exe) 与 安卓 (.apk)

只需 3 步，免费利用 GitHub Actions 自动生成现成的 Windows 绿色版 `.exe` 和安卓 `.apk` 安装包（无需在本地安装 Android Studio 或配置任何环境）：

## 第一步：新建一个 GitHub 仓库
1. 登录 [GitHub](https://github.com/)，点击右上角 `+` → **New repository**。
2. 随便填一个仓库名（如 `wechat-simulator`），可设为 **Private（私有）** 或 Public，点击 **Create repository**。

## 第二步：上传本压缩包解压后的全部文件
1. 先解压本压缩包，确保看到 `.github` 文件夹、`www` 文件夹、`package.json`、`capacitor.config.json`、`electron-main.js` 等文件。
2. 在新建的 GitHub 仓库页面点击 **uploading an existing file**（或使用 Git / GitHub Desktop 推送），将解压后的**所有文件和文件夹（务必包含 `.github` 文件夹）**上传并点击 **Commit changes**。
   > 提示：如果网页端拖入时系统隐藏了 `.github` 文件夹，请在资源管理器中勾选“显示隐藏的项目”后再全选拖入，或用 `git push` 推送。

## 第三步：下载现成的 `.exe` 和 `.apk`
1. 上传后点击仓库顶部的 **Actions** 标签页，即可看到 **「自动编译 Windows (.exe) 与 安卓 (.apk)」** 正在自动运行（约需 3～5 分钟）。
2. 等待两个任务全部变成绿色对勾后，点进该次运行记录，滑到底部的 **Artifacts** 区域：
   - 点击 **Windows-EXE** 下载 `WeChatSimulator-Windows.exe`（绿色单文件，双击即开）。
   - 点击 **Android-APK** 下载 `WeChatSimulator-Android.apk`（传到安卓手机直接点击安装即可）。

---
### 免等待立即体验
- **Windows**：直接双击本目录的 `Windows一键启动_桌面应用模式.bat` 即可独立窗口运行。
- **安卓**：直接将 `www/index.html` 发到手机浏览器打开即可使用。
