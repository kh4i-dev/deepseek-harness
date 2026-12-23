//! axio-sidecar — canonical journal + single-writer lock server.
//!
//! Subcommands:
//!   serve       --home DIR --port N [--ready-file FILE]
//!   bench       --home DIR --n N --mode naive|fast
//!   read        --home DIR           validate + report the canonical log
//!   append-one  --home DIR --type T [--goal-id G] [--task-id T] [--payload JSON]
//!   lock-test   --home DIR           try to acquire the writer lock, print result
//!   --version | version              print package semver JSON

mod journal;
mod projection;

use journal::{acquire_writer, append_event, events_since, read_events, FastAppender};
use projection::fold_events;
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

static SHUTDOWN: AtomicBool = AtomicBool::new(false);

#[cfg(windows)]
unsafe extern "system" fn console_ctrl_handler(_ctrl_type: u32) -> i32 {
    SHUTDOWN.store(true, Ordering::SeqCst);
    1
}

fn install_ctrl_handler() {
    #[cfg(windows)]
    unsafe {
        let _ = windows_sys::Win32::System::Console::SetConsoleCtrlHandler(
            Some(console_ctrl_handler),
            1,
        );
    }
}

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
    use windows_sys::Win32::System::ProcessStatus::{
        K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS_EX,
    };
    use windows_sys::Win32::System::Threading::GetCurrentProcess;
    let mut counters: PROCESS_MEMORY_COUNTERS_EX = unsafe { std::mem::zeroed() };
    counters.cb = std::mem::size_of::<PROCESS_MEMORY_COUNTERS_EX>() as u32;
    // K32GetProcessMemoryInfo accepts a PROCESS_MEMORY_COUNTERS_EX when cb is its size.
    let ok = unsafe {
        K32GetProcessMemoryInfo(
            GetCurrentProcess(),
            &mut counters as *mut PROCESS_MEMORY_COUNTERS_EX as *mut _,
            counters.cb,
        )
    };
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
                let ev = append_event(
                    &events_path,
                    head,
                    "axio.task.dispatched",
                    None,
                    Some(&format!("task-{i:06}")),
                    synthetic_payload(i),
                )
                .expect("append");
                lat.push(t.elapsed());
                head = ev.seq;
            }
        }
        _ => {
            // Sidecar fast path: handle open + head in memory, O(1) append.
            let mut app = FastAppender::open(&events_path).expect("open");
            for i in 0..n {
                let t = Instant::now();
                let ev = app
                    .append(
                        "axio.task.dispatched",
                        None,
                        Some(&format!("task-{i:06}")),
                        synthetic_payload(i),
                    )
                    .expect("append");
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

struct ServeMetrics {
    started_at: Instant,
    active_connections: AtomicUsize,
    total_appends: AtomicU64,
}

struct ConnectionGuard(Arc<ServeMetrics>);

impl Drop for ConnectionGuard {
    fn drop(&mut self) {
        self.0.active_connections.fetch_sub(1, Ordering::Relaxed);
    }
}

fn serve(home: PathBuf, port: u16, ready_file: Option<PathBuf>) {
    SHUTDOWN.store(false, Ordering::SeqCst);
    install_ctrl_handler();
    let lock = match acquire_writer(&home) {
        Ok(l) => l,
        Err(e) => {
            eprintln!(
                "{}",
                json!({"ok": false, "error": "writer-busy", "detail": e.to_string()})
            );
            std::process::exit(3);
        }
    };
    let events_path = home.join("events.jsonl");
    let app = FastAppender::open(&events_path).expect("open journal");
    let listener = TcpListener::bind(("127.0.0.1", port)).expect("bind");
    listener
        .set_nonblocking(true)
        .expect("set nonblocking listener");
    let bound_port = listener.local_addr().expect("local address").port();
    let ready = json!({
        "ok": true,
        "serving": true,
        "port": bound_port,
        "head": app.head,
        "pid": std::process::id(),
        "version": env!("CARGO_PKG_VERSION"),
    });
    eprintln!("{ready}");
    if let Some(path) = ready_file {
        // Readers poll for this file, so it must never be visible half written.
        let mut partial = path.clone().into_os_string();
        partial.push(".tmp");
        std::fs::write(&partial, format!("{ready}\n")).expect("write ready file");
        std::fs::rename(&partial, &path).expect("publish ready file");
    }
    let app = Arc::new(Mutex::new(app));
    let metrics = Arc::new(ServeMetrics {
        started_at: Instant::now(),
        active_connections: AtomicUsize::new(0),
        total_appends: AtomicU64::new(0),
    });
    let token = std::env::var("AXIO_SIDECAR_TOKEN").ok();
    while !SHUTDOWN.load(Ordering::Relaxed) {
        match listener.accept() {
            Ok((stream, _addr)) => {
                if stream.set_nonblocking(false).is_err() {
                    continue;
                }
                let app = Arc::clone(&app);
                let metrics = Arc::clone(&metrics);
                let events_path = events_path.clone();
                let token = token.clone();
                std::thread::spawn(move || {
                    handle_connection(stream, app, metrics, events_path, token)
                });
            }
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(10));
            }
            Err(e) => {
                eprintln!("{}", json!({"event": "sidecar.accept_error", "error": e.to_string()}));
                std::thread::sleep(Duration::from_millis(10));
            }
        }
    }
    let head = app.lock().map(|a| a.head).unwrap_or(0);
    drop(lock);
    eprintln!(
        "{}",
        json!({
            "event": "sidecar.stopped",
            "head": head,
            "total_appends": metrics.total_appends.load(Ordering::Relaxed),
        })
    );
}

