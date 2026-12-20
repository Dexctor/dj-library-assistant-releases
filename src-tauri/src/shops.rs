//! Recherche d'un titre dans les boutiques : ouvre seulement une page du navigateur.
use crate::models::AppResult;
use reqwest::Url;

pub fn url(shop: &str, artist: &str, title: &str) -> AppResult<Url> {
    let query = format!("{} {}", artist.trim(), title.trim())
        .trim()
        .to_owned();
    if query.is_empty() || query.chars().count() > 500 {
        return Err("Titre à rechercher invalide.".into());
    }
    let with = |base: &str, params: &[(&str, &str)]| {
        Url::parse_with_params(base, params).map_err(|e| e.to_string())
    };
    match shop {
        "beatport" => with("https://www.beatport.com/search", &[("q", &query)]),
        "bandcamp" => with(
            "https://bandcamp.com/search",
            &[("q", &query), ("item_type", "t")],
        ),
        "qobuz" => {
            let mut u = Url::parse("https://www.qobuz.com/fr-fr/search/tracks")
                .map_err(|e| e.to_string())?;
            u.path_segments_mut()
                .map_err(|_| "Adresse invalide")?
                .push(&query);
            Ok(u)
        }
        "amazon" => with(
            "https://www.amazon.fr/s",
            &[("k", &query), ("i", "digital-music")],
        ),
        "soundcloud" => with("https://soundcloud.com/search/sounds", &[("q", &query)]),
        "jamendo" => with("https://www.jamendo.com/search", &[("q", &query)]),
        _ => Err("Boutique inconnue.".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn queries_are_encoded_and_shops_are_fixed() {
        assert_eq!(
            url("beatport", "A&B", "Été #1").unwrap().as_str(),
            "https://www.beatport.com/search?q=A%26B+%C3%89t%C3%A9+%231"
        );
        assert_eq!(
            url("qobuz", "AC/DC", "Hi?").unwrap().as_str(),
            "https://www.qobuz.com/fr-fr/search/tracks/AC%2FDC%20Hi%3F"
        );
        assert!(url("https://exemple.com", "a", "b").is_err());
        assert!(url("beatport", " ", "").is_err());
    }
}
