# ClipVeil

[下载最新版](https://github.com/Decmoe47/clip-veil/releases/latest) · [English](README.en.md)

ClipVeil 是一款 Windows 截图打码和标注工具。复制一张截图，按 `Ctrl+Alt+V` 打开编辑器，遮住个人信息、画个箭头，再按 `Ctrl+C` 复制成品。整个过程在本机完成，无需上传图片。

![ClipVeil 编辑窗口，取件码和收件人信息已打码，红色箭头指向取件点](docs/editor.png)

图中的取件通知为虚构示例。**处理真实的取件码、手机号或证件号码时，建议用完全不透明的纯色覆盖，并在四周留出余量。** 马赛克和模糊仍可能保留可辨认的细节。

## 安装与使用

支持 Windows 10 / 11 x64，需要 Microsoft Edge WebView2 运行时。便携版直接运行 `clip-veil.exe`，安装版运行以 `x64-setup.exe` 结尾的安装包。当前两个版本均未签名。

1. **打开图片**　把图片拖进窗口，或用 `Ctrl+V` 粘贴、`Ctrl+O` 打开文件。支持 PNG、JPEG、WebP 和 BMP。
2. **遮挡和标注**　按 `M` 选择遮挡工具，选好效果后拖出矩形、椭圆或自由涂抹。按 `A` 画箭头，按 `T` 添加文字。按 `V` 选中对象后可调整位置和大小。
3. **分享或保存**　按 `Ctrl+C` 复制结果，或按 `Ctrl+S` 选择输出文件。再次保存会更新该文件，另存一份用 `Ctrl+Shift+S`。导出时会合并可见图层，默认使用 PNG，不保留原图的 EXIF 信息。

通过全局热键打开图片后，如果启用了自动粘贴，首次复制结果时会尝试粘贴到之前的窗口。请先确认输入框，也可以在设置中关闭此功能。

## 更多功能

- **贴图与图层**　用 `Ctrl+Shift+V` 把剪贴板图片作为贴图加入画布。常用贴图可以收藏，图层可以拖动排序、隐藏或锁定。
- **图片调整**　支持裁剪、缩放尺寸、旋转和翻转。可随时对比原图，最多撤销 80 步。
- **Windows 集成**　可设置全局热键、开机自启和资源管理器右键菜单。Windows 11 请在“显示更多选项”中查找。移动或删除便携版前，建议先关闭自启和右键菜单。

## 内存占用

新版在一台 Windows 电脑上的日常使用实测如下。图片尺寸、图层数量和系统环境都会影响实际占用。

| 使用场景 | 内存占用 |
| --- | ---: |
| 前台编辑图片 | 约 140–160 MB |
| 后台托盘待机 | 约 17–30 MB |

启用托盘常驻后，关闭编辑窗口会释放 WebView2，仍可用全局热键唤起。关闭前请先保存成品，应用不会保留可继续编辑的工程。

## 技术栈与本地构建

桌面端使用 **Tauri 2 和 Rust**，界面使用 **React 19、TypeScript 和 Fluent UI**，画布与图层由 **Konva 和 react-konva** 实现，前端由 Vite 构建。

在 Windows x64 上准备好 Node.js、Rust MSVC 工具链、Visual Studio C++ 构建工具和 WebView2 后，在项目根目录运行以下命令。

```powershell
npm ci
npm run tauri dev
```

运行 `npm run tauri build` 打包。可执行文件位于 `src-tauri/target/release/`，NSIS 安装包位于其下的 `bundle/nsis/`。
