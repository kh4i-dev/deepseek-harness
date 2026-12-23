//! Canonical event journal — byte-compatible with the Node `BridgeStore`
//! (extensions/axioren-orchestrator/src/store.js @ HEAD).
//!
//! File format (must stay identical so Node and Rust can share a bridge home):
//!   - `events.jsonl`: append-only, one JSON object per line
//!     `{seq, at, type, goalId, taskId, payload}`, seq contiguous from 1.
//!   - `writer.sqlite`: single-writer OS lock via `PRAGMA busy_timeout=0;
//!     BEGIN IMMEDIATE` held for the process lifetime.
//!   - `state.json`: snapshot cache — NOT owned by the sidecar in this POC
//!     (Node `load()` rebuilds it from events.jsonl whenever events exist).
//!
//! Read rules mirrored exactly from `readEventsFile`:
//!   torn tail (last line invalid JSON) is dropped; any other invalid JSON,
//!   invalid fields, conflicting duplicate seq or a seq gap fail closed.

use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[allow(non_snake_case)] // field names are the on-disk JSON contract with Node
pub struct Event {
    pub seq: i64,
    pub at: String,
    #[serde(rename = "type")]
    pub event_type: String,
    #[serde(default)]
    pub goalId: Option<String>,
    #[serde(default)]
    pub taskId: Option<String>,
    #[serde(default)]
    pub payload: Value,
}

#[derive(Debug)]
pub enum JournalError {
    InvalidJson(String),
    InvalidFields,
    ConflictingSeq(i64),
    NoncontiguousSeq(i64),
    WriterBusy,
    Io(std::io::Error),
}

impl std::fmt::Display for JournalError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            JournalError::InvalidJson(m) => write!(f, "invalid JSON in canonical event log: {m}"),
            JournalError::InvalidFields => write!(f, "invalid event fields"),
            JournalError::ConflictingSeq(s) => write!(f, "conflicting event sequence {s}"),
            JournalError::NoncontiguousSeq(s) => write!(f, "noncontiguous event sequence {s}"),
            JournalError::WriterBusy => write!(f, "bridge home already has an active writer"),
            JournalError::Io(e) => write!(f, "io error: {e}"),
        }
    }
}

impl From<std::io::Error> for JournalError {
    fn from(e: std::io::Error) -> Self {
        JournalError::Io(e)
    }
}

pub struct TornTail {
    pub dropped_chars: usize,
}

/// Read + validate the canonical log. Mirrors `readEventsFile`.
/// Returns (events, torn_tail). Raw line text is kept for conflict detection.
pub fn read_events(path: &Path) -> Result<(Vec<(String, Event)>, Option<TornTail>), JournalError> {
    if !path.exists() {
        return Ok((Vec::new(), None));
    }
    let raw = fs::read_to_string(path)?;
    let mut lines: Vec<&str> = raw.split('\n').filter(|l| !l.trim().is_empty()).collect();
    let mut torn = None;
    if let Some(last) = lines.last() {
        if serde_json::from_str::<Value>(last).is_err() {
            torn = Some(TornTail {
                dropped_chars: last.len(),
            });
            lines.pop();
        }
    }
    let mut out: Vec<(String, Event)> = Vec::with_capacity(lines.len());
    let mut seen: std::collections::HashMap<i64, String> = std::collections::HashMap::new();
    for line in lines {
        let event: Event =
            serde_json::from_str(line).map_err(|e| JournalError::InvalidJson(e.to_string()))?;
        if event.seq < 1 || event.event_type.is_empty() {
            return Err(JournalError::InvalidFields);
        }
        if let Some(prev) = seen.get(&event.seq) {
            if prev != line {
                return Err(JournalError::ConflictingSeq(event.seq));
            }
            continue; // exact duplicate line: exactly-once read
        }
        let expected = out.len() as i64 + 1;
        if event.seq != expected {
            return Err(JournalError::NoncontiguousSeq(event.seq));
        }
        seen.insert(event.seq, line.to_string());
        out.push((line.to_string(), event));
    }
    Ok((out, torn))
}

