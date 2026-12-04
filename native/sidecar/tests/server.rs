use serde_json::Value;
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
        "axio-sidecar-server-{label}-{}-{nonce}",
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
    fn spawn(home: PathBuf, port: u16, ready_file: &Path, token: Option<&str>) -> TestServer {
        let mut command = Command::new(env!("CARGO_BIN_EXE_axio-sidecar"));
        command
            .args([
                "serve",
                "--home",
                home.to_str().unwrap(),
                "--port",
                &port.to_string(),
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

fn wait_for_port(ready: &Path) -> u16 {
    let deadline = Instant::now() + Duration::from_secs(3);
    while !ready.exists() && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(25));
    }
    let ready_json: Value = serde_json::from_str(&fs::read_to_string(ready).unwrap()).unwrap();
    ready_json["port"].as_u64().unwrap() as u16
}

#[test]
fn idle_client_does_not_block_a_second_client() {
    let home = temp_home("concurrent-clients");
    let ready = home.join("ready.json");
    let _server = TestServer::spawn(home.clone(), 0, &ready, None);
    let port = wait_for_port(&ready);
    let _idle = TcpStream::connect(("127.0.0.1", port)).unwrap();

    let mut second = TcpStream::connect(("127.0.0.1", port)).unwrap();
    second
        .set_read_timeout(Some(Duration::from_millis(500)))
        .unwrap();
    second.write_all(b"{\"op\":\"ping\"}\n").unwrap();
    let mut response = String::new();
    BufReader::new(second).read_line(&mut response).unwrap();
    let response: Value = serde_json::from_str(&response).unwrap();
    assert_eq!(response["ok"], true);
    assert_eq!(response["pong"], true);
}

fn request(port: u16, request: &Value) -> Value {
    let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
    stream
        .set_read_timeout(Some(Duration::from_secs(2)))
        .unwrap();
    stream.write_all(format!("{request}\n").as_bytes()).unwrap();
    let mut response = String::new();
    BufReader::new(stream).read_line(&mut response).unwrap();
    serde_json::from_str(&response).unwrap()
}

#[test]
fn token_protects_requests_and_shared_appender_preserves_sequence() {
    let home = temp_home("auth-append");
    let ready = home.join("ready.json");
    let _server = TestServer::spawn(home.clone(), 0, &ready, Some("test-only-token"));
    let port = wait_for_port(&ready);
    let refused = request(port, &serde_json::json!({"op":"ping"}));
    assert_eq!(refused["ok"], false);
    assert_eq!(refused["error"], "unauthorized");

    let first = request(
        port,
        &serde_json::json!({"op":"append","token":"test-only-token","type":"axio.goal.accepted","goalId":null,"taskId":null,"payload":{"text":"one"}}),
    );
    let second = request(
        port,
        &serde_json::json!({"op":"append","token":"test-only-token","type":"axio.goal.accepted","goalId":null,"taskId":null,"payload":{"text":"two"}}),
    );
    assert_eq!(first["event"]["seq"], 1);
    assert_eq!(second["event"]["seq"], 2);
    assert_eq!(first["event"]["goalId"], Value::Null);
    assert!(fs::read_to_string(home.join("events.jsonl"))
        .unwrap()
        .contains("\"goalId\":null"));
}

#[test]
fn serve_writes_actual_bound_port_to_ready_file() {
    let home = temp_home("ready-file");
    let ready = home.join("ready.json");
    let _server = TestServer::spawn(home.clone(), 0, &ready, None);
    let deadline = Instant::now() + Duration::from_secs(3);
    while !ready.exists() && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(25));
    }
    assert!(ready.exists(), "server did not write its ready file");
    let ready_json: Value = serde_json::from_str(&fs::read_to_string(ready).unwrap()).unwrap();
    assert_eq!(ready_json["ok"], true);
    assert!(ready_json["port"].as_u64().unwrap() > 0);
    assert_eq!(
        ready_json["pid"].as_u64().unwrap(),
        _server.child.id() as u64
    );
}
