use icu_segmenter::WordSegmenter;
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    fs, io,
    path::{Path, PathBuf},
    sync::Mutex,
    time::Duration,
};
use tauri::State;
use time::OffsetDateTime;

#[derive(Default, Serialize, Deserialize)]
pub struct Day {
    words: u64,
    millis: u64,
    dictations: u64,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    hours: BTreeMap<u8, u64>,
}

type Days = BTreeMap<String, Day>;

pub struct Statistics(Mutex<PathBuf>);

fn word_count(text: &str) -> u64 {
    WordSegmenter::new_auto(Default::default())
        .segment_str(text)
        .iter_with_word_type()
        .filter(|(_, kind)| kind.is_word_like())
        .count() as u64
}

fn read(path: &Path) -> io::Result<Days> {
    match fs::read(path) {
        Ok(bytes) => Ok(serde_json::from_slice(&bytes)?),
        Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(Days::new()),
        Err(err) => Err(err),
    }
}

impl Statistics {
    pub fn new(dir: &Path) -> Self {
        Self(Mutex::new(dir.join("statistics.json")))
    }

    pub fn record(&self, text: &str, duration: Duration) -> io::Result<()> {
        let now = OffsetDateTime::now_local().map_err(io::Error::other)?;
        self.add(now, word_count(text), duration)
    }

    fn add(&self, now: OffsetDateTime, words: u64, duration: Duration) -> io::Result<()> {
        if words == 0 || duration.is_zero() {
            return Ok(());
        }
        let path = self.0.lock().unwrap();
        let mut days = read(&path)?;
        let yesterday = now.date().previous_day().unwrap().to_string();
        for (_, day) in days.range_mut(..yesterday) {
            day.hours.clear();
        }
        let day = days.entry(now.date().to_string()).or_default();
        day.words = day.words.saturating_add(words);
        day.millis = day
            .millis
            .saturating_add(duration.as_millis().max(1) as u64);
        day.dictations = day.dictations.saturating_add(1);
        let hour = day.hours.entry(now.hour()).or_default();
        *hour = hour.saturating_add(words);

        let mut file = tempfile::NamedTempFile::new_in(path.parent().unwrap())?;
        serde_json::to_writer(file.as_file_mut(), &days)?;
        file.persist(&*path)?;
        Ok(())
    }

    fn clear(&self) -> io::Result<()> {
        let path = self.0.lock().unwrap();
        match fs::remove_file(&*path) {
            Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(()),
            result => result,
        }
    }
}

#[tauri::command]
pub fn statistics(store: State<Statistics>) -> Result<Days, &'static str> {
    read(&store.0.lock().unwrap()).map_err(|_| "saveError")
}

#[tauri::command]
pub fn clear_statistics(store: State<Statistics>) -> Result<(), &'static str> {
    store.clear().map_err(|_| "saveError")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn counts_words_across_scripts_without_punctuation_or_emoji() {
        assert_eq!(word_count("  Привет, мир! 123…  👋"), 3);
        assert_eq!(word_count("I’m here, isn't that right?"), 5);
        assert_eq!(word_count("こんにちは世界"), 2);
        assert_eq!(word_count("ทุกสองสัปดาห์"), 3);
        assert_eq!(word_count(" ... !? 🎙️ "), 0);
    }

    #[test]
    fn local_days_survive_restart_and_only_recent_days_keep_hourly_counts() {
        let dir = tempfile::tempdir().unwrap();
        let store = Statistics::new(dir.path());
        let date = time::Date::from_calendar_date(2026, time::Month::December, 31).unwrap();
        let before = date
            .with_hms(23, 59, 0)
            .unwrap()
            .assume_offset(time::UtcOffset::from_hms(-7, 0, 0).unwrap());
        let after = before + time::Duration::minutes(2);
        store.add(before, 3, Duration::from_millis(1450)).unwrap();
        store.add(before, 2, Duration::from_millis(850)).unwrap();
        store.add(after, 7, Duration::from_secs(3)).unwrap();
        let path = dir.path().join("statistics.json");
        let days = read(&path).unwrap();
        let last = &days["2026-12-31"];
        assert_eq!((last.dictations, last.words, last.millis), (2, 5, 2300));
        assert_eq!(last.hours[&23], 5);
        assert_eq!(days["2027-01-01"].hours[&0], 7);
        let reopened = Statistics::new(dir.path());
        reopened
            .add(after + time::Duration::days(1), 11, Duration::from_secs(3))
            .unwrap();
        let days = read(&path).unwrap();
        assert!(days["2026-12-31"].hours.is_empty());
        assert_eq!(days["2026-12-31"].words, 5);
        assert_eq!(days["2027-01-01"].hours[&0], 7);
        reopened.clear().unwrap();
        assert!(read(&path).unwrap().is_empty());
    }

    #[test]
    fn only_counters_are_stored_and_an_unreadable_file_is_preserved() {
        let dir = tempfile::tempdir().unwrap();
        let store = Statistics::new(dir.path());
        let path = dir.path().join("statistics.json");
        store.record("…", Duration::from_secs(1)).unwrap();
        assert!(!path.exists());
        store
            .record("private phrase", Duration::from_secs(1))
            .unwrap();
        assert!(!fs::read_to_string(&path).unwrap().contains("private"));
        fs::write(&path, "invalid").unwrap();
        assert!(store.record("other", Duration::from_secs(1)).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), "invalid");
    }
}