const MAX_REQUEST_LINE: u64 = 16 * 1024 * 1024;
const MAX_RESPONSE_BYTES: usize = 64 * 1024 * 1024;

fn write_response(stream: &mut TcpStream, resp: &Value) -> bool {
    let encoded = match serde_json::to_string(resp) {
        Ok(s) if s.len() + 1 <= MAX_RESPONSE_BYTES => s,
        Ok(_) => serde_json::to_string(
            &json!({"ok": false, "error": "response exceeds 64 MiB limit"}),
        )
        .unwrap_or_else(|_| "{\"ok\":false,\"error\":\"response limit\"}".to_string()),
        Err(e) => serde_json::to_string(&json!({"ok": false, "error": e.to_string()}))
            .unwrap_or_else(|_| "{\"ok\":false,\"error\":\"encode failed\"}".to_string()),
    };
    writeln!(stream, "{encoded}").is_ok()
}

fn handle_connection(
    mut stream: TcpStream,
    app: Arc<Mutex<FastAppender>>,
    metrics: Arc<ServeMetrics>,
    events_path: PathBuf,
    token: Option<String>,
) {
    metrics.active_connections.fetch_add(1, Ordering::Relaxed);
    let _guard = ConnectionGuard(Arc::clone(&metrics));
    let _ = stream.set_read_timeout(Some(Duration::from_secs(30)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(30)));
    let mut reader = BufReader::new(match stream.try_clone() {
        Ok(s) => s,
        Err(_) => return,
    });
    loop {
        let mut line = String::new();
        let read = match Read::by_ref(&mut reader)
            .take(MAX_REQUEST_LINE + 1)
            .read_line(&mut line)
        {
            Ok(read) => read,
            Err(_) => return,
        };
        if read == 0 {
            return;
        }
        if line.len() as u64 > MAX_REQUEST_LINE || !line.ends_with('\n') {
            let _ = write_response(
                &mut stream,
                &json!({"ok": false, "error": "request line exceeds the limit or lacks a newline"}),
            );
            return;
        }
        let req: Value = match serde_json::from_str(line.trim()) {
            Ok(v) => v,
            Err(e) => {
                if !write_response(
                    &mut stream,
                    &json!({"ok": false, "error": format!("bad json: {e}")}),
                ) {
                    return;
                }
                continue;
            }
        };
        if token
            .as_deref()
            .is_some_and(|expected| req.get("token").and_then(|v| v.as_str()) != Some(expected))
        {
            if !write_response(&mut stream, &json!({"ok": false, "error": "unauthorized"})) {
                return;
            }
            continue;
        }
        let op = req.get("op").and_then(|v| v.as_str()).unwrap_or("");
        let mut should_stop = false;
        let resp = match app.lock() {
            Ok(mut app) => match op {
                "ping" => json!({"ok": true, "pong": true, "head": app.head}),
                "health" => json!({
                    "ok": true,
                    "status": "healthy",
                    "version": env!("CARGO_PKG_VERSION"),
                    "pid": std::process::id(),
                    "uptime_ms": metrics.started_at.elapsed().as_millis() as u64,
                    "head": app.head,
                    "active_connections": metrics.active_connections.load(Ordering::Relaxed),
                    "total_appends": metrics.total_appends.load(Ordering::Relaxed),
                    "rss_mb": rss_mb(),
                    "writer_lock_held": true,
                }),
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
                        Ok(ev) => {
                            metrics.total_appends.fetch_add(1, Ordering::Relaxed);
                            json!({"ok": true, "event": ev})
                        }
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
                "projection" => match read_events(&events_path) {
                    Ok((pairs, _)) => {
                        let events: Vec<_> = pairs.into_iter().map(|(_, ev)| ev).collect();
                        match fold_events(&events) {
                            Ok(state) => json!({"ok": true, "head": app.head, "state": state}),
                            Err(e) => json!({"ok": false, "error": e.to_string()}),
                        }
                    }
                    Err(e) => json!({"ok": false, "error": e.to_string()}),
                },
                "shutdown" => {
                    should_stop = true;
                    json!({"ok": true, "stopping": true})
                }
                _ => json!({"ok": false, "error": format!("unknown op {op}")}),
            },
            Err(_) => json!({"ok": false, "error": "journal unavailable"}),
        };
        if !write_response(&mut stream, &resp) {
            return;
        }
        if should_stop {
            SHUTDOWN.store(true, Ordering::SeqCst);
            return;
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
            let ready_file = match arg(&args, "ready-file", "") {
                "" => None,
                path => Some(PathBuf::from(path)),
            };
            serve(home, port, ready_file);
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
                    println!(
                        "{}",
                        json!({"ok": false, "error": "writer-busy", "detail": e.to_string()})
                    );
                    std::process::exit(3);
                }
            };
            let events_path = home.join("events.jsonl");
            let (canonical, _) = read_events(&events_path).expect("read");
            let head = canonical.last().map(|(_, e)| e.seq).unwrap_or(0);
            let ty = arg(&args, "type", "axio.poc.append");
            let payload: Value =
                serde_json::from_str(arg(&args, "payload", "{}")).unwrap_or(Value::Null);
            match append_event(
                &events_path,
                head,
                ty,
                if arg(&args, "goal-id", "") == "" {
                    None
                } else {
                    Some(arg(&args, "goal-id", ""))
                },
                if arg(&args, "task-id", "") == "" {
                    None
                } else {
                    Some(arg(&args, "task-id", ""))
                },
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
                    println!(
                        "{}",
                        json!({"ok": false, "acquired": false, "error": "writer-busy", "detail": e.to_string()})
                    );
                    std::process::exit(3);
                }
            }
        }
        "--version" | "version" => {
            println!(
                "{}",
                json!({"ok": true, "name": env!("CARGO_PKG_NAME"), "version": env!("CARGO_PKG_VERSION")})
            );
        }
        other => {
            eprintln!("unknown command: {other}");
            std::process::exit(1);
        }
    }
}
