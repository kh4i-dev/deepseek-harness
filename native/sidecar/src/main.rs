//! axio-sidecar — POC binary.
//!
//! Subcommands:
//!   serve       --home DIR --port N   line-delimited JSON over TCP 127.0.0.1:N
//!   bench       --home DIR --n N --mode naive|fast
//!   read        --home DIR           validate + report the canonical log
//!   append-one  --home DIR --type T [--goal-id G] [--task-id T] [--payload JSON]
//!   lock-test   --home DIR           try to acquire the writer lock, print result

mod journal;

use journal::{acquire_writer, append_event, events_since, read_events, FastAppender};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::path::PathBuf;
use std::time::{Duration, Instant};

fn parse_args() -> Vec<(String, String)> {
    // skip program name AND the subcommand ("bench" | "serve" | ...)
    let mut args = std::env::args().skip(2);
    let mut out = Vec::new();
    while let Some(k) = args.next() {
        if let Some(v) = args.next() {
            out.push((k.trim_start_matches("--").to_string(), v));
        }
    }
    out
}

fn arg<'a>(args: &'a [(String, String)], key: &str, default: &'a str) -> &'a str {
    args.iter()
        .find(|(k, _)| k == key)
        .map(|(_, v)| v.as_str())
        .unwrap_or(default)
}

fn pct(sorted: &[Duration], p: f64) -> Duration {
    if sorted.is_empty() {
        return Duration::ZERO;
    }
    let idx = ((sorted.len() as f64) * p / 100.0).ceil() as usize - 1;
    sorted[idx.min(sorted.len() - 1)]
}

#[cfg(windows)]
fn rss_mb() -> f64 {
    use windows_sys::Win32::System::ProcessStatus::{K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS_EX};
    use windows_sys::Win32::System::Threading::GetCurrentProcess;
    let mut counters: PROCESS_MEMORY_COUNTERS_EX = unsafe { std::mem::zeroed() };
    counters.cb = std::mem::size_of::<PROCESS_MEMORY_COUNTERS_EX>() as u32;
    // K32GetProcessMemoryInfo accepts a PROCESS_MEMORY_COUNTERS_EX when cb is its size.
    let ok = unsafe { K32GetProcessMemoryInfo(GetCurrentProcess(), &mut counters as *mut PROCESS_MEMORY_COUNTERS_EX as *mut _, counters.cb) };
    if ok == 0 {
        return -1.0;
    }
    counters.PrivateUsage as f64 / (1024.0 * 1024.0)
}

#[cfg(not(windows))]
fn rss_mb() -> f64 {
    -1.0
}

fn synthetic_payload(i: usize) -> Value {
    json!({
        "taskId": format!("task-{i:06}"),
        "executor": "dsh",
        "attempt": 1,
        "note": "x".repeat(200),
        "spec": { "writes": [format!("src/file-{i}.ts")], "complexity": "low" }
    })
}

fn bench(home: PathBuf, n: usize, mode: &str) {
    let events_path = home.join("events.jsonl");
    let _lock = acquire_writer(&home).expect("writer lock");
    let mut lat: Vec<Duration> = Vec::with_capacity(n);
    let t0 = Instant::now();
    match mode {
        "naive" => {
            // Same algorithm as Node BridgeStore.append(): re-read the whole
            // log on every append to find the head.
            let mut head = 0i64;
            for i in 0..n {
                let t = Instant::now();
                let ev = append_event(&events_path, head, "axio.task.dispatched", None, Some(&format!("task-{i:06}")), synthetic_payload(i)).expect("append");
                lat.push(t.elapsed());
                head = ev.seq;
            }
        }
        _ => {
            // Sidecar fast path: handle open + head in memory, O(1) append.
            let mut app = FastAppender::open(&events_path).expect("open");
            for i in 0..n {
                let t = Instant::now();
                let ev = app.append("axio.task.dispatched", None, Some(&format!("task-{i:06}")), synthetic_payload(i)).expect("append");
                lat.push(t.elapsed());
                debug_assert_eq!(ev.seq, app.head);
            }
        }
    }
    let total = t0.elapsed();
    lat.sort();
    let read_t = Instant::now();
    let (events, torn) = read_events(&events_path).expect("read back");
    let read_ms = read_t.elapsed().as_secs_f64() * 1000.0;
    println!(
        "{}",
        json!({
            "impl": "rust",
            "mode": mode,
            "n": n,
            "total_ms": total.as_secs_f64() * 1000.0,
            "throughput_ev_per_s": n as f64 / total.as_secs_f64(),
            "append_p50_ms": pct(&lat, 50.0).as_secs_f64() * 1000.0,
            "append_p95_ms": pct(&lat, 95.0).as_secs_f64() * 1000.0,
            "append_p99_ms": pct(&lat, 99.0).as_secs_f64() * 1000.0,
            "append_max_ms": lat.last().map(|d| d.as_secs_f64() * 1000.0).unwrap_or(0.0),
            "replay_read_ms": read_ms,
            "events_read_back": events.len(),
            "torn_tail": torn.is_some(),
            "rss_mb": rss_mb(),
        })
    );
}