/// UTC timestamp in the exact `new Date().toISOString()` shape: 2026-11-30T21:01:33.123Z
#[cfg(windows)]
pub fn iso_now() -> String {
    use windows_sys::Win32::Foundation::SYSTEMTIME;
    use windows_sys::Win32::System::SystemInformation::GetSystemTime;
    let mut st: SYSTEMTIME = unsafe { std::mem::zeroed() };
    unsafe { GetSystemTime(&mut st) };
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{:03}Z",
        st.wYear, st.wMonth, st.wDay, st.wHour, st.wMinute, st.wSecond, st.wMilliseconds
    )
}

#[cfg(not(windows))]
pub fn iso_now() -> String {
    let d = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default();
    let secs = d.as_secs();
    let millis = d.subsec_millis();
    // civil-from-days (Howard Hinnant algorithm)
    let days = (secs / 86400) as i64;
    let secs_of_day = secs % 86400;
    let z = days + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = (z - era * 146097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if month <= 2 { y + 1 } else { y };
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{:03}Z",
        year,
        month,
        day,
        secs_of_day / 3600,
        (secs_of_day % 3600) / 60,
        secs_of_day % 60,
        millis
    )
}

/// Hold the OS-released single-writer lock on `<home>/writer.sqlite`,
/// exactly like `BridgeStore.acquireWriter()`: `PRAGMA busy_timeout=0;
/// BEGIN IMMEDIATE` and keep the transaction open.
pub struct WriterLock {
    conn: Connection,
}

pub fn acquire_writer(home: &Path) -> Result<WriterLock, JournalError> {
    fs::create_dir_all(home)?;
    let db_path = home.join("writer.sqlite");
    let conn = Connection::open(&db_path).map_err(|_| JournalError::WriterBusy)?;
    match conn.execute_batch("PRAGMA busy_timeout=0; BEGIN IMMEDIATE;") {
        Ok(()) => Ok(WriterLock { conn }),
        Err(_) => Err(JournalError::WriterBusy),
    }
}

impl Drop for WriterLock {
    fn drop(&mut self) {
        let _ = self.conn.execute_batch("ROLLBACK;");
    }
}

/// Append one event with fsync, mirroring `BridgeStore.append()`:
/// torn tail is truncated to the valid prefix BEFORE the new write.
/// `head` must equal the current durable head (stale-writer fail-closed).
pub fn append_event(
    events_path: &Path,
    head: i64,
    event_type: &str,
    goal_id: Option<&str>,
    task_id: Option<&str>,
    payload: Value,
) -> Result<Event, JournalError> {
    let (canonical, _torn) = read_events(events_path)?;
    let durable_head = canonical.last().map(|(_, e)| e.seq).unwrap_or(0);
    if durable_head != head {
        return Err(JournalError::NoncontiguousSeq(durable_head + 1));
    }
    let event = Event {
        seq: head + 1,
        at: iso_now(),
        event_type: event_type.to_string(),
        goalId: goal_id.map(|s| s.to_string()),
        taskId: task_id.map(|s| s.to_string()),
        payload,
    };
    let line =
        serde_json::to_string(&event).map_err(|e| JournalError::InvalidJson(e.to_string()))?;
    // Torn-tail truncate: if the file does not end with '\n', rewrite the valid prefix.
    if events_path.exists() {
        let raw = fs::read_to_string(events_path)?;
        if !raw.is_empty() && !raw.ends_with('\n') {
            let mut fixed = String::with_capacity(raw.len());
            for (l, _) in &canonical {
                fixed.push_str(l);
                fixed.push('\n');
            }
            let mut f = File::create(events_path)?;
            f.write_all(fixed.as_bytes())?;
            f.sync_all()?;
        }
    }
    let mut f = OpenOptions::new()
        .create(true)
        .append(true)
        .open(events_path)?;
    writeln!(f, "{line}")?;
    f.sync_all()?; // fsync — durability contract of the canonical log
    Ok(event)
}

/// Fast-path appender: keeps the file handle open and the head in memory,
/// so each append is O(1) instead of re-reading the whole log (the Node
/// `append()` re-reads `events.jsonl` on every call).
pub struct FastAppender {
    file: File,
    pub head: i64,
}

