//! Pencerenin yeri ve boyutu: her ekranda, görev çubuğu dışındaki alana sığar. Ölçüler fiziksel piksel.
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Place { pub x: i32, pub y: i32, pub w: u32, pub h: u32, #[serde(default)] pub max: bool }

/// Bir ekranın kullanılabilir alanı ve ölçeği.
#[derive(Clone, Copy)]
pub struct Area { pub x: i32, pub y: i32, pub w: u32, pub h: u32, pub scale: f64 }

/// İstenen ilk boyut ve izin verilen en küçük boyut (mantıksal piksel).
pub const SIZE: (f64, f64) = (1360.0, 860.0);
pub const MIN: (f64, f64) = (640.0, 420.0);

/// İlk açılış: istenen boyut ile alanın küçüğü, alanın ortasında.
pub fn first(a: Area) -> Place {
    let (w, h) = (((SIZE.0 * a.scale) as u32).min(a.w), ((SIZE.1 * a.scale) as u32).min(a.h));
    Place { x: a.x + ((a.w - w) / 2) as i32, y: a.y + ((a.h - h) / 2) as i32, w, h, max: false }
}

/// Hatırlanan yer: boyut en küçük boyut ile alan arasına alınır, pencerenin tamamı alanın içine girer.
pub fn keep(p: Place, a: Area) -> Place {
    let (w, h) = (p.w.max((MIN.0 * a.scale) as u32).min(a.w), p.h.max((MIN.1 * a.scale) as u32).min(a.h));
    Place { x: p.x.clamp(a.x, a.x + (a.w - w) as i32), y: p.y.clamp(a.y, a.y + (a.h - h) as i32), w, h, max: p.max }
}

/// Çerçevenin payı, `from` ölçeğinde ölçülüp `to` ölçeğindeki ekran için hesaplanır; yuvarlama payı eklenir.
pub fn frame(size: (u32, u32), from: f64, to: f64) -> (u32, u32) {
    if from == to { return size; }
    let f = |v: u32| if v == 0 { 0 } else { (v as f64 * to / from).ceil() as u32 + 1 };
    (f(size.0), f(size.1))
}

/// En küçük boyut (mantıksal piksel); hiçbir zaman alandan büyük değildir.
pub fn min(a: Area) -> (f64, f64) { (MIN.0.min(a.w as f64 / a.scale), MIN.1.min(a.h as f64 / a.scale)) }

#[cfg(test)]
mod tests {
    use super::*;
    fn inside(p: Place, a: Area) -> bool { p.x >= a.x && p.y >= a.y && p.x + p.w as i32 <= a.x + a.w as i32 && p.y + p.h as i32 <= a.y + a.h as i32 }

    #[test]
    fn fits_every_screen() {
        for (w, h) in [(1024, 768), (1280, 720), (1366, 768), (1920, 1080), (1080, 1920), (3840, 2160)] {
            for scale in [1.0, 1.25, 1.5, 2.0] {
                let a = Area { x: -200, y: 30, w, h: h - (48.0 * scale) as u32, scale };
                assert!(inside(first(a), a), "{w}x{h} {scale}");
                for p in [Place { x: 5000, y: -900, w: 1900, h: 1000, max: false }, Place { x: -4000, y: 4000, w: 700, h: 500, max: true }] { assert!(inside(keep(p, a), a), "{w}x{h} {scale}"); assert_eq!(keep(p, a).max, p.max); }
                let m = min(a);
                assert!(m.0 * scale <= w as f64 + 0.01 && m.1 * scale <= a.h as f64 + 0.01);
            }
        }
    }
    #[test]
    fn large_screen_keeps_wanted_size() { let p = first(Area { x: 0, y: 0, w: 2560, h: 1392, scale: 1.0 }); assert_eq!((p.w, p.h, p.x, p.y), (1360, 860, 600, 266)); }
    #[test]
    fn too_small_grows_to_the_minimum() { let p = keep(Place { x: 0, y: 0, w: 911, h: 464, max: false }, Area { x: 0, y: 0, w: 2560, h: 1528, scale: 1.5 }); assert_eq!((p.w, p.h), (960, 630)); }
    #[test]
    fn frame_follows_the_scale() { assert_eq!(frame((22, 13), 1.5, 1.5), (22, 13)); let (a, b) = (frame((22, 13), 1.5, 1.0), frame((16, 9), 1.0, 1.5)); assert!(a.0 >= 16 && a.1 >= 9 && b.0 >= 22 && b.1 >= 13); }
    #[test]
    fn a_place_that_fits_is_kept() { let p = Place { x: 100, y: 60, w: 900, h: 600, max: false }; assert_eq!(keep(p, Area { x: 0, y: 0, w: 1366, h: 720, scale: 1.0 }), p); }
}