fn serve(home: PathBuf, port: u16) {
    let _lock = match acquire_writer(&home) {
        Ok(l) => l,
        Err(e) => {
            eprintln!("{}", json!({"ok": false, "error": "writer-busy", "detail": e.to_string()}));
            std::process::exit(3);
        }
    };
    let events_path = home.join("events.jsonl");
    let mut app = FastAppender::open(&events_path).expect("open journal");
    let listener = TcpListener::bind(("127.0.0.1", port)).expect("bind");
    eprintln!("{}", json!({"ok": true, "serving": true, "port": port, "head": app.head}));
    for stream in listener.incoming() {
        let Ok(mut stream) = stream else { continue };
        let mut reader = BufReader::new(match stream.try_clone() {
            Ok(s) => s,
            Err(_) => continue,
        });
        let mut line = String::new();
        while reader.read_line(&mut line).unwrap_or(0) > 0 {
            let req: Value = match serde_json::from_str(line.trim()) {
                Ok(v) => v,
                Err(e) => {
                    let _ = writeln!(stream, "{}", json!({"ok": false, "error": format!("bad json: {e}")}));
                    line.clear();
                    continue;
                }
            };
            let op = req.get("op").and_then(|v| v.as_str()).unwrap_or("");
            let resp = match op {
                "ping" => json!({"ok": true, "pong": true, "head": app.head}),
                "head" => json!({"ok": true, "seq": app.head}),
                "append" => {
                    let ty = req.get("type").and_then(|v| v.as_str()).unwrap_or("");
                    let payload = req.get("payload").cloned().unwrap_or(Value::Null);
                    match app.append(
                        ty,
                        req.get("goalId").and_then(|v| v.as_str()),
                        req.get("taskId").and_then(|v| v.as_str()),
                        payload,
                    ) {
                        Ok(ev) => json!({"ok": true, "event": ev}),
                        Err(e) => json!({"ok": false, "error": e.to_string()}),
                    }
                }
                "events_since" => {
                    let since = req.get("seq").and_then(|v| v.as_i64()).unwrap_or(0);
                    let limit = req.get("limit").and_then(|v| v.as_u64()).unwrap_or(500) as usize;
                    match events_since(&events_path, since, limit) {
                        Ok(ev) => json!({"ok": true, "events": ev}),
                        Err(e) => json!({"ok": false, "error": e.to_string()}),
                    }
                }
                _ => json!({"ok": false, "error": format!("unknown op {op}")}),
            };
            if writeln!(stream, "{resp}").is_err() {
                break;
            }
            line.clear();
        }
    }
}

fn main() {
    let args = parse_args();
    let cmd = std::env::args().nth(1).unwrap_or_default();
    match cmd.as_str() {
        "bench" => {
            let home = PathBuf::from(arg(&args, "home", "."));
            let n: usize = arg(&args, "n", "2000").parse().unwrap_or(2000);
            let mode = arg(&args, "mode", "fast");
            bench(home, n, mode);
        }
        "serve" => {
            let home = PathBuf::from(arg(&args, "home", "."));
            let port: u16 = arg(&args, "port", "0").parse().unwrap_or(0);
            serve(home, port);
        }
        "read" => {
            let home = PathBuf::from(arg(&args, "home", "."));
            let events_path = home.join("events.jsonl");
            match read_events(&events_path) {
                Ok((events, torn)) => println!(
                    "{}",
                    json!({"ok": true, "events": events.len(), "head": events.last().map(|(_, e)| e.seq).unwrap_or(0), "torn_tail_dropped": torn.is_some()})
                ),
                Err(e) => {
                    println!("{}", json!({"ok": false, "error": e.to_string()}));
                    std::process::exit(2);
                }
            }
        }
        "append-one" => {
            let home = PathBuf::from(arg(&args, "home", "."));
            let _lock = match acquire_writer(&home) {
                Ok(l) => l,
                Err(e) => {
                    println!("{}", json!({"ok": false, "error": "writer-busy", "detail": e.to_string()}));
                    std::process::exit(3);
                    return;
                }
            };
            let events_path = home.join("events.jsonl");
            let (canonical, _) = read_events(&events_path).expect("read");
            let head = canonical.last().map(|(_, e)| e.seq).unwrap_or(0);
            let ty = arg(&args, "type", "axio.poc.append");
            let payload: Value = serde_json::from_str(arg(&args, "payload", "{}")).unwrap_or(Value::Null);
            match append_event(
                &events_path,
                head,
                ty,
                if arg(&args, "goal-id", "") == "" { None } else { Some(arg(&args, "goal-id", "")) },
                if arg(&args, "task-id", "") == "" { None } else { Some(arg(&args, "task-id", "")) },
                payload,
            ) {
                Ok(ev) => println!("{}", json!({"ok": true, "event": ev})),
                Err(e) => {
                    println!("{}", json!({"ok": false, "error": e.to_string()}));
                    std::process::exit(2);
                }
            }
        }
        "lock-test" => {
            let home = PathBuf::from(arg(&args, "home", "."));
            match acquire_writer(&home) {
                Ok(_l) => println!("{}", json!({"ok": true, "acquired": true})),
                Err(e) => {
                    println!("{}", json!({"ok": false, "acquired": false, "error": "writer-busy", "detail": e.to_string()}));
                    std::process::exit(3);
                }
            }
        }
        other => {
            eprintln!("unknown command: {other}");
            std::process::exit(1);
        }
    }
}
