// Stippla Vertex. SPDX-License-Identifier: GPL-3.0-or-later
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod fonts;
mod place;
mod system;

use std::{fs, io::Write, path::{Path, PathBuf}, sync::Mutex};
use place::{Area, Place};
use serde::Serialize;
use tauri::{ipc::{InvokeBody, Request, Response}, AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder, WindowEvent};

const READ: &[&str] = &["stpvertex", "svg", "pdf", "ai", "eps", "png", "jpg", "jpeg", "webp", "gif", "bmp"];
const WRITE: &[&str] = &["stpvertex", "svg", "pdf", "eps", "png", "jpg", "webp"];

struct App {
    /// Stippla Studio klasörü (theme.json burada); yoksa kendi başına çalışır.
    root: Option<PathBuf>,
    data: PathBuf,
    file: Mutex<Option<String>>,
    seen: Mutex<(Option<String>, Option<String>)>,
    test: bool,
    place: Mutex<Option<Place>>,
}
#[derive(Serialize)]
struct Startup { theme: Option<String>, language: Option<String>, file: Option<String>, recovery: bool, version: String, test: bool }

fn ext_ok(p: &Path, list: &[&str]) -> bool {
    p.is_absolute() && p.extension().and_then(|e| e.to_str()).is_some_and(|e| list.contains(&e.to_ascii_lowercase().as_str()))
}
fn arg_file(args: impl IntoIterator<Item = String>) -> Option<String> {
    args.into_iter().skip(1).find(|a| ext_ok(Path::new(a), READ) && Path::new(a).is_file())
}
fn studio_root() -> Option<PathBuf> {
    std::env::current_exe().ok()?.ancestors().skip(1).take(6).find(|p| p.join("theme.json").is_file() || p.join("_toolchain").is_dir()).map(Path::to_path_buf)
}
fn field(root: &Option<PathBuf>, file: &str, key: &str, allowed: &[&str]) -> Option<String> {
    let s = fs::read_to_string(root.as_ref()?.join(file)).ok()?;
    let v: serde_json::Value = serde_json::from_str(s.trim_start_matches('\u{feff}')).ok()?;
    v.get(key)?.as_str().filter(|x| allowed.contains(x)).map(String::from)
}
fn studio(root: &Option<PathBuf>) -> (Option<String>, Option<String>) {
    (field(root, "theme.json", "mode", &["system", "light", "dark"]), field(root, "language.json", "language", &["en", "tr", "de"]))
}
/// Yarım dosya kalmasın: önce yanına yaz, sonra yerine koy.
fn put(path: &Path, data: &[u8]) -> Result<(), String> {
    let mut name = path.file_name().ok_or("path")?.to_os_string();
    name.push(".tmp");
    let tmp = path.with_file_name(name);
    let r = (|| { let mut f = fs::File::create(&tmp)?; f.write_all(data)?; f.sync_all()?; drop(f); fs::rename(&tmp, path) })();
    if r.is_err() { let _ = fs::remove_file(&tmp); }
    r.map_err(|e| e.to_string())
}
fn raw<'a>(r: &'a Request<'_>) -> Result<&'a [u8], String> {
    match r.body() { InvokeBody::Raw(b) => Ok(b), _ => Err("body".into()) }
}