impl FastAppender {
    pub fn open(events_path: &Path) -> Result<FastAppender, JournalError> {
        let (canonical, torn) = read_events(events_path)?;
        let head = canonical.last().map(|(_, e)| e.seq).unwrap_or(0);
        let raw = if events_path.exists() {
            fs::read_to_string(events_path)?
        } else {
            String::new()
        };
        if torn.is_some() || (!raw.is_empty() && !raw.ends_with('\n')) {
            // Normalize any uncommitted tail before the first append. A valid JSON
            // record without its newline also needs the rewrite, otherwise the next
            // append concatenates two objects on one line.
            let mut fixed = String::new();
            for (l, _) in &canonical {
                fixed.push_str(l);
                fixed.push('\n');
            }
            let mut f = File::create(events_path)?;
            f.write_all(fixed.as_bytes())?;
            f.sync_all()?;
        }
        let file = OpenOptions::new()
            .create(true)
            .append(true)
            .open(events_path)?;
        Ok(FastAppender { file, head })
    }

    pub fn append(
        &mut self,
        event_type: &str,
        goal_id: Option<&str>,
        task_id: Option<&str>,
        payload: Value,
    ) -> Result<Event, JournalError> {
        let event = Event {
            seq: self.head + 1,
            at: iso_now(),
            event_type: event_type.to_string(),
            goalId: goal_id.map(|s| s.to_string()),
            taskId: task_id.map(|s| s.to_string()),
            payload,
        };
        let line =
            serde_json::to_string(&event).map_err(|e| JournalError::InvalidJson(e.to_string()))?;
        writeln!(self.file, "{line}")?;
        self.file.sync_all()?;
        self.head = event.seq;
        Ok(event)
    }
}

/// Read events with seq > since, capped at limit — mirrors `eventsSince`.
pub fn events_since(
    events_path: &Path,
    since: i64,
    limit: usize,
) -> Result<Vec<Event>, JournalError> {
    let (all, _) = read_events(events_path)?;
    Ok(all
        .into_iter()
        .filter(|(_, e)| e.seq > since)
        .take(limit)
        .map(|(_, e)| e)
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_home(label: &str) -> std::path::PathBuf {
        let nonce = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let home = std::env::temp_dir().join(format!(
            "axio-sidecar-{label}-{}-{nonce}",
            std::process::id()
        ));
        fs::create_dir_all(&home).unwrap();
        home
    }

    #[test]
    fn fast_appender_rewrites_valid_tail_missing_newline() {
        let home = temp_home("valid-tail");
        let path = home.join("events.jsonl");
        let first = Event {
            seq: 1,
            at: "2026-12-04T00:00:00.000Z".to_string(),
            event_type: "axio.goal.accepted".to_string(),
            goalId: Some("g1".to_string()),
            taskId: None,
            payload: serde_json::json!({"text":"goal"}),
        };
        fs::write(&path, serde_json::to_string(&first).unwrap()).unwrap();
        let mut appender = FastAppender::open(&path).unwrap();
        appender
            .append(
                "axio.task.planned",
                Some("g1"),
                Some("t1"),
                serde_json::json!({}),
            )
            .unwrap();
        drop(appender);
        let (events, _) = read_events(&path).unwrap();
        assert_eq!(events.len(), 2);
        assert_eq!(events[1].1.seq, 2);
        assert!(fs::read_to_string(&path).unwrap().ends_with('\n'));
        fs::remove_dir_all(home).unwrap();
    }

    #[test]
    fn event_serializes_null_ids_like_node() {
        let event = Event {
            seq: 1,
            at: "2026-12-04T00:00:00.000Z".to_string(),
            event_type: "axio.goal.accepted".to_string(),
            goalId: None,
            taskId: None,
            payload: serde_json::json!({"text":"goal"}),
        };
        assert_eq!(
            serde_json::to_string(&event).unwrap(),
            r#"{"seq":1,"at":"2026-12-04T00:00:00.000Z","type":"axio.goal.accepted","goalId":null,"taskId":null,"payload":{"text":"goal"}}"#
        );
    }
}
