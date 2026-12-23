// Bilgisayardaki yazı tipleri: liste ve dosya içeriği. SPDX-License-Identifier: GPL-3.0-or-later
use std::{fs, path::PathBuf, sync::OnceLock};
use fontdb::{Database, Source, Style};
use serde::Serialize;

#[derive(Serialize, Clone)]
pub struct Face { id: String, family: String, weight: u16, italic: bool, index: u32, post: String }

fn all() -> &'static Vec<(Face, PathBuf)> {
    static ALL: OnceLock<Vec<(Face, PathBuf)>> = OnceLock::new();
    ALL.get_or_init(|| {
        let mut db = Database::new();
        db.load_system_fonts();
        let mut l: Vec<(Face, PathBuf)> = db.faces().filter_map(|f| {
            let path = match &f.source { Source::File(p) | Source::SharedFile(p, _) => p.clone(), _ => return None };
            let family = f.families.first()?.0.clone();
            Some((Face { id: String::new(), family, weight: f.weight.0, italic: f.style != Style::Normal, index: f.index, post: f.post_script_name.clone() }, path))
        }).filter(|(f, _)| !f.family.is_empty() && !f.family.starts_with('.')).collect();
        l.sort_by(|(a, _), (b, _)| (a.family.to_lowercase(), a.weight, a.italic).cmp(&(b.family.to_lowercase(), b.weight, b.italic)));
        for (i, (f, _)) in l.iter_mut().enumerate() { f.id = i.to_string(); }
        l
    })
}
pub fn list() -> Vec<Face> { all().iter().map(|(f, _)| f.clone()).collect() }
/// Yalnız listedeki bir yazı tipinin dosyası okunur; dışarıdan yol verilemez.
pub fn data(id: &str) -> Result<Vec<u8>, String> {
    let (_, p) = id.parse::<usize>().ok().and_then(|i| all().get(i)).ok_or("font")?;
    fs::read(p).map_err(|e| e.to_string())
}