#[tauri::command]
fn startup(app: State<App>) -> Startup {
    let (theme, language) = studio(&app.root);
    Startup { theme, language, file: app.file.lock().unwrap().take(), recovery: app.data.join("recovery.stpvertex").is_file(), version: env!("CARGO_PKG_VERSION").into(), test: app.test }
}
#[tauri::command(async)]
fn read_file(path: String) -> Result<Response, String> {
    let p = Path::new(&path);
    if !ext_ok(p, READ) { return Err("type".into()); }
    fs::read(p).map(Response::new).map_err(|e| e.to_string())
}
#[tauri::command(async)]
fn write_file(request: Request<'_>) -> Result<(), String> {
    let h = request.headers().get("path").and_then(|v| v.to_str().ok()).ok_or("path")?;
    let p = PathBuf::from(percent_encoding::percent_decode_str(h).decode_utf8().map_err(|e| e.to_string())?.into_owned());
    if !ext_ok(&p, WRITE) { return Err("type".into()); }
    put(&p, raw(&request)?)
}
#[tauri::command(async)]
fn write_recovery(app: State<App>, request: Request<'_>) -> Result<(), String> { put(&app.data.join("recovery.stpvertex"), raw(&request)?) }
#[tauri::command(async)]
fn read_recovery(app: State<App>) -> Result<Response, String> { fs::read(app.data.join("recovery.stpvertex")).map(Response::new).map_err(|e| e.to_string()) }
#[tauri::command(async)]
fn clear_recovery(app: State<App>) { let _ = fs::remove_file(app.data.join("recovery.stpvertex")); }

#[tauri::command(async)]
fn font_list() -> Vec<fonts::Face> { fonts::list() }
#[tauri::command(async)]
fn font_data(id: String) -> Result<Response, String> { fonts::data(&id).map(Response::new) }

fn background(dark: bool) -> tauri::window::Color { if dark { tauri::window::Color(28, 28, 30, 255) } else { tauri::window::Color(255, 255, 255, 255) } }
fn cloak(w: &tauri::WebviewWindow, on: bool) {
    #[cfg(windows)]
    if let Ok(h) = w.hwnd() { system::cloak(h.0, on); }
    #[cfg(not(windows))]
    let _ = (w, on);
}
/// Ekranın görev çubuğu dışındaki alanı, pencere çerçevesinin payı düşülmüş olarak.
fn area(m: &tauri::window::Monitor, size: (u32, u32), scale: f64) -> Area { let (a, frame) = (m.work_area(), place::frame(size, scale, m.scale_factor())); Area { x: a.position.x, y: a.position.y, w: a.size.width.saturating_sub(frame.0), h: a.size.height.saturating_sub(frame.1), scale: m.scale_factor() } }

fn open_window(app: &AppHandle) -> tauri::Result<()> {
    let st = app.state::<App>();
    let dark = match studio(&st.root).0.as_deref() { Some("dark") => true, Some("light") => false, _ => system::prefers_dark() };
    let mut b = WebviewWindowBuilder::new(app, "main", WebviewUrl::default()).title("Stippla Vertex").decorations(false).visible(false)
        .inner_size(place::SIZE.0, place::SIZE.1).min_inner_size(place::MIN.0, place::MIN.1).center().enable_clipboard_access().data_directory(st.data.join("WebView"));
    b = b.background_color(background(dark));
    let w = b.build()?;
    cloak(&w, true);
    // Deneme için konum: STIPPLA_WINDOW="x,y,genişlik,yükseklik" (kaydedilmez).
    let place = std::env::var("STIPPLA_WINDOW").ok().and_then(|s| {
        let n: Vec<i32> = s.split(',').filter_map(|v| v.trim().parse().ok()).collect();
        (n.len() == 4).then(|| Place { x: n[0], y: n[1], w: n[2] as u32, h: n[3] as u32, max: false })
    }).or_else(|| serde_json::from_slice(&fs::read(st.data.join("window.json")).ok()?).ok());
    let screens = w.available_monitors()?;
    let seen = |p: &Place| screens.iter().find(|m| {
        let (o, s) = (m.position(), m.size());
        p.x + (p.w as i32) / 2 >= o.x && p.x + (p.w as i32) / 2 < o.x + s.width as i32 && p.y >= o.y - 20 && p.y < o.y + s.height as i32 - 60
    });
    let frame = match (w.outer_size(), w.inner_size()) { (Ok(o), Ok(i)) => (o.width.saturating_sub(i.width), o.height.saturating_sub(i.height)), _ => (0, 0) };
    let from = w.scale_factor()?;
    // İlk açılış en soldaki ekranda (ana ekran boş kalsın); sonrasında son yer hatırlanır.
    let found = place.and_then(|p| seen(&p).map(|m| (place::keep(p, area(m, frame, from)), area(m, frame, from))))
        .or_else(|| screens.iter().min_by_key(|m| m.position().x).map(|m| (place::first(area(m, frame, from)), area(m, frame, from))));
    if let Some((p, a)) = found {
        let m = place::min(a);
        w.set_min_size(Some(tauri::LogicalSize::new(m.0, m.1)))?;
        w.set_position(tauri::PhysicalPosition::new(p.x, p.y))?;
        *st.place.lock().unwrap() = Some(p);
    }
    // Gizli pencerede WebView2 çizim yapmaz: pencere perdeli açılır, perde ilk çizimden sonra kalkar.
    w.show()?;
    settle(&w, &st)?;
    let w2 = w.clone();
    std::thread::spawn(move || { std::thread::sleep(std::time::Duration::from_secs(6)); cloak(&w2, false); });
    Ok(())
}
/// Ekranlar farklı ölçekteyse Windows, boyut verildikten az sonra DPI değişimini işler ve boyutu bozar.
/// Bu yüzden istenen boyut birkaç ölçüm boyunca yerinde kalana kadar yeniden verilir; pencere ancak ondan sonra görünür.
fn settle(w: &tauri::WebviewWindow, app: &App) -> tauri::Result<()> {
    let place = app.place.lock().unwrap();
    if let Some(p) = place.as_ref() { w.set_size(tauri::PhysicalSize::new(p.w, p.h))?; }
    Ok(())
}
#[tauri::command(async)]
fn show_window(app: State<App>, w: tauri::WebviewWindow, dark: bool) -> Result<(), String> {
    let place = app.place.lock().unwrap().take();
    let _ = w.set_background_color(Some(background(dark)));
    if let Some(p) = &place {
        let want = tauri::PhysicalSize::new(p.w, p.h);
        let mut steady = 0;
        for _ in 0..25 {
            if w.inner_size().map_err(|e| e.to_string())? == want { steady += 1; } else { steady = 0; w.set_size(want).map_err(|e| e.to_string())?; }
            if steady == 4 { break; }
            std::thread::sleep(std::time::Duration::from_millis(25));
        }
        if p.max { w.maximize().map_err(|e| e.to_string())?; std::thread::sleep(std::time::Duration::from_millis(120)); }
    }
    cloak(&w, false);
    let _ = w.set_focus();
    Ok(())
}
fn save_place(w: &tauri::Window) {
    let st = w.state::<App>();
    if st.test || w.is_minimized().unwrap_or(true) { return; }
    let scale = w.scale_factor().unwrap_or(1.0);
    let max = w.is_maximized().unwrap_or(false);
    let file = st.data.join("window.json");
    if let (Ok(p), Ok(s)) = (w.outer_position(), w.inner_size()) {
        if (s.width as f64) < (place::MIN.0 - 10.0) * scale || (s.height as f64) < (place::MIN.1 - 10.0) * scale { return; } // bozuk boyutu saklama
        let mut n = Place { x: p.x, y: p.y, w: s.width, h: s.height, max };
        if max {
            // Büyütülmüşken eski boyutu koru; ekran bilgisi için konum yeterli.
            if let Some(o) = fs::read(&file).ok().and_then(|b| serde_json::from_slice::<Place>(&b).ok()) { n.w = o.w; n.h = o.h; } else { n.w = 1360; n.h = 860; }
            n.x += 40; n.y += 40;
        }
        if let Ok(b) = serde_json::to_vec(&n) { let _ = put(&file, &b); }
    }
}

fn main() {
    let test = std::env::var_os("STIPPLA_WINDOW").is_some();
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _| {
            if let Some(w) = app.get_webview_window("main") { let _ = w.unminimize(); let _ = w.set_focus(); }
            if let Some(f) = arg_file(args) { let _ = app.emit("open-file", f); }
        }))
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![startup, read_file, write_file, write_recovery, read_recovery, clear_recovery, font_list, font_data, show_window])
        .setup(move |app| {
            let root = studio_root();
            let mut data = match &root { Some(r) => r.join("Apps").join("Vertex-data"), None => app.path().app_local_data_dir()? };
            if test { data = data.join("test"); }
            fs::create_dir_all(&data)?;
            let seen = Mutex::new(studio(&root));
            app.manage(App { root, data, file: Mutex::new(arg_file(std::env::args())), seen, test, place: Mutex::new(None) });
            open_window(app.handle())?;
            Ok(())
        })
        .on_window_event(|w, e| match e {
            WindowEvent::CloseRequested { .. } => save_place(w),
            // Studio'da tema ya da dil değiştiyse, pencereye dönünce uygula.
            WindowEvent::Focused(true) => {
                let st = w.state::<App>();
                let now = studio(&st.root);
                let mut old = st.seen.lock().unwrap();
                if *old != now { *old = now; let _ = w.emit("studio-settings", ()); }
            }
            _ => {}
        })
        .run(tauri::generate_context!())
        .expect("Stippla Vertex");
}
