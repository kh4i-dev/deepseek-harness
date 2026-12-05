use serde_json::{json, Value};
use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

fn temp_home(label: &str) -> PathBuf {
    let nonce = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let home = std::env::temp_dir().join(format!(
        "axio-sidecar-hardening-{label}-{}-{nonce}",
        std::process::id()
    ));
    fs::create_dir_all(&home).unwrap();
    home
}

struct TestServer {
    child: Child,
    home: PathBuf,
}

impl TestServer {
    fn spawn(home: PathBuf, ready_file: &Path, token: Option<&str>) -> TestServer {
        let mut command = Command::new(env!("CARGO_BIN_EXE_axio-sidecar"));
        command
            .args([
                "serve",
                "--home",
                home.to_str().unwrap(),
                "--port",
                "0",
                "--ready-file",
                ready_file.to_str().unwrap(),
            ])
            .stdout(Stdio::null())
            .stderr(Stdio::piped());
        if let Some(token) = token {
            command.env("AXIO_SIDECAR_TOKEN", token);
        }
        let child = command.spawn().unwrap();
        TestServer { child, home }
    }
}

impl Drop for TestServer {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
        let _ = fs::remove_dir_all(&self.home);
    }
}

fn wait_for_port(ready: &Path) -> u16 {
    let deadline = Instant::now() + Duration::from_secs(5);
    while !ready.exists() && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(20));
    }
    let ready_json: Value = serde_json::from_str(&fs::read_to_string(ready).unwrap()).unwrap();
    ready_json["port"].as_u64().unwrap() as u16
}

fn request(port: u16, req: &Value) -> Value {
    let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
    stream
        .set_read_timeout(Some(Duration::from_secs(5)))
        .unwrap();
    stream.write_all(format!("{req}\n").as_bytes()).unwrap();
    let mut response = String::new();
    BufReader::new(stream).read_line(&mut response).unwrap();
    serde_json::from_str(&response).unwrap()
}

#[test]
fn health_endpoint_reports_metrics_and_logs_never_leak_token() {
    let home = temp_home("health");
    let ready = home.join("ready.json");
    let token = "super-secret-do-not-log-12345";
    let mut server = TestServer::spawn(home.clone(), &ready, Some(token));
    let port = wait_for_port(&ready);

    let appended = request(
        port,
        &json!({"op":"append","token":token,"type":"axio.goal.accepted","goalId":"g1","payload":{"text":"h"}}),
    );
    assert_eq!(appended["ok"], true);

    let health = request(port, &json!({"op":"health","token":token}));
    assert_eq!(health["ok"], true);
    assert_eq!(health["status"], "healthy");
    assert_eq!(health["version"], env!("CARGO_PKG_VERSION"));
    assert_eq!(health["head"], 1);
    assert_eq!(health["total_appends"], 1);
    assert_eq!(health["writer_lock_held"], true);
    assert!(health["uptime_ms"].as_u64().is_some());

    // Graceful shutdown via IPC must release writer lock cleanly
    let stopped = request(port, &json!({"op":"shutdown","token":token}));
    assert_eq!(stopped["ok"], true);
    assert_eq!(stopped["stopping"], true);

    let output = {
        let status = server.child.wait().unwrap();
        assert!(status.success());
        let mut stderr_text = String::new();
        if let Some(mut err) = server.child.stderr.take() {
            use std::io::Read;
            let _ = err.read_to_string(&mut stderr_text);
        }
        stderr_text
    };
    assert!(!output.contains(token), "stderr must never contain token");
    assert!(output.contains("sidecar.stopped"));

    // Lock must be immediately acquirable after graceful shutdown
    let lock_out = Command::new(env!("CARGO_BIN_EXE_axio-sidecar"))
        .args(["lock-test", "--home", home.to_str().unwrap()])
        .output()
        .unwrap();
    assert!(lock_out.status.success());
}

#[test]
fn burst_concurrent_appends_preserve_contiguous_sequence() {
    let home = temp_home("burst");
    let ready = home.join("ready.json");
    let _server = TestServer::spawn(home.clone(), &ready, None);
    let port = wait_for_port(&ready);

    let workers = 4;
    let per_worker = 250;
    let mut handles = Vec::new();
    for w in 0..workers {
        handles.push(std::thread::spawn(move || {
            let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
            stream
                .set_read_timeout(Some(Duration::from_secs(10)))
                .unwrap();
            let mut reader = BufReader::new(stream.try_clone().unwrap());
            for i in 0..per_worker {
                let req = json!({
                    "op": "append",
                    "type": "axio.task.dispatched",
                    "goalId": "g-burst",
                    "taskId": format!("t-{w}"),
                    "payload": {"worker": w, "iter": i}
                });
                stream.write_all(format!("{req}\n").as_bytes()).unwrap();
                let mut line = String::new();
                reader.read_line(&mut line).unwrap();
                let resp: Value = serde_json::from_str(&line).unwrap();
                assert_eq!(resp["ok"], true);
            }
        }));
    }
    for h in handles {
        h.join().unwrap();
    }

    let expected_total = (workers * per_worker) as u64;
    let health = request(port, &json!({"op":"health"}));
    assert_eq!(health["head"], expected_total);
    assert_eq!(health["total_appends"], expected_total);

    let events = request(
        port,
        &json!({"op":"events_since","seq":0,"limit":expected_total + 10}),
    );
    let arr = events["events"].as_array().unwrap();
    assert_eq!(arr.len(), expected_total as usize);
    for (idx, ev) in arr.iter().enumerate() {
        assert_eq!(ev["seq"], (idx + 1) as u64);
    }
}
