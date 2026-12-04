use napi_derive::napi;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Shutdown, SocketAddr, TcpStream};
use std::time::Duration;

const MAX_RESPONSE_BYTES: u64 = 64 * 1024 * 1024;

fn ipc_error(message: impl Into<String>) -> napi::Error {
    napi::Error::new(napi::Status::GenericFailure, message.into())
}

/// Perform one synchronous request against the loopback-only Rust sidecar.
/// The host's historical store API is synchronous, so this call deliberately
/// blocks the calling Node thread exactly as its former fsync append did.
#[napi(js_name = "sidecarRequest")]
pub fn sidecar_request(port: u16, timeout_ms: u32, request_json: String) -> napi::Result<String> {
    if request_json.len() as u64 > 16 * 1024 * 1024 {
        return Err(ipc_error("sidecar request exceeds 16 MiB"));
    }
    if timeout_ms == 0 {
        return Err(ipc_error("sidecar timeout must be greater than zero"));
    }
    let timeout = Duration::from_millis(timeout_ms as u64);
    let address = SocketAddr::from(([127, 0, 0, 1], port));
    let mut stream = TcpStream::connect_timeout(&address, timeout)
        .map_err(|error| ipc_error(format!("sidecar connect failed on 127.0.0.1:{port}: {error}")))?;
    stream.set_read_timeout(Some(timeout)).map_err(|error| ipc_error(error.to_string()))?;
    stream.set_write_timeout(Some(timeout)).map_err(|error| ipc_error(error.to_string()))?;
    stream.write_all(request_json.as_bytes()).map_err(|error| ipc_error(format!("sidecar write failed: {error}")))?;
    stream.write_all(b"\n").map_err(|error| ipc_error(format!("sidecar newline write failed: {error}")))?;
    stream.shutdown(Shutdown::Write).map_err(|error| ipc_error(format!("sidecar shutdown failed: {error}")))?;

    let mut response = String::new();
    let read = Read::by_ref(&mut BufReader::new(stream))
        .take(MAX_RESPONSE_BYTES + 1)
        .read_line(&mut response)
        .map_err(|error| ipc_error(format!("sidecar read failed: {error}")))?;
    if read == 0 {
        return Err(ipc_error("sidecar closed the connection without a response"));
    }
    if response.len() as u64 > MAX_RESPONSE_BYTES || !response.ends_with('\n') {
        return Err(ipc_error("sidecar response exceeds 64 MiB or is not newline-delimited"));
    }
    Ok(response.trim_end_matches(['\r', '\n']).to_string())
}
