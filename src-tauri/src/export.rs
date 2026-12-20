use crate::models::AppResult;

/// Future proprietary DJ adapters belong behind this interface, after format validation.
pub trait DjExportAdapter {
    fn playlist_filename(&self) -> &'static str;
    fn render_playlist(&self, ordered_paths: &[String]) -> AppResult<Vec<u8>>;
}
pub struct GenericM3u;
impl DjExportAdapter for GenericM3u {
    fn playlist_filename(&self) -> &'static str {
        "playlist.m3u8"
    }
    fn render_playlist(&self, paths: &[String]) -> AppResult<Vec<u8>> {
        let mut output = String::from("#EXTM3U\n");
        for path in paths {
            if path.is_empty()
                || path.starts_with(['/', '\\'])
                || path.contains(['\n', '\r', ':', '\\'])
                || path.split('/').any(|p| p == ".." || p.is_empty())
            {
                return Err("Chemin non sûr dans la playlist exportée.".into());
            }
            output.push_str("./");
            output.push_str(path);
            output.push('\n');
        }
        Ok(output.into_bytes())
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn generic_m3u_preserves_order_occurrences_and_hash_prefixes() {
        let output = GenericM3u
            .render_playlist(&[
                "#set/é.wav".into(),
                "#set/b.wav".into(),
                "#set/é.wav".into(),
            ])
            .unwrap();
        assert_eq!(
            String::from_utf8(output).unwrap(),
            "#EXTM3U\n./#set/é.wav\n./#set/b.wav\n./#set/é.wav\n"
        );
        assert!(GenericM3u.render_playlist(&["../evil.wav".into()]).is_err());
        assert!(
            GenericM3u
                .render_playlist(&["a\n#injection".into()])
                .is_err()
        );
    }
}
