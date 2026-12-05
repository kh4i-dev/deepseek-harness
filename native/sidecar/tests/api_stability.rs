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
        "axio-sidecar-api-{label}-{}-{nonce}",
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
            .stderr(Stdio::null());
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

fn wait_for_ready(ready: &Path) -> Value {
    let deadline = Instant::now() + Duration::from_secs(5);
    while !ready.exists() && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(20));
    }
    serde_json::from_str(&fs::read_to_string(ready).unwrap()).unwrap()
}

fn request(port: u16, req: &Value) -> Value {
    let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
    stream
        .set_read_timeout(Some(Duration::from_secs(3)))
        .unwrap();
    stream.write_all(format!("{req}\n").as_bytes()).unwrap();
    let mut response = String::new();
    BufReader::new(stream).read_line(&mut response).unwrap();
    serde_json::from_str(&response).unwrap()
}

#[test]
fn version_command_reports_semver() {
    let out = Command::new(env!("CARGO_BIN_EXE_axio-sidecar"))
        .arg("--version")
        .output()
        .unwrap();
    assert!(out.status.success());
    let parsed: Value = serde_json::from_slice(&out.stdout).unwrap();
    assert_eq!(parsed["ok"], true);
    assert_eq!(parsed["name"], "axio-sidecar");
    assert_eq!(parsed["version"], env!("CARGO_PKG_VERSION"));
}

#[test]
fn api_ops_head_events_since_and_projection_roundtrip() {
    let home = temp_home("ops");
    let ready = home.join("ready.json");
    let _server = TestServer::spawn(home.clone(), &ready, Some("secret-token"));
    let ready_json = wait_for_ready(&ready);
    assert_eq!(ready_json["version"], env!("CARGO_PKG_VERSION"));
    let port = ready_json["port"].as_u64().unwrap() as u16;

    let head0 = request(port, &json!({"op":"head","token":"secret-token"}));
    assert_eq!(head0["ok"], true);
    assert_eq!(head0["seq"], 0);

    let a1 = request(
        port,
        &json!({
            "op":"append",
            "token":"secret-token",
            "type":"axio.goal.accepted",
            "goalId":"g1",
            "taskId":null,
            "payload":{"text":"hello"}
        }),
    );
    assert_eq!(a1["ok"], true);
    assert_eq!(a1["event"]["seq"], 1);

    let a2 = request(
        port,
        &json!({
            "op":"append",
            "token":"secret-token",
            "type":"axio.task.planned",
            "goalId":"g1",
            "taskId":"t1",
            "payload":{"taskId":"t1","name":"t1","executor":"axio-dispatcher"}
        }),
    );
    assert_eq!(a2["ok"], true);
    assert_eq!(a2["event"]["seq"], 2);

    let slice = request(
        port,
        &json!({"op":"events_since","token":"secret-token","seq":1,"limit":10}),
    );
    assert_eq!(slice["ok"], true);
    assert_eq!(slice["events"].as_array().unwrap().len(), 1);
    assert_eq!(slice["events"][0]["seq"], 2);

    let proj = request(port, &json!({"op":"projection","token":"secret-token"}));
    assert_eq!(proj["ok"], true);
    assert_eq!(proj["head"], 2);
    assert_eq!(proj["state"]["goals"].as_array().unwrap().len(), 1);
    assert_eq!(proj["state"]["tasks"].as_array().unwrap().len(), 1);
}

#[test]
fn oversize_request_and_writer_busy_fail_closed() {
    let home = temp_home("limits");
    let ready = home.join("ready.json");
    let _server = TestServer::spawn(home.clone(), &ready, None);
    let port = wait_for_ready(&ready)["port"].as_u64().unwrap() as u16;

    // Concurrent lock-test must exit 3 with writer-busy
    let lock_out = Command::new(env!("CARGO_BIN_EXE_axio-sidecar"))
        .args(["lock-test", "--home", home.to_str().unwrap()])
        .output()
        .unwrap();
    assert_eq!(lock_out.status.code(), Some(3));
    let lock_json: Value = serde_json::from_slice(&lock_out.stdout).unwrap();
    assert_eq!(lock_json["ok"], false);
    assert_eq!(lock_json["error"], "writer-busy");

    // Request line > 16 MiB must fail closed without crashing server
    let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
    stream
        .set_read_timeout(Some(Duration::from_secs(3)))
        .unwrap();
    let big = "x".repeat(16 * 1024 * 1024 + 64);
    let _ = stream.write_all(big.as_bytes());
    let _ = stream.write_all(b"\n");
    let mut resp = String::new();
    let _ = BufReader::new(stream).read_line(&mut resp);
    if !resp.trim().is_empty() {
        let v: Value = serde_json::from_str(&resp).unwrap();
        assert_eq!(v["ok"], false);
    }

    // Server remains healthy after oversize attempt
    let ping = request(port, &json!({"op":"ping"}));
    assert_eq!(ping["ok"], true);
    assert_eq!(ping["pong"], true);
}

#[test]
fn torn_tail_is_truncated_safely_on_reopen() {
    let home = temp_home("torn-tail");
    fs::write(
        home.join("events.jsonl"),
        "{\"seq\":1,\"at\":\"2026-12-05T00:00:00.000Z\",\"type\":\"axio.goal.accepted\",\"goalId\":\"g1\",\"taskId\":null,\"payload\":{\"text\":\"ok\"}}\n{\"seq\":2,\"broken",
    )
    .unwrap();
    let ready = home.join("ready.json");
    let _server = TestServer::spawn(home.clone(), &ready, None);
    let port = wait_for_ready(&ready)["port"].as_u64().unwrap() as u16;

    let head = request(port, &json!({"op":"head"}));
    assert_eq!(head["seq"], 1);
    let next = request(
        port,
        &json!({"op":"append","type":"axio.task.planned","goalId":"g1","taskId":"t1","payload":{"taskId":"t1"}}),
    );
    assert_eq!(next["ok"], true);
    assert_eq!(next["event"]["seq"], 2);
}
