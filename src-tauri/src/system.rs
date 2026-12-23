// Windows'a özgü küçük işler. SPDX-License-Identifier: GPL-3.0-or-later
#[cfg(windows)]
pub fn prefers_dark() -> bool {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};
    RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")
        .and_then(|k| k.get_value::<u32, _>("AppsUseLightTheme"))
        .is_ok_and(|light| light == 0)
}
#[cfg(not(windows))]
pub fn prefers_dark() -> bool { false }

/// Pencereyi "açık ama görünmez" yapar; sayfa perdenin arkasında hazırlanır.
#[cfg(windows)]
pub fn cloak(hwnd: *mut std::ffi::c_void, on: bool) {
    #[link(name = "dwmapi")]
    extern "system" {
        fn DwmSetWindowAttribute(hwnd: *mut std::ffi::c_void, attribute: u32, value: *const i32, size: u32) -> i32;
    }
    const DWMWA_CLOAK: u32 = 13;
    let value = i32::from(on);
    // SAFETY: değer çağrı boyunca yaşar; geçersiz bir pencere yalnızca hata kodu döndürür.
    unsafe { DwmSetWindowAttribute(hwnd, DWMWA_CLOAK, &value, 4) };
}
