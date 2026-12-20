use crate::models::{Candidate, Track, Wanted};
use unicode_normalization::{UnicodeNormalization, char::is_combining_mark};
pub fn normalize(s: &str) -> String {
    s.nfd()
        .filter(|c| !is_combining_mark(*c))
        .flat_map(char::to_lowercase)
        .map(|c| if c.is_alphanumeric() { c } else { ' ' })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}
fn artist(s: &str) -> String {
    let n = normalize(s);
    for marker in [" feat ", " featuring ", " ft "] {
        if let Some((a, _)) = n.split_once(marker) {
            return a.into();
        }
    }
    n
}
/// Déduit (artiste, titre) d'un nom de fichier « 01 - Artiste - Titre.mp3 ».
pub fn from_filename(path: &str) -> (String, String) {
    let stem = std::path::Path::new(path)
        .file_stem()
        .unwrap_or_default()
        .to_string_lossy()
        .replace('_', " ");
    let digits = stem
        .trim_start()
        .trim_start_matches(|c: char| c.is_ascii_digit());
    let rest = if digits.len() < stem.trim_start().len() {
        digits.trim_start_matches([' ', '.', '-', ')', '–']).trim()
    } else {
        stem.trim()
    };
    let rest = if rest.is_empty() { stem.trim() } else { rest };
    for sep in [" - ", " – ", " — "] {
        if let Some((a, t)) = rest.split_once(sep)
            && !a.trim().is_empty()
            && !t.trim().is_empty()
        {
            return (a.trim().into(), t.trim().into());
        }
    }
    (String::new(), rest.into())
}
/// Normalise un titre en ignorant « Original Mix » (équivalent de la version d'origine).
fn clean_title(s: &str) -> String {
    let n = format!(" {} ", normalize(s))
        .replace(" original mix ", " ")
        .replace(" original version ", " ");
    n.split_whitespace().collect::<Vec<_>>().join(" ")
}
fn version(s: &str) -> String {
    let n = clean_title(s);
    if n.split_whitespace().any(|w| {
        [
            "remix",
            "edit",
            "live",
            "acoustic",
            "instrumental",
            "extended",
            "radio",
            "remaster",
            "remastered",
            "bootleg",
            "dub",
            "vip",
            "mix",
        ]
        .contains(&w)
    }) {
        n
    } else {
        String::new()
    }
}
fn base_title(s: &str) -> String {
    let first = s.split(['(', '[']).next().unwrap_or(s);
    let n = normalize(first);
    for marker in [
        " remix",
        " edit",
        " live",
        " extended",
        " radio",
        " instrumental",
        " acoustic",
        " bootleg",
    ] {
        if let Some((base, _)) = n.split_once(marker) {
            return base.into();
        }
    }
    n
}
pub fn compare(wanted: &Wanted, track: &Track) -> Option<Candidate> {
    if track.error.is_some() {
        return None;
    }
    if wanted.path.as_deref() == Some(track.path.as_str()) {
        return Some(Candidate {
            track_id: track.id,
            score: 1.0,
            status: "reliable".into(),
            reasons: vec!["Chemin local exact de la playlist".into()],
        });
    }
    // Fichiers sans tags : artiste et titre lus dans le nom du fichier.
    let from_name = track.title.trim().is_empty();
    let (track_artist, track_title) = if from_name {
        let (a, t) = from_filename(&track.path);
        (
            if track.artist.trim().is_empty() {
                a
            } else {
                track.artist.clone()
            },
            t,
        )
    } else {
        (track.artist.clone(), track.title.clone())
    };
    let wa = artist(&wanted.artist);
    let ta = artist(&track_artist);
    let wt = clean_title(&wanted.title);
    let tt = clean_title(&track_title);
    let isrc = !wanted.isrc.is_empty() && wanted.isrc.eq_ignore_ascii_case(&track.isrc);
    let exact = !wa.is_empty() && !wt.is_empty() && wa == ta && wt == tt;
    let title_score = strsim::jaro_winkler(&base_title(&wanted.title), &base_title(&track_title));
    let artist_score = if wa.is_empty() || ta.is_empty() {
        0.0
    } else {
        strsim::jaro_winkler(&wa, &ta)
    };
    if !isrc && !exact && (title_score < 0.83 || artist_score < 0.80) {
        return None;
    }
    let version_conflict = version(&wanted.title) != version(&track_title);
    let duration_conflict = wanted
        .duration
        .is_some_and(|d| track.duration <= 0.0 || (d - track.duration).abs() > 3.0);
    let reliable = (exact || isrc) && !version_conflict && !duration_conflict;
    let mut reasons = vec![];
    if from_name {
        reasons.push("Fichier sans tags : artiste et titre lus dans le nom du fichier".into());
    }
    if isrc {
        reasons.push("ISRC identique".into());
    }
    if exact {
        reasons.push("Artiste et titre identiques après normalisation".into());
    } else {
        reasons.push(format!(
            "Proximité artiste {:.0} %, titre {:.0} %",
            artist_score * 100.0,
            title_score * 100.0
        ));
    }
    if version_conflict {
        reasons.push("Versions ou mentions de remix différentes : validation nécessaire".into());
    }
    if duration_conflict {
        reasons.push("Durée différente ou inconnue dans le fichier local".into());
    } else if wanted.duration.is_some() {
        reasons.push("Durées compatibles (écart ≤ 3 s)".into());
    }
    Some(Candidate {
        track_id: track.id,
        score: if reliable {
            1.0
        } else {
            (0.5 * title_score + 0.35 * artist_score + if isrc { 0.1 } else { 0.0 }).min(0.94)
        },
        status: if reliable { "reliable" } else { "review" }.into(),
        reasons,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    fn wanted(title: &str) -> Wanted {
        Wanted {
            artist: "Beyoncé".into(),
            title: title.into(),
            duration: Some(180.0),
            ..Default::default()
        }
    }
    fn track(title: &str) -> Track {
        Track {
            id: 1,
            artist: "BEYONCE".into(),
            title: title.into(),
            duration: 180.0,
            ..Default::default()
        }
    }
    #[test]
    fn filename_fallback() {
        assert_eq!(
            from_filename("C:\\Musique\\03 - Daft Punk - One More Time.mp3"),
            ("Daft Punk".into(), "One More Time".into())
        );
        assert_eq!(
            from_filename("D:/x/Intro.wav"),
            (String::new(), "Intro".into())
        );
        let mut t = track("");
        t.artist = String::new();
        t.path = "C:/m/01. Beyoncé - Halo.mp3".into();
        assert_eq!(compare(&wanted("Halo"), &t).unwrap().status, "reliable");
    }
    #[test]
    fn original_mix_is_not_a_version() {
        assert_eq!(
            compare(&wanted("Halo (Original Mix)"), &track("Halo"))
                .unwrap()
                .status,
            "reliable"
        );
    }
    #[test]
    fn accents_and_spacing() {
        assert_eq!(normalize("  Été  ÉLECTRO! "), "ete electro");
    }
    #[test]
    fn original_is_not_a_remix() {
        let c = compare(&wanted("Halo"), &track("Halo (Club Remix)")).unwrap();
        assert_ne!(c.status, "reliable");
    }
    #[test]
    fn matching_tags_are_reliable() {
        assert_eq!(
            compare(&wanted("Halo"), &track("Halo")).unwrap().status,
            "reliable"
        );
    }
    #[test]
    fn different_remix_names_need_review() {
        let c = compare(&wanted("Halo (Alice Remix)"), &track("Halo (Bob Remix)")).unwrap();
        assert_ne!(c.status, "reliable");
    }
    #[test]
    fn large_duration_difference_needs_review() {
        let mut t = track("Halo");
        t.duration = 250.0;
        assert_ne!(compare(&wanted("Halo"), &t).unwrap().status, "reliable");
    }
    #[test]
    fn isrc_does_not_override_version_conflict() {
        let mut w = wanted("Halo");
        w.isrc = "ABC".into();
        let mut t = track("Halo (Live)");
        t.isrc = "ABC".into();
        assert_ne!(compare(&w, &t).unwrap().status, "reliable");
    }
}
