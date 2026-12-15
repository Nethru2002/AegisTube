use axum::{
    extract::{Json, Query, State},
    http::{HeaderMap, StatusCode},
    routing::{get, post},
    Router,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    fs,
    path::Path,
    sync::{Arc, Mutex},
    time::{SystemTime, UNIX_EPOCH},
};
use tower_http::cors::CorsLayer;
use tower_http::trace::TraceLayer;

const DATA_FILE: &str = "data/sync-store.json";

#[derive(Clone, Serialize, Deserialize)]
struct UserProfileSync {
    client_id: String,
    settings_json: String,
    updated_at: u64,
}

#[derive(Clone, Serialize, Deserialize)]
struct StoredProfileRecord {
    client_id: String,
    settings_json: String,
    updated_at: u64,
    auth_hash: String,
}

struct AppState {
    profiles: Mutex<HashMap<String, StoredProfileRecord>>,
}

type SharedState = Arc<AppState>;

fn hash_token(token: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(token.as_bytes());
    hex::encode(hasher.finalize())
}

fn extract_bearer(headers: &HeaderMap) -> Option<String> {
    let raw = headers.get("authorization")?.to_str().ok()?;
    raw.strip_prefix("Bearer ")
        .or_else(|| raw.strip_prefix("bearer "))
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

fn load_from_disk() -> HashMap<String, StoredProfileRecord> {
    if let Ok(raw) = fs::read_to_string(DATA_FILE) {
        if let Ok(parsed) = serde_json::from_str::<HashMap<String, StoredProfileRecord>>(&raw) {
            return parsed;
        }
    }
    HashMap::new()
}

fn persist_to_disk(profiles: &HashMap<String, StoredProfileRecord>) {
    if let Some(parent) = Path::new(DATA_FILE).parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(serialized) = serde_json::to_string(profiles) {
        let temp_path = format!("{DATA_FILE}.tmp");
        if fs::write(&temp_path, serialized).is_ok() {
            let _ = fs::rename(temp_path, DATA_FILE);
        }
    }
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt::init();

    let state = Arc::new(AppState {
        profiles: Mutex::new(load_from_disk()),
    });

    let app = Router::new()
        .route("/health", get(health_check))
        .route("/sync/push", post(push_profile))
        .route("/sync/pull", get(pull_profile))
        .layer(CorsLayer::permissive())
        .layer(TraceLayer::new_for_http())
        .with_state(state);

    let listener = tokio::net::TcpListener::bind("0.0.0.0:8080").await.unwrap();
    tracing::info!("AegisTube Sync Microservice listening on port 8080");
    axum::serve(listener, app).await.unwrap();
}

async fn health_check() -> StatusCode {
    StatusCode::OK
}

async fn push_profile(
    State(state): State<SharedState>,
    headers: HeaderMap,
    Json(payload): Json<UserProfileSync>,
) -> StatusCode {
    let token = match extract_bearer(&headers) {
        Some(t) => t,
        None => return StatusCode::UNAUTHORIZED,
    };

    if payload.client_id.len() < 3 || payload.client_id.len() > 64 {
        return StatusCode::BAD_REQUEST;
    }

    let incoming_hash = hash_token(&token);
    let mut profiles = state.profiles.lock().unwrap();

    if let Some(existing) = profiles.get(&payload.client_id) {
        if existing.auth_hash != incoming_hash {
            return StatusCode::FORBIDDEN;
        }
        if payload.updated_at < existing.updated_at {
            return StatusCode::CONFLICT;
        }
    }

    let ts = if payload.updated_at > 0 {
        payload.updated_at
    } else {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0)
    };

    profiles.insert(
        payload.client_id.clone(),
        StoredProfileRecord {
            client_id: payload.client_id,
            settings_json: payload.settings_json,
            updated_at: ts,
            auth_hash: incoming_hash,
        },
    );

    persist_to_disk(&profiles);
    StatusCode::CREATED
}

async fn pull_profile(
    State(state): State<SharedState>,
    headers: HeaderMap,
    Query(params): Query<HashMap<String, String>>,
) -> Result<Json<UserProfileSync>, StatusCode> {
    let token = extract_bearer(&headers).ok_or(StatusCode::UNAUTHORIZED)?;
    let client_id = params.get("client_id").ok_or(StatusCode::BAD_REQUEST)?;
    let profiles = state.profiles.lock().unwrap();

    let existing = profiles.get(client_id).ok_or(StatusCode::NOT_FOUND)?;
    if existing.auth_hash != hash_token(&token) {
        return Err(StatusCode::FORBIDDEN);
    }

    Ok(Json(UserProfileSync {
        client_id: existing.client_id.clone(),
        settings_json: existing.settings_json.clone(),
        updated_at: existing.updated_at,
    }))
}