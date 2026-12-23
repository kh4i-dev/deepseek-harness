//! JSON state projection compatible with `foldEvents`/`applyEventToState` in
//! `extensions/axioren-orchestrator/src/store.js`.

use crate::journal::{Event, JournalError};
use serde_json::{json, Map, Number, Value};
use std::collections::HashMap;

/// Fold unordered canonical events into the bridge snapshot state.
///
/// Exact duplicate events are applied once; a different event at an already
/// seen sequence fails closed with `JournalError::ConflictingSeq`.
pub fn fold_events(events: &[Event]) -> Result<Value, JournalError> {
    let mut seen: HashMap<i64, String> = HashMap::new();
    let mut ordered = Vec::with_capacity(events.len());
    for event in events {
        let encoded = serde_json::to_string(event)
            .map_err(|error| JournalError::InvalidJson(error.to_string()))?;
        if let Some(previous) = seen.get(&event.seq) {
            if previous != &encoded {
                return Err(JournalError::ConflictingSeq(event.seq));
            }
            continue;
        }
        seen.insert(event.seq, encoded);
        ordered.push(event);
    }
    ordered.sort_by_key(|event| event.seq);

    let mut state = json!({
        "version": 1,
        "instanceId": null,
        "startedAt": null,
        "goals": [],
        "tasks": [],
        "eventSeq": 0,
    });
    for event in ordered {
        apply_event_to_state(&mut state, event)?;
    }
    Ok(state)
}

fn field<'a>(value: &'a Value, key: &str) -> Option<&'a Value> {
    value.as_object().and_then(|object| object.get(key))
}

fn nested<'a>(value: &'a Value, path: &[&str]) -> Option<&'a Value> {
    path.iter().fold(Some(value), |current, key| {
        current.and_then(|value| field(value, key))
    })
}

fn coalesce(values: &[Option<&Value>], default: Value) -> Value {
    for value in values.iter().copied().flatten() {
        if !value.is_null() {
            return value.clone();
        }
    }
    default
}

fn payload_value(payload: &Value, key: &str, default: Value) -> Value {
    coalesce(&[field(payload, key)], default)
}

fn object_mut(value: &mut Value) -> &mut Map<String, Value> {
    if !value.is_object() {
        *value = Value::Object(Map::new());
    }
    value.as_object_mut().expect("object initialized")
}

fn nested_object_mut<'a>(value: &'a mut Value, key: &str) -> &'a mut Map<String, Value> {
    let object = object_mut(value);
    let child = object
        .entry(key.to_string())
        .or_insert_with(|| Value::Object(Map::new()));
    object_mut(child)
}

fn tasks(state: &Value) -> &Vec<Value> {
    state
        .get("tasks")
        .and_then(Value::as_array)
        .expect("tasks array initialized")
}

fn goals(state: &Value) -> &Vec<Value> {
    state
        .get("goals")
        .and_then(Value::as_array)
        .expect("goals array initialized")
}

fn task_index(state: &Value, event: &Event) -> Option<usize> {
    let task_id = event.taskId.as_deref().filter(|id| !id.is_empty())?;
    tasks(state).iter().position(|task| {
        field(task, "taskId").and_then(Value::as_str) == Some(task_id)
    })
}

fn goal_index(state: &Value, event: &Event) -> Option<usize> {
    let goal_id = event.goalId.as_deref().filter(|id| !id.is_empty())?;
    goals(state).iter().position(|goal| {
        field(goal, "goalId").and_then(Value::as_str) == Some(goal_id)
    })
}

fn task_mut(state: &mut Value, index: usize) -> &mut Value {
    &mut state["tasks"][index]
}

fn goal_mut(state: &mut Value, index: usize) -> &mut Value {
    &mut state["goals"][index]
}

fn js_truthy(value: &Value) -> bool {
    match value {
        Value::Null => false,
        Value::Bool(value) => *value,
        Value::Number(value) => value
            .as_f64()
            .map(|number| number != 0.0 && !number.is_nan())
            .unwrap_or(false),
        Value::String(value) => !value.is_empty(),
        Value::Array(_) | Value::Object(_) => true,
    }
}

fn js_strict_eq(left: &Value, right: &Value) -> bool {
    match (left, right) {
        (Value::Number(left), Value::Number(right)) => left.as_f64() == right.as_f64(),
        _ => left == right,
    }
}

fn optional_js_strict_eq(left: Option<&Value>, right: Option<&Value>) -> bool {
    match (left, right) {
        (Some(left), Some(right)) => js_strict_eq(left, right),
        (None, None) => true,
        _ => false,
    }
}

fn js_string(value: Option<&Value>) -> String {
    match value {
        None => "undefined".to_string(),
        Some(Value::Null) => "null".to_string(),
        Some(Value::Bool(value)) => value.to_string(),
        Some(Value::Number(value)) => {
            let number = value.as_f64().unwrap_or_default();
            if number == 0.0 {
                "0".to_string()
            } else if number.is_finite()
                && number.fract() == 0.0
                && number >= i64::MIN as f64
                && number <= i64::MAX as f64
            {
                (number as i64).to_string()
            } else {
                value.to_string()
            }
        }
        Some(Value::String(value)) => value.clone(),
        Some(Value::Array(values)) => values
            .iter()
            .map(|value| match value {
                Value::Null => String::new(),
                Value::Array(_) | Value::Object(_) => js_string(Some(value)),
                _ => js_string(Some(value)),
            })
            .collect::<Vec<_>>()
            .join(","),
        Some(Value::Object(_)) => "[object Object]".to_string(),
    }
}

fn js_number(value: Option<&Value>) -> f64 {
    match value {
        None => f64::NAN,
        Some(Value::Null) => 0.0,
        Some(Value::Bool(value)) => {
            if *value {
                1.0
            } else {
                0.0
            }
        }
        Some(Value::Number(value)) => value.as_f64().unwrap_or(f64::NAN),
        Some(Value::String(value)) => {
            let value = value.trim();
            if value.is_empty() {
                0.0
            } else if let Some(hex) = value.strip_prefix("0x").or_else(|| value.strip_prefix("0X")) {
                u64::from_str_radix(hex, 16).map(|value| value as f64).unwrap_or(f64::NAN)
            } else {
                value.parse::<f64>().unwrap_or(f64::NAN)
            }
        }
        Some(Value::Array(values)) if values.is_empty() => 0.0,
        Some(Value::Array(values)) if values.len() == 1 => {
            let first = values.first().expect("one item");
            let text = if first.is_null() { String::new() } else { js_string(Some(first)) };
            js_number(Some(&Value::String(text)))
        }
        Some(Value::Array(_) | Value::Object(_)) => f64::NAN,
    }
}

fn json_number(value: f64) -> Value {
    if !value.is_finite() {
        // JSON.stringify emits null for NaN and infinities.
        return Value::Null;
    }
    if value == 0.0 {
        return json!(0);
    }
    if value.fract() == 0.0 && value >= i64::MIN as f64 && value <= i64::MAX as f64 {
        return json!(value as i64);
    }
    Number::from_f64(value)
        .map(Value::Number)
        .unwrap_or(Value::Null)
}

fn math_max(current: Option<&Value>, incoming: f64) -> Value {
    let current = current.map(|value| js_number(Some(value))).unwrap_or(f64::NAN);
    if current.is_nan() || incoming.is_nan() {
        Value::Null
    } else {
        json_number(current.max(incoming))
    }
}

