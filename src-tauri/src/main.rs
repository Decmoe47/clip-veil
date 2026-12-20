#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use image::{DynamicImage, ImageFormat};
use std::{
    fs,
    io::Cursor,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{
    ipc::{InvokeBody, Request, Response},
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use windows_sys::Win32::UI::{Input::KeyboardAndMouse::*, WindowsAndMessaging::*};
use winreg::{enums::HKEY_CURRENT_USER, RegKey};
type Res<T> = Result<T, String>;
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
#[derive(Default)]
struct State {
    queue: Vec<String>,
    target: isize,
    hot: String,
    registered: bool,
    tray: bool,
    prefs: serde_json::Value,
}
type Data = Mutex<State>;
fn config_path(app: &AppHandle) -> Res<PathBuf> {
    Ok(app
        .path()
        .local_data_dir()
        .map_err(err)?
        .join("clip-veil")
        .join("config.json"))
}

fn load_config(app: &AppHandle) -> Res<serde_json::Value> {
    match fs::read(config_path(app)?) {
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(err),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            let legacy = RegKey::predef(HKEY_CURRENT_USER)
                .open_subkey(r"Software\ClipVeil")
                .ok();
            Ok(serde_json::json!({
                "hotkey": legacy.as_ref().and_then(|k| k.get_value::<String, _>("Hotkey").ok()),
                "tray": legacy.and_then(|k| k.get_value::<u32, _>("Tray").ok()).map(|v| v != 0)
            }))
        }
        Err(e) => Err(err(e)),
    }
}

fn save_config(app: &AppHandle, s: &State) -> Res<()> {
    let path = config_path(app)?;
    fs::create_dir_all(path.parent().unwrap()).map_err(err)?;
    let tmp = path.with_extension("tmp");
    let config = serde_json::json!({"hotkey": s.hot, "tray": s.tray, "prefs": s.prefs});
    fs::write(&tmp, serde_json::to_vec_pretty(&config).map_err(err)?).map_err(err)?;
    fs::rename(tmp, path).map_err(err)
}

#[tauri::command]
fn load_prefs(app: AppHandle) -> serde_json::Value {
    app.state::<Data>().lock().unwrap().prefs.clone()
}

#[tauri::command]
fn save_prefs(app: AppHandle, prefs: serde_json::Value) -> Res<()> {
    let data = app.state::<Data>();
    let mut s = data.lock().unwrap();
    if s.prefs == prefs {
        return Ok(());
    }
    let old = std::mem::replace(&mut s.prefs, prefs);
    save_config(&app, &s).inspect_err(|_| s.prefs = old)
}

fn supported(path: &Path) -> bool {
    matches!(
        path.extension()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_ascii_lowercase()
            .as_str(),
        "png" | "jpg" | "jpeg" | "bmp" | "webp"
    )
}
#[tauri::command]
fn read_image(path: String) -> Res<Response> {
    if !supported(Path::new(&path)) {
        return Err("Unsupported file".into());
    }
    fs::read(path).map(Response::new).map_err(err)
}
#[tauri::command]
fn clip_files() -> Vec<String> {
    let paths: Vec<String> =
        clipboard_win::get_clipboard(clipboard_win::formats::FileList).unwrap_or_default();
    paths
        .into_iter()
        .filter(|p| supported(Path::new(p)))
        .collect()
}
#[tauri::command]
fn clip_image() -> Res<Response> {
    let im = arboard::Clipboard::new()
        .map_err(err)?
        .get_image()
        .map_err(err)?;
    let mut bytes = Cursor::new(Vec::new());
    image::write_buffer_with_format(
        &mut bytes,
        &im.bytes,
        im.width as u32,
        im.height as u32,
        image::ExtendedColorType::Rgba8,
        ImageFormat::Png,
    )
    .map_err(err)?;
    Ok(Response::new(bytes.into_inner()))
}
fn paste_to(hwnd: isize) -> Res<()> {
    unsafe {
        let target = hwnd as *mut _;
        if IsWindow(target) == 0 || SetForegroundWindow(target) == 0 {
            return Err("Copied. Could not restore focus.".into());
        }
        std::thread::sleep(std::time::Duration::from_millis(80));
        if GetForegroundWindow() != target {
            return Err("Copied. Focus changed.".into());
        }
        let input = [
            (VK_CONTROL, 0),
            (0x56, 0),
            (0x56, KEYEVENTF_KEYUP),
            (VK_CONTROL, KEYEVENTF_KEYUP),
        ]
        .map(|(vk, flags)| INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: vk,
                    dwFlags: flags,
                    ..Default::default()
                },
            },
        });
        if SendInput(4, input.as_ptr(), std::mem::size_of::<INPUT>() as i32) != 4 {
            return Err("Copied. Paste failed.".into());
        }
    }
    Ok(())
}
#[tauri::command]
fn output(app: AppHandle, request: Request<'_>) -> Res<()> {
    let header = |key: &str| {
        request
            .headers()
            .get(key)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("")
    };
    let path = |key: &str| {
        PathBuf::from(
            percent_encoding::percent_decode_str(header(key))
                .decode_utf8_lossy()
                .as_ref(),
        )
    };
    let InvokeBody::Raw(data) = request.body() else {
        return Err("Expected binary data".into());
    };
    if header("x-copy") == "true" {
        let im = image::load_from_memory(data).map_err(err)?.into_rgba8();
        let mut clip = arboard::Clipboard::new().map_err(err)?;
        clip.set_image(arboard::ImageData {
            width: im.width() as _,
            height: im.height() as _,
            bytes: im.into_raw().into(),
        })
        .map_err(err)?;
        drop(clip);
        let target = std::mem::take(&mut app.state::<Data>().lock().unwrap().target);
        if header("x-auto") == "true" && target != 0 {
            paste_to(target)?
        }
    } else {
        let dest = path("x-path");
        if !supported(&dest) {
            return Err("PNG / JPEG / WebP / BMP".into());
        }
        if let (Ok(a), Ok(b)) = (dest.canonicalize(), path("x-source").canonicalize()) {
            if a.to_string_lossy().to_lowercase() == b.to_string_lossy().to_lowercase() {
                return Err("Choose a different output file / 请选择其他输出文件".into());
            }
        }
        if matches!(ImageFormat::from_path(&dest), Ok(ImageFormat::Bmp)) {
            DynamicImage::ImageRgb8(image::load_from_memory(data).map_err(err)?.into_rgb8())
                .save(&dest)
                .map_err(err)?
        } else {
            fs::write(dest, data).map_err(err)?
        }
    }
    Ok(())
}
fn dir(app: &AppHandle) -> Res<PathBuf> {
    let p = app
        .path()
        .app_local_data_dir()
        .map_err(err)?
        .join("stickers");
    fs::create_dir_all(&p).map_err(err)?;
    Ok(p)
}
fn sticker(app: &AppHandle, id: &str) -> Res<PathBuf> {
    if id.len() != 36 || !id.bytes().all(|c| c.is_ascii_hexdigit() || c == b'-') {
        return Err("Invalid ID".into());
    }
    Ok(dir(app)?.join(id))
}
#[tauri::command]
fn assets(app: AppHandle) -> Res<Vec<String>> {
    Ok(fs::read_dir(dir(&app)?)
        .map_err(err)?
        .flatten()
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .filter(|s| sticker(&app, s).is_ok())
        .collect())
}
#[tauri::command]
fn asset(app: AppHandle, id: String) -> Res<Response> {
    fs::read(sticker(&app, &id)?)
        .map(Response::new)
        .map_err(err)
}
#[tauri::command]
fn import_asset(app: AppHandle, path: String, id: String) -> Res<()> {
    if !supported(Path::new(&path)) {
        return Err("Unsupported image".into());
    }
    image::open(path)
        .map_err(err)?
        .save_with_format(sticker(&app, &id)?, ImageFormat::Png)
        .map_err(err)
}
#[tauri::command]
fn pending(app: AppHandle) -> Vec<String> {
    std::mem::take(&mut app.state::<Data>().lock().unwrap().queue)
}
fn shell_path(ext: &str) -> String {
    format!(
        r"Software\Classes\SystemFileAssociations\.{}\shell\ClipVeil",
        ext
    )
}
#[tauri::command]
fn shell_menu(value: bool) -> Res<()> {
    let root = RegKey::predef(HKEY_CURRENT_USER);
    let exe = std::env::current_exe().map_err(err)?.display().to_string();
    for ext in ["png", "jpg", "jpeg", "bmp", "webp"] {
        let path = shell_path(ext);
        if value {
            let k = root.create_subkey(path).map_err(err)?.0;
            k.set_value("", &"使用 ClipVeil 编辑").map_err(err)?;
            k.set_value("Icon", &exe).map_err(err)?;
            k.create_subkey("command")
                .map_err(err)?
                .0
                .set_value("", &format!("\"{}\" \"%1\"", exe))
                .map_err(err)?;
        } else if root.open_subkey(&path).is_ok() {
            root.delete_subkey_all(path).map_err(err)?
        }
    }
    Ok(())
}
#[tauri::command]
fn settings(app: AppHandle) -> (String, bool, bool, bool) {
    let data = app.state::<Data>();
    let s = data.lock().unwrap();
    (
        s.hot.clone(),
        s.tray,
        RegKey::predef(HKEY_CURRENT_USER)
            .open_subkey(shell_path("png"))
            .is_ok(),
        s.registered,
    )
}
#[tauri::command]
fn tray_mode(app: AppHandle, value: bool) -> Res<()> {
    let data = app.state::<Data>();
    let mut s = data.lock().unwrap();
    let old = std::mem::replace(&mut s.tray, value);
    save_config(&app, &s).inspect_err(|_| s.tray = old)
}
#[tauri::command]
fn hotkey(app: AppHandle, key: String) -> Res<()> {
    let (old, _, _, registered) = settings(app.clone());
    if registered && key == old {
        return Ok(());
    }
    if !key.contains('+') {
        return Err("Use modifiers, e.g. Ctrl+Alt+V".into());
    }
    app.global_shortcut().register(key.as_str()).map_err(err)?;
    let data = app.state::<Data>();
    let mut s = data.lock().unwrap();
    s.hot = key.clone();
    if let Err(e) = save_config(&app, &s) {
        s.hot = old;
        drop(s);
        let _ = app.global_shortcut().unregister(key.as_str());
        return Err(e);
    }
    s.registered = true;
    drop(s);
    if registered {
        let _ = app.global_shortcut().unregister(old.as_str());
    }
    Ok(())
}
fn show(app: &AppHandle, paths: Vec<String>, target: isize) {
    let existing = app.get_webview_window("main");
    if existing.is_none() || !paths.is_empty() {
        let data = app.state::<Data>();
        let mut s = data.lock().unwrap();
        s.queue = paths;
        s.target = target;
    }
    if let Some(w) = existing {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        let _ = w.emit("incoming", ());
    } else {
        let _ = WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
            .title("ClipVeil")
            .inner_size(1160., 760.)
            .min_inner_size(800., 540.)
            .build();
    }
}
fn args(list: impl Iterator<Item = String>, cwd: &Path) -> Vec<String> {
    list.map(|s| cwd.join(s))
        .filter(|p| supported(p) && p.is_file())
        .map(|p| p.to_string_lossy().into_owned())
        .collect()
}
#[tauri::command]
fn open_downloads() -> Res<()> {
    std::process::Command::new("explorer.exe")
        .arg("https://github.com/Decmoe47/clip-veil/releases/latest")
        .spawn()
        .map(|_| ())
        .map_err(err)
}

