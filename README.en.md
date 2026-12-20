# ClipVeil

[Download the latest release](https://github.com/Decmoe47/clip-veil/releases/latest) · [简体中文](README.md)

ClipVeil is a Windows app for redacting and annotating screenshots. Copy a screenshot, press `Ctrl+Alt+V` while ClipVeil is running, cover private details, then press `Ctrl+C` to copy the result. Editing and export happen locally. No upload is needed.

![ClipVeil showing a sample delivery notice with pixelated personal details and an arrow pointing to the pickup location](docs/editor.png)

The notice above is fictional. **For real pickup codes, phone numbers and IDs, use a fully opaque solid fill with a margin around the text.** Pixelation and blur can leave recognizable details.

## Getting started

ClipVeil runs on Windows 10 and 11 x64 with the Microsoft Edge WebView2 Runtime. Run `clip-veil.exe` for the portable version or use the installer ending in `x64-setup.exe`. Both builds are currently unsigned.

1. **Open an image.** Drag it into the window, paste with `Ctrl+V` or browse with `Ctrl+O`. PNG, JPEG, WebP and BMP are supported.
2. **Redact and annotate.** Press `M` to pick an effect and draw a rectangle, ellipse or freehand mask. Use `A` for arrows, `T` for text and `V` to select, move or resize an object.
3. **Share or save.** Press `Ctrl+C` to copy the result or `Ctrl+S` to choose an output file. Subsequent saves update that file. Use `Ctrl+Shift+S` to save another copy. Export flattens visible layers, defaults to PNG and omits the original EXIF data.

If automatic paste is enabled and you opened the image with the global hotkey, the first copy attempts to paste into the previous window. Check the destination field first or turn off automatic paste in Settings.

## More features

- **Stickers and layers.** Paste an image as a sticker with `Ctrl+Shift+V`, keep favorites in the library and drag layers to reorder them. Layers can also be hidden or locked.
- **Image adjustments.** Crop, resize, rotate, flip, compare with the original and undo up to 80 steps.
- **Windows integration.** Customize the hotkey, start at login or enable the File Explorer context menu. On Windows 11, look under **Show more options**. Disable startup and the context menu before moving or deleting the portable app.

## Memory use

These ranges were observed during everyday use of the current build on one Windows PC. Image dimensions, layer count and system configuration can affect memory use.

| Scenario | Approximate memory use |
| --- | ---: |
| Editing in the foreground | 140–160 MB |
| Idle in the system tray | 17–30 MB |

With tray mode enabled, closing the editor releases WebView2 and keeps the global hotkey available. Save your result before closing. Editable projects do not persist between sessions.

## Tech stack and local builds

ClipVeil uses **Tauri 2 and Rust** for desktop integration, **React 19, TypeScript and Fluent UI** for the interface, and **Konva and react-konva** for the canvas and layers. Vite builds the frontend.

On Windows x64, install Node.js, the Rust MSVC toolchain, Visual Studio C++ Build Tools and WebView2. Run these commands from the project root.

```powershell
npm ci
npm run tauri dev
```

Run `npm run tauri build` to package the app. The executable is in `src-tauri/target/release/` and the NSIS installer is in its `bundle/nsis/` subdirectory.