fn math_max_nullish(current: Option<&Value>, incoming: f64) -> Value {
    let current = current.map(|value| js_number(Some(value))).unwrap_or(0.0);
    if current.is_nan() || incoming.is_nan() {
        Value::Null
    } else {
        json_number(current.max(incoming))
    }
}

fn add_number(current: Option<&Value>, increment: f64) -> Value {
    let current = current.map(|value| js_number(Some(value))).unwrap_or(f64::NAN);
    json_number(current + increment)
}

fn has_field(value: &Value, key: &str) -> bool {
    value
        .as_object()
        .map(|object| object.contains_key(key))
        .unwrap_or(false)
}

fn status_type(event_type: &str) -> Option<&'static str> {
    let suffix = event_type.strip_prefix("axio.task.")?;
    const STATUS_TYPES: &[&str] = &[
        "running",
        "interrupted",
        "recovering",
        "verifying",
        "done",
        "blocked",
        "failed",
        "cancelled",
    ];
    STATUS_TYPES.iter().copied().find(|status| *status == suffix)
}

fn apply_event_to_state(state: &mut Value, event: &Event) -> Result<(), JournalError> {
    let empty_payload;
    let payload = if event.payload.is_null() {
        empty_payload = json!({});
        &empty_payload
    } else {
        &event.payload
    };
    let task_index = task_index(state, event);
    let goal_index = goal_index(state, event);

    match event.event_type.as_str() {
        "axio.goal.admitted" => {
            let admitted_goal = field(payload, "goal");
            let admitted_tasks = field(payload, "tasks").and_then(Value::as_array);
            if !admitted_goal.map(js_truthy).unwrap_or(false) || admitted_tasks.is_none() {
                return Err(JournalError::InvalidFields);
            }
            let duplicate = match event.goalId.as_deref() {
                Some(goal_id) => goals(state).iter().any(|goal| {
                    field(goal, "goalId").and_then(Value::as_str) == Some(goal_id)
                }),
                None => goals(state).iter().any(|goal| {
                    field(goal, "goalId")
                        .map(|value| value.is_null())
                        .unwrap_or(true)
                }),
            };
            if !duplicate {
                state["goals"]
                    .as_array_mut()
                    .expect("goals array")
                    .push(admitted_goal.expect("checked").clone());
                state["tasks"]
                    .as_array_mut()
                    .expect("tasks array")
                    .extend(admitted_tasks.expect("checked").iter().cloned());
            }
        }
        "axio.goal.accepted" => {
            let Some(goal_id) = event.goalId.as_deref().filter(|id| !id.is_empty()) else {
                state["eventSeq"] = json!(state["eventSeq"].as_i64().unwrap_or(0).max(event.seq));
                return Ok(());
            };
            if goal_index.is_none() {
                state["goals"].as_array_mut().expect("goals array").push(json!({
                    "goalId": goal_id,
                    "text": payload_value(payload, "text", json!("")),
                    "createdAt": event.at,
                    "verdict": null,
                    "verdictAt": null,
                    "tasks": [],
                }));
            }
        }
        "axio.task.planned" => {
            let Some(task_id) = field(payload, "taskId").filter(|value| js_truthy(value)) else {
                state["eventSeq"] = json!(state["eventSeq"].as_i64().unwrap_or(0).max(event.seq));
                return Ok(());
            };
            if tasks(state)
                .iter()
                .any(|task| field(task, "taskId").map(|id| js_strict_eq(id, task_id)).unwrap_or(false))
            {
                state["eventSeq"] = json!(state["eventSeq"].as_i64().unwrap_or(0).max(event.seq));
                return Ok(());
            }
            let dependencies = field(payload, "dependencies")
                .and_then(Value::as_array)
                .map(|values| values.iter().map(|value| json!(js_string(Some(value)))).collect::<Vec<_>>())
                .unwrap_or_default();
            let goal_id = event
                .goalId
                .as_ref()
                .map(|value| json!(value))
                .unwrap_or(Value::Null);
            let idempotency_key = coalesce(
                &[field(payload, "idempotencyKey")],
                json!(format!(
                    "axio:{}:{}",
                    event.goalId.as_deref().unwrap_or("null"),
                    js_string(field(payload, "name"))
                )),
            );
            let planned = json!({
                "taskId": task_id,
                "goalId": goal_id,
                "name": coalesce(&[field(payload, "name")], task_id.clone()),
                "kind": payload_value(payload, "kind", Value::Null),
                "executor": payload_value(payload, "executor", Value::Null),
                "idempotencyKey": idempotency_key,
                "title": coalesce(&[field(payload, "title"), field(payload, "name")], task_id.clone()),
                "spec": payload_value(payload, "spec", json!({})),
                "complexity": payload_value(payload, "complexity", json!("unknown")),
                "dependencies": dependencies,
                "status": payload_value(payload, "status", json!("accepted")),
                "statusReason": payload_value(payload, "statusReason", Value::Null),
                "statusChangedAt": event.at,
                "attempts": 0,
                "maxAttempts": payload_value(payload, "maxAttempts", json!(2)),
                "sideEffects": [],
                "budget": {
                    "tokenBudget": payload_value(payload, "tokenBudget", Value::Null),
                    "usedTokens": null,
                    "tokensUnknown": true,
                },
                "verify": {
                    "checks": payload_value(payload, "verifyChecks", json!([])),
                    "passed": null,
                    "ranAt": null,
                    "source": null,
                },
                "hub": null,
                "dsh": null,
                "lease": null,
                "verdict": null,
            });
            state["tasks"].as_array_mut().expect("tasks array").push(planned);
            if let Some(goal_index) = goal_index {
                let goal = goal_mut(state, goal_index);
                if let Some(goal_tasks) = object_mut(goal)
                    .entry("tasks".to_string())
                    .or_insert_with(|| json!([]))
                    .as_array_mut()
                {
                    if !goal_tasks.iter().any(|id| js_strict_eq(id, task_id)) {
                        goal_tasks.push(task_id.clone());
                    }
                }
            }
        }
        "axio.route.decided" => {
            if let Some(index) = task_index {
                object_mut(task_mut(state, index)).insert("routeDecision".to_string(), json!({
                    "at": event.at,
                    "ruleId": payload_value(payload, "ruleId", Value::Null),
                    "chosen": payload_value(payload, "chosen", Value::Null),
                    "reason": payload_value(payload, "reason", Value::Null),
                    "criteria": payload_value(payload, "criteria", Value::Null),
                }));
            }
        }
        "axio.task.accepted" => {
            if let (Some(index), Some(executor)) = (task_index, field(payload, "executor").filter(|value| js_truthy(value))) {
                let task = task_mut(state, index);
                let kind = coalesce(&[field(payload, "kind"), field(task, "kind")], Value::Null);
                let object = object_mut(task);
                object.insert("executor".to_string(), executor.clone());
                object.insert("kind".to_string(), kind);
            }
        }
        "axio.workspace.quarantined" => {
            object_mut(state).insert("workspaceQuarantined".to_string(), json!(true));
        }
        "axio.task.workspace.before" => {
            if let Some(index) = task_index {
                object_mut(task_mut(state, index)).insert("workspaceBefore".to_string(), payload.clone());
            }
        }
        "axio.task.workspace.review" => {
            if let Some(index) = task_index {
                let task = task_mut(state, index);
                if field(task, "artifact").map(Value::is_null).unwrap_or(true) {
                    object_mut(task).insert("artifact".to_string(), json!({"files": []}));
                }
                nested_object_mut(task, "artifact").insert("workspace".to_string(), payload.clone());
            }
        }
        "axio.task.spawn.intent" => {
            if let Some(index) = task_index {
                let task = task_mut(state, index);
                let attempt = coalesce(&[field(payload, "attempt")], json!(0));
                let attempts = math_max(field(task, "attempts"), js_number(Some(&attempt)));
                let object = object_mut(task);
                object.insert("spawnIntent".to_string(), payload.clone());
                object.insert("attempts".to_string(), attempts);
            }
        }
        "worker.running" => {
            if let Some(index) = task_index {
                let task = task_mut(state, index);
                let worker_id = coalesce(&[field(payload, "workerId"), nested(task, &["dsh", "workerId"])], Value::Null);
                let attempt_id = coalesce(&[field(payload, "attemptId"), nested(task, &["dsh", "attemptId"])], Value::Null);
                let pid = coalesce(&[field(payload, "pid"), nested(task, &["dsh", "pid"])], Value::Null);
                let dsh = nested_object_mut(task, "dsh");
                dsh.insert("workerId".to_string(), worker_id);
                dsh.insert("attemptId".to_string(), attempt_id);
                dsh.insert("pid".to_string(), pid);
                dsh.insert("workerState".to_string(), json!("running"));
            }
        }
        "worker.stopping" => {
            if let Some(index) = task_index {
                nested_object_mut(task_mut(state, index), "dsh")
                    .insert("workerState".to_string(), json!("stopping"));
            }
        }
        "worker.exited" => {
            if let Some(index) = task_index {
                let task = task_mut(state, index);
                let exit_code = coalesce(&[field(payload, "exitCode"), nested(task, &["dsh", "exitCode"])], Value::Null);
                let worker_id = coalesce(&[field(payload, "workerId"), nested(task, &["dsh", "workerId"])], Value::Null);
                let attempt_id = coalesce(&[field(payload, "attemptId"), nested(task, &["dsh", "attemptId"])], Value::Null);
                let dsh = nested_object_mut(task, "dsh");
                dsh.insert("workerState".to_string(), json!("exited"));
                dsh.insert("exitCode".to_string(), exit_code);
                dsh.insert("workerId".to_string(), worker_id);
                dsh.insert("attemptId".to_string(), attempt_id);
            }
        }
        "worker.frame.invalid" | "worker.output.overflow" | "worker.io.timeout"
        | "worker.io.eof" | "worker.protocol.error" | "worker.io.stats" => {
            if let Some(index) = task_index {
                let task = task_mut(state, index);
                let mut io = coalesce(&[nested(task, &["dsh", "io"])], json!({
                    "invalidFrames": 0,
                    "droppedFrames": 0,
                    "droppedBytes": 0,
                    "timeouts": 0,
                    "eofs": 0,
                    "bytesRead": 0,
                    "bytesWritten": 0,
                    "framesReceived": 0,
                    "degraded": false,
                    "lastType": null,
                    "lastAt": null,
                }));
                if matches!(event.event_type.as_str(), "worker.frame.invalid" | "worker.protocol.error") {
                    let value = add_number(field(&io, "invalidFrames"), 1.0);
                    object_mut(&mut io).insert("invalidFrames".to_string(), value);
                }
                if event.event_type == "worker.output.overflow" {
                    for key in ["droppedFrames", "droppedBytes"] {
                        let detail = coalesce(&[nested(payload, &["detail", key])], json!(0));
                        let value = add_number(field(&io, key), js_number(Some(&detail)));
                        object_mut(&mut io).insert(key.to_string(), value);
                    }
                }
                if event.event_type == "worker.io.timeout" {
                    let value = add_number(field(&io, "timeouts"), 1.0);
                    object_mut(&mut io).insert("timeouts".to_string(), value);
                }
                if event.event_type == "worker.io.eof" {
                    let value = add_number(field(&io, "eofs"), 1.0);
                    object_mut(&mut io).insert("eofs".to_string(), value);
                }
                if event.event_type == "worker.io.stats" {
                    for key in ["bytesRead", "bytesWritten", "framesReceived"] {
                        let detail = coalesce(&[nested(payload, &["detail", key])], json!(0));
                        object_mut(&mut io).insert(key.to_string(), json_number(js_number(Some(&detail))));
                    }
                    for key in ["droppedFrames", "droppedBytes"] {
                        let detail = coalesce(&[nested(payload, &["detail", key])], json!(0));
                        let value = math_max(field(&io, key), js_number(Some(&detail)));
                        object_mut(&mut io).insert(key.to_string(), value);
                    }
                }
                let degraded = ["invalidFrames", "droppedFrames", "droppedBytes", "timeouts"]
                    .iter()
                    .any(|key| field(&io, key).map(|value| js_number(Some(value))).unwrap_or(0.0) > 0.0);
                let object = object_mut(&mut io);
                object.insert("degraded".to_string(), json!(degraded));
                object.insert("lastType".to_string(), json!(event.event_type));
                object.insert("lastAt".to_string(), json!(event.at));
                nested_object_mut(task, "dsh").insert("io".to_string(), io);
            }
        }
        "axio.task.worker.exit" => {
            if let Some(index) = task_index {
                let task = task_mut(state, index);
                {
                    let dsh = nested_object_mut(task, "dsh");
                    match field(payload, "code") {
                        Some(code) => {
                            dsh.insert("exitCode".to_string(), code.clone());
                        }
                        None => {
                            dsh.remove("exitCode");
                        }
                    }
                }
                object_mut(task).insert("workerExited".to_string(), json!(true));
                if ["sessionId", "finalText", "reason"]
                    .iter()
                    .any(|key| field(payload, key).map(js_truthy).unwrap_or(false))
                {
                    nested_object_mut(task, "dsh").insert("final".to_string(), json!({
                        "sessionId": payload_value(payload, "sessionId", Value::Null),
                        "finalText": payload_value(payload, "finalText", Value::Null),
                        "reason": payload_value(payload, "reason", Value::Null),
                        "toolCalls": payload_value(payload, "toolCalls", Value::Null),
                        "lines": null,
                    }));
                }
            }
        }
        "axio.task.side_effect.planned" => {
            let Some(index) = task_index else {
                state["eventSeq"] = json!(state["eventSeq"].as_i64().unwrap_or(0).max(event.seq));
                return Ok(());
            };
            let Some(write_id) = field(payload, "writeId").filter(|value| js_truthy(value)) else {
                state["eventSeq"] = json!(state["eventSeq"].as_i64().unwrap_or(0).max(event.seq));
                return Ok(());
            };
            let task = task_mut(state, index);
            let duplicate = field(task, "sideEffects")
                .and_then(Value::as_array)
                .map(|writes| writes.iter().any(|write| {
                    field(write, "writeId").map(|id| js_strict_eq(id, write_id)).unwrap_or(false)
                }))
                .unwrap_or(false);
            if duplicate {
                state["eventSeq"] = json!(state["eventSeq"].as_i64().unwrap_or(0).max(event.seq));
                return Ok(());
            }
            let write_index = js_string(Some(write_id))
                .split(":w")
                .nth(1)
                .map(|part| js_number(Some(&Value::String(part.to_string()))) - 1.0)
                .filter(|index| index.is_finite() && index.fract() == 0.0 && *index >= 0.0)
                .map(|index| index as usize);
            let write = write_index
                .and_then(|index| nested(task, &["spec", "writes"]).and_then(Value::as_array).and_then(|writes| writes.get(index)))
                .filter(|value| js_truthy(value))
                .cloned();
            let path = coalesce(&[field(payload, "path"), write.as_ref().and_then(|write| field(write, "path"))], Value::Null);
            let content = coalesce(&[write.as_ref().and_then(|write| field(write, "content"))], Value::Null);
            let expected_sha256 = coalesce(&[field(payload, "sha256")], write.as_ref()
                .and_then(|write| field(write, "content"))
                .and_then(Value::as_str)
                .map(|content| json!(sha256(content)))
                .unwrap_or(Value::Null));
            let side_effect = json!({
                "writeId": write_id,
                "path": path,
                "content": content,
                "expectedSha256": expected_sha256,
                "acknowledgedAt": null,
                "reconciledFrom": null,
            });
            let task = object_mut(task);
            task.entry("sideEffects".to_string())
                .or_insert_with(|| json!([]))
                .as_array_mut()
                .expect("sideEffects array")
                .push(side_effect);
        }
        "axio.task.dispatched" => {
            if let Some(index) = task_index {
                let task = task_mut(state, index);
                let incoming_attempt = field(payload, "attempt")
                    .filter(|value| value.is_number())
                    .map(|value| js_number(Some(value)))
                    .unwrap_or(0.0);
                let attempts = math_max(field(task, "attempts"), incoming_attempt);
                object_mut(task).insert("attempts".to_string(), attempts);
                match field(payload, "executor").and_then(Value::as_str) {
                    Some("dsh-agent-loop") => {
                        let attempt = field(payload, "attempt")
                            .and_then(Value::as_f64)
                            .filter(|value| value.is_finite() && value.fract() == 0.0)
                            .map(json_number)
                            .unwrap_or_else(|| {
                                let previous = coalesce(&[nested(task, &["dsh", "attempt"])], json!(0));
                                json_number(js_number(Some(&previous)) + 1.0)
                            });
                        let pid = coalesce(&[field(payload, "pid"), nested(task, &["dsh", "pid"])], Value::Null);
                        let spawn_count = math_max_nullish(nested(task, &["dsh", "spawnCount"]), js_number(Some(&attempt)));
                        let exit_code = coalesce(&[nested(task, &["dsh", "exitCode"])], Value::Null);
                        let dsh = nested_object_mut(task, "dsh");
                        dsh.insert("pid".to_string(), pid);
                        dsh.insert("attempt".to_string(), attempt);
                        dsh.insert("spawnCount".to_string(), spawn_count);
                        dsh.insert("exitCode".to_string(), exit_code);
                    }
                    Some("hub-orchestrator") => {
                        let hub_task_id = coalesce(&[field(payload, "hubTaskId"), nested(task, &["hub", "hubTaskId"])], Value::Null);
                        let run_id = coalesce(&[field(payload, "runId"), nested(task, &["hub", "runId"])], Value::Null);
                        let admission_key = field(task, "idempotencyKey").cloned().unwrap_or(Value::Null);
                        let hub = nested_object_mut(task, "hub");
                        hub.insert("hubTaskId".to_string(), hub_task_id);
                        hub.insert("runId".to_string(), run_id);
                        hub.insert("admissionKey".to_string(), admission_key);
                    }
                    _ => {}
                }
            }
        }
        "axio.task.side_effect.acked" => {
            if let Some(index) = task_index {
                let task = task_mut(state, index);
                if let Some(write) = field(task, "sideEffects")
                    .and_then(Value::as_array)
                    .and_then(|writes| writes.iter().position(|write| {
                        optional_js_strict_eq(field(write, "writeId"), field(payload, "writeId"))
                    }))
                {
                    if field(&task["sideEffects"][write], "acknowledgedAt")
                        .map(|value| !js_truthy(value))
                        .unwrap_or(true)
                    {
                        task["sideEffects"][write]["acknowledgedAt"] = json!(event.at);
                    }
                }
            }
        }
        "axio.task.reconciled" => {
            if field(payload, "state").and_then(Value::as_str) == Some("written") {
                if let Some(index) = task_index {
                    let task = task_mut(state, index);
                    if let Some(write) = field(task, "sideEffects")
                        .and_then(Value::as_array)
                        .and_then(|writes| writes.iter().position(|write| {
                            optional_js_strict_eq(field(write, "writeId"), field(payload, "writeId"))
                        }))
                    {
                        let acknowledged_at = coalesce(&[field(&task["sideEffects"][write], "acknowledgedAt")], json!(event.at));
                        let reconciled_from = coalesce(&[field(payload, "reconciledFrom")], json!(event.at));
                        task["sideEffects"][write]["acknowledgedAt"] = acknowledged_at;
                        task["sideEffects"][write]["reconciledFrom"] = reconciled_from;
                    }
                }
            }
        }
        "axio.task.verify" => {
            if let Some(index) = task_index {
                let task = task_mut(state, index);
                let checks = nested(task, &["verify", "checks"]).cloned().unwrap_or(Value::Null);
                object_mut(task).insert("verify".to_string(), json!({
                    "checks": checks,
                    "passed": payload_value(payload, "passed", Value::Null),
                    "results": payload_value(payload, "results", json!([])),
                    "ranAt": event.at,
                    "source": payload_value(payload, "source", Value::Null),
                }));
                if has_field(payload, "tokensUsed") && field(payload, "tokensUsed").map(Value::is_number).unwrap_or(false) {
                    let budget = nested_object_mut(task, "budget");
                    budget.insert("usedTokens".to_string(), field(payload, "tokensUsed").expect("checked").clone());
                    budget.insert("tokensUnknown".to_string(), json!(false));
                }
                if has_field(payload, "verification") || has_field(payload, "review") {
                    let verification = coalesce(&[
                        field(payload, "verification"),
                        nested(task, &["hub", "verifyEvidence", "verification"]),
                    ], Value::Null);
                    let review = coalesce(&[
                        field(payload, "review"),
                        nested(task, &["hub", "verifyEvidence", "review"]),
                    ], Value::Null);
                    let evidence = nested_object_mut(task, "hub")
                        .entry("verifyEvidence".to_string())
                        .or_insert_with(|| json!({}));
                    object_mut(evidence).insert("verification".to_string(), verification);
                    object_mut(evidence).insert("review".to_string(), review);
                }
            }
        }
        "axio.task.hub.subtasks" => {
            if let Some(index) = task_index {
                let count = field(payload, "count").filter(|value| value.is_number()).cloned().unwrap_or(Value::Null);
                let nodes = field(payload, "nodes").filter(|value| value.is_array()).cloned().unwrap_or(Value::Null);
                nested_object_mut(task_mut(state, index), "hub").insert("subtasks".to_string(), json!({
                    "count": count,
                    "nodes": nodes,
                    "source": payload_value(payload, "source", Value::Null),
                    "at": event.at,
                }));
            }
        }
        "axio.task.permission.blocked" => {
            if let Some(index) = task_index {
                object_mut(task_mut(state, index)).insert("permission".to_string(), json!({
                    "mode": payload_value(payload, "mode", Value::Null),
                    "decision": payload_value(payload, "decision", Value::Null),
                    "checked": payload_value(payload, "checked", Value::Null),
                    "violations": payload_value(payload, "violations", json!([])),
                    "enforcedAt": event.at,
                    "sideEffectBlocked": field(payload, "sideEffectBlocked") == Some(&json!(true)),
                }));
            }
        }
        "axio.task.isolation.blocked" => {
            if let Some(index) = task_index {
                object_mut(task_mut(state, index)).insert("isolation".to_string(), json!({
                    "ok": false,
                    "code": payload_value(payload, "code", Value::Null),
                    "message": payload_value(payload, "message", Value::Null),
                    "detail": payload_value(payload, "detail", json!({})),
                    "enforcedAt": event.at,
                    "spawnBlocked": field(payload, "spawnBlocked") == Some(&json!(true)),
                    "doNotDeleteRealHome": field(payload, "doNotDeleteRealHome") == Some(&json!(true)),
                }));
            }
        }
        "axio.task.budget.blocked" => {
            if let Some(index) = task_index {
                let used_tokens = field(payload, "usedTokens").filter(|value| value.is_number()).cloned().unwrap_or(Value::Null);
                object_mut(task_mut(state, index)).insert("budget".to_string(), json!({
                    "tokenBudget": payload_value(payload, "tokenBudget", Value::Null),
                    "usedTokens": used_tokens,
                    "tokensUnknown": field(payload, "tokensUnknown") != Some(&json!(false)),
                    "enforced": payload_value(payload, "enforced", Value::Null),
                }));
            }
        }
        "axio.task.budget.declared" => {
            if let Some(index) = task_index {
                let budget = nested_object_mut(task_mut(state, index), "budget");
                budget.insert("tokenBudget".to_string(), payload_value(payload, "tokenBudget", Value::Null));
                budget.insert("runtimeEnforcement".to_string(), payload_value(payload, "runtimeEnforcement", json!("BUDGET_ENFORCEMENT_UNSUPPORTED")));
                budget.insert("enforcementSource".to_string(), payload_value(payload, "source", Value::Null));
            }
        }
        "axio.task.budget.used" => {
            if let Some(index) = task_index {
                if field(payload, "tokensUnknown") == Some(&json!(false))
                    && field(payload, "usedTokens").map(Value::is_number).unwrap_or(false)
                {
                    let budget = nested_object_mut(task_mut(state, index), "budget");
                    budget.insert("usedTokens".to_string(), field(payload, "usedTokens").expect("checked").clone());
                    budget.insert("tokensUnknown".to_string(), json!(false));
                }
            }
        }
        "axio.task.loop.owner" => {
            if let Some(index) = task_index {
                if payload.is_object() && field(payload, "runId").and_then(Value::as_str).is_some() {
                    object_mut(task_mut(state, index)).insert("loopOwner".to_string(), payload.clone());
                }
            }
        }
        "axio.task.review" => {
            if let Some(index) = task_index {
                let task = task_mut(state, index);
                let mut history = nested(task, &["review", "history"])
                    .and_then(Value::as_array)
                    .cloned()
                    .unwrap_or_default();
                if !history.iter().any(|entry| field(entry, "seq").and_then(Value::as_i64) == Some(event.seq)) {
                    history.push(json!({
                        "seq": event.seq,
                        "at": event.at,
                        "verdict": payload_value(payload, "verdict", Value::Null),
                        "blockers": payload_value(payload, "blockers", json!([])),
                    }));
                }
                let review = json!({
                    "reviewer": coalesce(&[field(payload, "reviewer"), nested(task, &["review", "reviewer"])], Value::Null),
                    "verdict": coalesce(&[field(payload, "verdict"), nested(task, &["review", "verdict"])], Value::Null),
                    "blockers": payload_value(payload, "blockers", json!([])),
                    "checks": coalesce(&[field(payload, "checks"), nested(task, &["review", "checks"])], Value::Null),
                    "reviewedAt": event.at,
                    "repairs": field(payload, "repairs").filter(|value| value.is_number()).cloned().unwrap_or_else(|| coalesce(&[nested(task, &["review", "repairs"])], json!(0))),
                    "maxRepairs": field(payload, "maxRepairs").filter(|value| value.is_number()).cloned().unwrap_or_else(|| coalesce(&[nested(task, &["review", "maxRepairs"])], json!(1))),
                    "history": history,
                });
                object_mut(task).insert("review".to_string(), review);
            }
        }
        "axio.task.repair" => {
            if let Some(index) = task_index {
                let task = task_mut(state, index);
                let repair = json!({
                    "lastCause": payload_value(payload, "cause", Value::Null),
                    "repairs": field(payload, "repairs").filter(|value| value.is_number()).cloned().unwrap_or_else(|| coalesce(&[nested(task, &["repair", "repairs"])], json!(0))),
                    "maxRepairs": field(payload, "maxRepairs").filter(|value| value.is_number()).cloned().unwrap_or_else(|| coalesce(&[nested(task, &["repair", "maxRepairs"])], json!(1))),
                    "nextAttempt": field(payload, "nextAttempt").filter(|value| value.is_number()).cloned().unwrap_or_else(|| coalesce(&[nested(task, &["repair", "nextAttempt"])], Value::Null)),
                    "bounded": field(payload, "bounded") == Some(&json!(true)),
                    "at": event.at,
                });
                object_mut(task).insert("repair".to_string(), repair);
            }
        }
        "axio.task.artifact.diff" => {
            if let Some(index) = task_index {
                let task = task_mut(state, index);
                if field(task, "artifact").map(Value::is_null).unwrap_or(true) {
                    object_mut(task).insert("artifact".to_string(), json!({"source": null, "files": []}));
                }
                let mut files = nested(task, &["artifact", "files"])
                    .and_then(Value::as_array)
                    .cloned()
                    .unwrap_or_default();
                let existing = files.iter().position(|file| optional_js_strict_eq(field(file, "path"), field(payload, "path")));
                let mut entry = Map::new();
                if let Some(path) = field(payload, "path") {
                    entry.insert("path".to_string(), path.clone());
                }
                entry.insert("sizeBytes".to_string(), payload_value(payload, "sizeBytes", Value::Null));
                entry.insert("diff".to_string(), json!({
                    "source": payload_value(payload, "diffSource", Value::Null),
                    "text": payload_value(payload, "diffText", Value::Null),
                    "truncated": field(payload, "truncated") == Some(&json!(true)),
                }));
                if let Some(index) = existing {
                    object_mut(&mut files[index]).extend(entry);
                } else {
                    files.push(Value::Object(entry));
                }
                nested_object_mut(task, "artifact").insert("files".to_string(), json!(files));
                let set_source = field(payload, "diffSource").map(js_truthy).unwrap_or(false)
                    && !nested(task, &["artifact", "source"]).map(js_truthy).unwrap_or(false);
                if set_source {
                    let source = field(payload, "diffSource").expect("checked").clone();
                    nested_object_mut(task, "artifact").insert("source".to_string(), source);
                }
            }
        }
        "axio.verdict.issued" => {
            if let Some(index) = goal_index {
                let goal = goal_mut(state, index);
                let verdict = coalesce(&[field(payload, "verdict"), field(goal, "verdict")], Value::Null);
                let object = object_mut(goal);
                object.insert("verdict".to_string(), verdict);
                object.insert("verdictAt".to_string(), json!(event.at));
            }
        }
        _ => {
            if let (Some(status), Some(index)) = (status_type(&event.event_type), task_index) {
                let task = task_mut(state, index);
                if field(task, "status").and_then(Value::as_str) != Some(status) {
                    object_mut(task).insert("status".to_string(), json!(status));
                    object_mut(task).insert("statusReason".to_string(), payload_value(payload, "reason", Value::Null));
                    object_mut(task).insert("statusChangedAt".to_string(), json!(event.at));
                    if status == "done" && nested(task, &["verify", "passed"]) == Some(&json!(true)) {
                        let verdict = coalesce(&[field(task, "verdict")], json!("verified"));
                        object_mut(task).insert("verdict".to_string(), verdict);
                    }
                    if status == "blocked" {
                        let verdict = coalesce(&[field(task, "verdict")], json!("blocked"));
                        object_mut(task).insert("verdict".to_string(), verdict);
                    }
                    if status == "failed" {
                        let verdict = coalesce(&[field(task, "verdict")], json!("rejected"));
                        object_mut(task).insert("verdict".to_string(), verdict);
                    }
                }
            }
        }
    }

    let event_seq = state["eventSeq"].as_i64().unwrap_or(0).max(event.seq);
    state["eventSeq"] = json!(event_seq);
    Ok(())
}