fn main() {
    let app = tauri::Builder::default()
        .manage(Data::default())
        .plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            show(app, args(argv.into_iter().skip(1), Path::new(&cwd)), 0)
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_autostart::Builder::new()
                .args(["--tray"])
                .build(),
        )
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _, event| {
                    if event.state() == ShortcutState::Pressed {
                        let mut target = unsafe { GetForegroundWindow() } as isize;
                        if app
                            .get_webview_window("main")
                            .is_some_and(|w| w.hwnd().is_ok_and(|hwnd| hwnd.0 as isize == target))
                        {
                            target = 0
                        }
                        show(app, vec![":paste".into()], target)
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            read_image,
            clip_files,
            clip_image,
            output,
            assets,
            asset,
            import_asset,
            pending,
            shell_menu,
            open_downloads,
            load_prefs,
            save_prefs,
            settings,
            tray_mode,
            hotkey
        ])
        .setup(|app| {
            let cfg = load_config(app.handle())?;
            let key = cfg["hotkey"].as_str().unwrap_or("Ctrl+Alt+V").to_owned();
            let registered = app.global_shortcut().register(key.as_str()).is_ok();
            *app.state::<Data>().lock().unwrap() = State {
                hot: key,
                registered,
                tray: cfg["tray"].as_bool().unwrap_or(true),
                prefs: cfg["prefs"].clone(),
                ..Default::default()
            };
            let open = MenuItem::with_id(app, "open", "打开 / Open", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "退出 / Exit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &quit])?;
            TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("ClipVeil")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, e| {
                    if e.id() == "quit" {
                        app.exit(0)
                    } else {
                        show(app, vec![], 0)
                    }
                })
                .on_tray_icon_event(|tray, e| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = e
                    {
                        show(tray.app_handle(), vec![], 0)
                    }
                })
                .build(app)?;
            if !std::env::args().any(|s| s == "--tray") {
                show(
                    app.handle(),
                    args(std::env::args().skip(1), &std::env::current_dir()?),
                    0,
                )
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("ClipVeil");
    app.run(|app, event| {
        if let tauri::RunEvent::ExitRequested {
            code: None, api, ..
        } = event
        {
            if app.state::<Data>().lock().unwrap().tray {
                api.prevent_exit()
            }
        }
    });
}