/// SHA-256 for `side_effect.planned`, matching Node's UTF-8 `sha256` helper.
fn sha256(text: &str) -> String {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
        0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
        0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
        0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
        0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
        0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
        0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
        0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
        0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let mut hash = [
        0x6a09e667u32,
        0xbb67ae85,
        0x3c6ef372,
        0xa54ff53a,
        0x510e527f,
        0x9b05688c,
        0x1f83d9ab,
        0x5be0cd19,
    ];
    let mut bytes = text.as_bytes().to_vec();
    let bit_length = (bytes.len() as u64).wrapping_mul(8);
    bytes.push(0x80);
    while bytes.len() % 64 != 56 {
        bytes.push(0);
    }
    bytes.extend_from_slice(&bit_length.to_be_bytes());

    for chunk in bytes.chunks_exact(64) {
        let mut words = [0u32; 64];
        for (index, word) in words.iter_mut().take(16).enumerate() {
            *word = u32::from_be_bytes(chunk[index * 4..index * 4 + 4].try_into().expect("four bytes"));
        }
        for index in 16..64 {
            let s0 = words[index - 15].rotate_right(7) ^ words[index - 15].rotate_right(18) ^ (words[index - 15] >> 3);
            let s1 = words[index - 2].rotate_right(17) ^ words[index - 2].rotate_right(19) ^ (words[index - 2] >> 10);
            words[index] = words[index - 16]
                .wrapping_add(s0)
                .wrapping_add(words[index - 7])
                .wrapping_add(s1);
        }
        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut h] = hash;
        for index in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let choice = (e & f) ^ ((!e) & g);
            let temp1 = h
                .wrapping_add(s1)
                .wrapping_add(choice)
                .wrapping_add(K[index])
                .wrapping_add(words[index]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let majority = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(majority);
            h = g;
            g = f;
            f = e;
            e = d.wrapping_add(temp1);
            d = c;
            c = b;
            b = a;
            a = temp1.wrapping_add(temp2);
        }
        for (state, value) in hash.iter_mut().zip([a, b, c, d, e, f, g, h]) {
            *state = state.wrapping_add(value);
        }
    }
    hash.iter().map(|word| format!("{word:08x}")).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn events(raw: &str) -> Vec<Event> {
        serde_json::from_str(raw).expect("valid event JSON literal")
    }

    fn fold(raw: &str) -> Value {
        fold_events(&events(raw)).expect("fold succeeds")
    }

    #[test]
    fn projection_initial_state() {
        assert_eq!(fold("[]"), json!({
            "version": 1,
            "instanceId": null,
            "startedAt": null,
            "goals": [],
            "tasks": [],
            "eventSeq": 0,
        }));
    }

    #[test]
    fn projection_unsorted_and_exact_duplicates() {
        let state = fold(r#"[
            {"seq":3,"at":"t3","type":"axio.task.dispatched","goalId":"g1","taskId":"t1","payload":{"executor":"dsh-agent-loop","pid":7,"attempt":1}},
            {"seq":2,"at":"t2","type":"axio.task.planned","goalId":"g1","taskId":"t1","payload":{"taskId":"t1","name":"note","spec":{"writes":[]}}},
            {"seq":1,"at":"t1","type":"axio.goal.accepted","goalId":"g1","taskId":null,"payload":{"text":"goal"}},
            {"seq":2,"at":"t2","type":"axio.task.planned","goalId":"g1","taskId":"t1","payload":{"taskId":"t1","name":"note","spec":{"writes":[]}}},
            {"seq":3,"at":"t3","type":"axio.task.dispatched","goalId":"g1","taskId":"t1","payload":{"executor":"dsh-agent-loop","pid":7,"attempt":1}}
        ]"#);
        assert_eq!(state["eventSeq"], 3);
        assert_eq!(state["goals"].as_array().unwrap().len(), 1);
        assert_eq!(state["tasks"].as_array().unwrap().len(), 1);
        assert_eq!(state["tasks"][0]["dsh"]["spawnCount"], 1);
        assert_eq!(state["tasks"][0]["dsh"]["pid"], 7);
        assert_eq!(state["goals"][0]["tasks"], json!(["t1"]));
    }

    #[test]
    fn projection_conflicting_sequence_fails_closed() {
        let error = fold_events(&events(r#"[
            {"seq":1,"at":"t1","type":"axio.goal.accepted","goalId":"g1","payload":{"text":"first"}},
            {"seq":1,"at":"t1","type":"axio.goal.accepted","goalId":"g1","payload":{"text":"conflict"}}
        ]"#)).unwrap_err();
        assert!(matches!(error, JournalError::ConflictingSeq(1)));
        assert_eq!(error.to_string(), "conflicting event sequence 1");
    }

    #[test]
    fn projection_goal_task_lifecycle_pause_resume_and_verdict() {
        let state = fold(r#"[
            {"seq":1,"at":"t1","type":"axio.goal.accepted","goalId":"g1","payload":{"text":"lifecycle"}},
            {"seq":2,"at":"t2","type":"axio.task.planned","goalId":"g1","taskId":"t1","payload":{"taskId":"t1","name":"note","executor":"old","kind":"old","dependencies":[1,null,true]}},
            {"seq":3,"at":"t3","type":"axio.task.accepted","goalId":"g1","taskId":"t1","payload":{"executor":"dsh-agent-loop"}},
            {"seq":4,"at":"t4","type":"axio.task.running","goalId":"g1","taskId":"t1","payload":{"reason":"spawned"}},
            {"seq":5,"at":"t5","type":"axio.task.interrupted","goalId":"g1","taskId":"t1","payload":{"reason":"paused by worker exit"}},
            {"seq":6,"at":"t6","type":"axio.task.recovering","goalId":"g1","taskId":"t1","payload":{"reason":"resume reconciliation"}},
            {"seq":7,"at":"t7","type":"axio.task.verify","goalId":"g1","taskId":"t1","payload":{"passed":true,"results":[{"ok":true}],"source":"bridge-node"}},
            {"seq":8,"at":"t8","type":"axio.task.verifying","goalId":"g1","taskId":"t1","payload":{}},
            {"seq":9,"at":"t9","type":"axio.task.done","goalId":"g1","taskId":"t1","payload":{"reason":"verified"}},
            {"seq":10,"at":"t10","type":"axio.verdict.issued","goalId":"g1","payload":{"verdict":"verified"}}
        ]"#);
        let task = &state["tasks"][0];
        assert_eq!(task["status"], "done");
        assert_eq!(task["statusReason"], "verified");
        assert_eq!(task["statusChangedAt"], "t9");
        assert_eq!(task["executor"], "dsh-agent-loop");
        assert_eq!(task["kind"], "old");
        assert_eq!(task["dependencies"], json!(["1", "null", "true"]));
        assert_eq!(task["verdict"], "verified");
        assert_eq!(task["verify"]["passed"], true);
        assert_eq!(state["goals"][0]["verdict"], "verified");
        assert_eq!(state["goals"][0]["verdictAt"], "t10");
        assert_eq!(state["eventSeq"], 10);
    }

    #[test]
    fn projection_worker_lifecycle_io_counters_and_final_summary() {
        let state = fold(r#"[
            {"seq":1,"at":"t1","type":"axio.task.planned","taskId":"t1","payload":{"taskId":"t1"}},
            {"seq":2,"at":"t2","type":"worker.running","taskId":"t1","payload":{"workerId":"w1","attemptId":"a1","pid":42}},
            {"seq":3,"at":"t3","type":"worker.frame.invalid","taskId":"t1","payload":{}},
            {"seq":4,"at":"t4","type":"worker.output.overflow","taskId":"t1","payload":{"detail":{"droppedFrames":2,"droppedBytes":12.5}}},
            {"seq":5,"at":"t5","type":"worker.io.timeout","taskId":"t1","payload":{}},
            {"seq":6,"at":"t6","type":"worker.io.eof","taskId":"t1","payload":{}},
            {"seq":7,"at":"t7","type":"worker.protocol.error","taskId":"t1","payload":{}},
            {"seq":8,"at":"t8","type":"worker.io.stats","taskId":"t1","payload":{"detail":{"bytesRead":100,"bytesWritten":50,"framesReceived":4,"droppedFrames":1,"droppedBytes":20}}},
            {"seq":9,"at":"t9","type":"worker.stopping","taskId":"t1","payload":{}},
            {"seq":10,"at":"t10","type":"worker.exited","taskId":"t1","payload":{"exitCode":7}},
            {"seq":11,"at":"t11","type":"axio.task.worker.exit","taskId":"t1","payload":{"code":7,"sessionId":"s1","finalText":"done","reason":"exit","toolCalls":2}}
        ]"#);
        let task = &state["tasks"][0];
        let io = &task["dsh"]["io"];
        assert_eq!(io["invalidFrames"], 2);
        assert_eq!(io["droppedFrames"], 2);
        assert_eq!(io["droppedBytes"], 20);
        assert_eq!(io["timeouts"], 1);
        assert_eq!(io["eofs"], 1);
        assert_eq!(io["bytesRead"], 100);
        assert_eq!(io["bytesWritten"], 50);
        assert_eq!(io["framesReceived"], 4);
        assert_eq!(io["degraded"], true);
        assert_eq!(io["lastType"], "worker.io.stats");
        assert_eq!(io["lastAt"], "t8");
        assert_eq!(task["dsh"]["workerId"], "w1");
        assert_eq!(task["dsh"]["attemptId"], "a1");
        assert_eq!(task["dsh"]["pid"], 42);
        assert_eq!(task["dsh"]["workerState"], "exited");
        assert_eq!(task["dsh"]["exitCode"], 7);
        assert_eq!(task["workerExited"], true);
        assert_eq!(task["dsh"]["final"], json!({"sessionId":"s1","finalText":"done","reason":"exit","toolCalls":2,"lines":null}));
    }

    #[test]
    fn projection_budget_declaration_usage_and_blocked_evidence() {
        let state = fold(r#"[
            {"seq":1,"at":"t1","type":"axio.task.planned","taskId":"t1","payload":{"taskId":"t1","tokenBudget":50}},
            {"seq":2,"at":"t2","type":"axio.task.planned","taskId":"t2","payload":{"taskId":"t2"}},
            {"seq":3,"at":"t3","type":"axio.task.budget.declared","taskId":"t1","payload":{"tokenBudget":100,"runtimeEnforcement":"ENFORCED","source":"dispatcher"}},
            {"seq":4,"at":"t4","type":"axio.task.budget.used","taskId":"t1","payload":{"usedTokens":99,"tokensUnknown":true}},
            {"seq":5,"at":"t5","type":"axio.task.budget.used","taskId":"t1","payload":{"usedTokens":12.5,"tokensUnknown":false}},
            {"seq":6,"at":"t6","type":"axio.task.budget.blocked","taskId":"t2","payload":{"tokenBudget":200,"usedTokens":201,"tokensUnknown":false,"enforced":{"kind":"pre-model"}}}
        ]"#);
        let used = &state["tasks"][0]["budget"];
        assert_eq!(used["tokenBudget"], 100);
        assert_eq!(used["usedTokens"], 12.5);
        assert_eq!(used["tokensUnknown"], false);
        assert_eq!(used["runtimeEnforcement"], "ENFORCED");
        assert_eq!(used["enforcementSource"], "dispatcher");
        assert_eq!(state["tasks"][1]["budget"], json!({
            "tokenBudget": 200,
            "usedTokens": 201,
            "tokensUnknown": false,
            "enforced": {"kind":"pre-model"},
        }));
    }

    #[test]
    fn projection_loop_owner_last_valid_record_wins() {
        let state = fold(r#"[
            {"seq":1,"at":"t1","type":"axio.task.planned","taskId":"t1","payload":{"taskId":"t1"}},
            {"seq":2,"at":"t2","type":"axio.task.loop.owner","taskId":"t1","payload":{"runId":"run-1","phase":"open","attempt":1}},
            {"seq":3,"at":"t3","type":"axio.task.loop.owner","taskId":"t1","payload":{"phase":"ignored without runId"}},
            {"seq":4,"at":"t4","type":"axio.task.loop.owner","taskId":"t1","payload":{"runId":"run-1","phase":"closed","exitCode":0}}
        ]"#);
        assert_eq!(state["tasks"][0]["loopOwner"], json!({"runId":"run-1","phase":"closed","exitCode":0}));
    }

    #[test]
    fn projection_side_effects_workspace_route_and_dsh_spawn() {
        let state = fold(r#"[
            {"seq":1,"at":"t1","type":"axio.task.planned","goalId":"g1","taskId":"t1","payload":{"taskId":"t1","name":"write","spec":{"writes":[{"path":"a.txt","content":"abc"}]},"verifyChecks":[{"type":"contains"}]}},
            {"seq":2,"at":"t2","type":"axio.route.decided","taskId":"t1","payload":{"ruleId":"r1","chosen":"dsh","criteria":{"single":true}}},
            {"seq":3,"at":"t3","type":"axio.workspace.quarantined","payload":{}},
            {"seq":4,"at":"t4","type":"axio.task.workspace.before","taskId":"t1","payload":{"files":["a.txt"]}},
            {"seq":5,"at":"t5","type":"axio.task.workspace.review","taskId":"t1","payload":{"clean":true}},
            {"seq":6,"at":"t6","type":"axio.task.spawn.intent","taskId":"t1","payload":{"attempt":2,"reason":"repair"}},
            {"seq":7,"at":"t7","type":"axio.task.side_effect.planned","taskId":"t1","payload":{"writeId":"axio:g1:t1:w1"}},
            {"seq":8,"at":"t8","type":"axio.task.side_effect.acked","taskId":"t1","payload":{"writeId":"axio:g1:t1:w1"}},
            {"seq":9,"at":"t9","type":"axio.task.reconciled","taskId":"t1","payload":{"writeId":"axio:g1:t1:w1","state":"written","reconciledFrom":"disk"}},
            {"seq":10,"at":"t10","type":"axio.task.dispatched","taskId":"t1","payload":{"executor":"dsh-agent-loop","attempt":2,"pid":88}}
        ]"#);
        let task = &state["tasks"][0];
        assert_eq!(state["workspaceQuarantined"], true);
        assert_eq!(task["routeDecision"], json!({"at":"t2","ruleId":"r1","chosen":"dsh","reason":null,"criteria":{"single":true}}));
        assert_eq!(task["workspaceBefore"], json!({"files":["a.txt"]}));
        assert_eq!(task["artifact"]["workspace"], json!({"clean":true}));
        assert_eq!(task["spawnIntent"], json!({"attempt":2,"reason":"repair"}));
        assert_eq!(task["attempts"], 2);
        assert_eq!(task["dsh"]["spawnCount"], 2);
        assert_eq!(task["sideEffects"][0], json!({
            "writeId":"axio:g1:t1:w1",
            "path":"a.txt",
            "content":"abc",
            "expectedSha256":"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
            "acknowledgedAt":"t8",
            "reconciledFrom":"disk",
        }));
    }

    #[test]
    fn projection_hub_verify_review_repair_artifact_and_gates() {
        let state = fold(r#"[
            {"seq":1,"at":"t1","type":"axio.task.planned","taskId":"t1","payload":{"taskId":"t1","idempotencyKey":"key-1"}},
            {"seq":2,"at":"t2","type":"axio.task.dispatched","taskId":"t1","payload":{"executor":"hub-orchestrator","attempt":1,"hubTaskId":"hub-1","runId":"run-1"}},
            {"seq":3,"at":"t3","type":"axio.task.hub.subtasks","taskId":"t1","payload":{"count":2,"nodes":[{"id":"n1"}],"source":"hub-status"}},
            {"seq":4,"at":"t4","type":"axio.task.verify","taskId":"t1","payload":{"passed":false,"tokensUsed":10.5,"verification":{"passed":false},"review":{"verdict":"rejected"}}},
            {"seq":5,"at":"t5","type":"axio.task.verify","taskId":"t1","payload":{"passed":true,"review":{"verdict":"approved"}}},
            {"seq":6,"at":"t6","type":"axio.task.review","taskId":"t1","payload":{"reviewer":"r1","verdict":"rejected","blockers":["bad"],"repairs":0,"maxRepairs":1}},
            {"seq":7,"at":"t7","type":"axio.task.repair","taskId":"t1","payload":{"cause":"review","repairs":1,"maxRepairs":1,"nextAttempt":2,"bounded":true}},
            {"seq":8,"at":"t8","type":"axio.task.review","taskId":"t1","payload":{"verdict":"approved","blockers":[],"checks":["c1"],"repairs":1}},
            {"seq":9,"at":"t9","type":"axio.task.artifact.diff","taskId":"t1","payload":{"path":"a.txt","sizeBytes":3,"diffSource":"git","diffText":"+abc","truncated":false}},
            {"seq":10,"at":"t10","type":"axio.task.artifact.diff","taskId":"t1","payload":{"path":"a.txt","sizeBytes":4,"diffSource":"git","diffText":"+abcd","truncated":true}},
            {"seq":11,"at":"t11","type":"axio.task.permission.blocked","taskId":"t1","payload":{"mode":"strict","decision":"deny","checked":["write"],"violations":["a.txt"],"sideEffectBlocked":true}},
            {"seq":12,"at":"t12","type":"axio.task.isolation.blocked","taskId":"t1","payload":{"code":"missing-home","message":"missing","spawnBlocked":true,"doNotDeleteRealHome":true}}
        ]"#);
        let task = &state["tasks"][0];
        assert_eq!(task["hub"]["hubTaskId"], "hub-1");
        assert_eq!(task["hub"]["runId"], "run-1");
        assert_eq!(task["hub"]["admissionKey"], "key-1");
        assert_eq!(task["hub"]["subtasks"], json!({"count":2,"nodes":[{"id":"n1"}],"source":"hub-status","at":"t3"}));
        assert_eq!(task["hub"]["verifyEvidence"]["verification"], json!({"passed":false}));
        assert_eq!(task["hub"]["verifyEvidence"]["review"], json!({"verdict":"approved"}));
        assert_eq!(task["budget"]["usedTokens"], 10.5);
        assert_eq!(task["budget"]["tokensUnknown"], false);
        assert_eq!(task["review"]["verdict"], "approved");
        assert_eq!(task["review"]["reviewer"], "r1");
        assert_eq!(task["review"]["history"].as_array().unwrap().len(), 2);
        assert_eq!(task["repair"], json!({"lastCause":"review","repairs":1,"maxRepairs":1,"nextAttempt":2,"bounded":true,"at":"t7"}));
        assert_eq!(task["artifact"]["source"], "git");
        assert_eq!(task["artifact"]["files"].as_array().unwrap().len(), 1);
        assert_eq!(task["artifact"]["files"][0]["sizeBytes"], 4);
        assert_eq!(task["artifact"]["files"][0]["diff"]["truncated"], true);
        assert_eq!(task["permission"]["sideEffectBlocked"], true);
        assert_eq!(task["isolation"]["spawnBlocked"], true);
        assert_eq!(task["isolation"]["detail"], json!({}));
    }

    #[test]
    fn projection_goal_admission_and_incomplete_admission() {
        let state = fold(r#"[
            {"seq":1,"at":"t1","type":"axio.goal.admitted","goalId":"g1","payload":{"goal":{"goalId":"g1","text":"admitted","tasks":["t1"]},"tasks":[{"taskId":"t1","goalId":"g1","status":"accepted"}]}},
            {"seq":2,"at":"t2","type":"axio.goal.admitted","goalId":"g1","payload":{"goal":{"goalId":"g1","text":"replacement"},"tasks":[{"taskId":"duplicate"}]}}
        ]"#);
        assert_eq!(state["goals"].as_array().unwrap().len(), 1);
        assert_eq!(state["tasks"].as_array().unwrap().len(), 1);
        assert_eq!(state["goals"][0]["text"], "admitted");
        let error = fold_events(&events(r#"[
            {"seq":1,"at":"t1","type":"axio.goal.admitted","goalId":"g1","payload":{"goal":{"goalId":"g1"}}}
        ]"#)).unwrap_err();
        assert!(matches!(error, JournalError::InvalidFields));
    }

    #[test]
    fn projection_nullish_defaults_and_js_number_rules() {
        let state = fold(r#"[
            {"seq":1,"at":"t1","type":"axio.task.planned","goalId":null,"taskId":"t1","payload":{"taskId":"t1","name":null,"spec":null,"maxAttempts":null,"verifyChecks":null}},
            {"seq":2,"at":"t2","type":"axio.task.dispatched","taskId":"t1","payload":{"executor":"dsh-agent-loop","attempt":1.5,"pid":null}},
            {"seq":3,"at":"t3","type":"axio.task.verify","taskId":"t1","payload":{"tokensUsed":null,"passed":null,"results":null}},
            {"seq":4,"at":"t4","type":"axio.task.budget.used","taskId":"t1","payload":{"usedTokens":0,"tokensUnknown":false}}
        ]"#);
        let task = &state["tasks"][0];
        assert_eq!(task["name"], "t1");
        assert_eq!(task["title"], "t1");
        assert_eq!(task["spec"], json!({}));
        assert_eq!(task["maxAttempts"], 2);
        assert_eq!(task["idempotencyKey"], "axio:null:null");
        assert_eq!(task["attempts"], 1.5);
        assert_eq!(task["dsh"]["attempt"], 1);
        assert_eq!(task["dsh"]["spawnCount"], 1);
        assert_eq!(task["verify"]["passed"], Value::Null);
        assert_eq!(task["verify"]["results"], json!([]));
        assert_eq!(task["budget"]["usedTokens"], 0);
        assert_eq!(task["budget"]["tokensUnknown"], false);
    }
}
