CREATE TABLE devices (
    id VARCHAR(128) PRIMARY KEY,
    vehicle_id INTEGER NOT NULL UNIQUE REFERENCES vehicles(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE vehicle_events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    device_id VARCHAR(128) NOT NULL REFERENCES devices(id),
    message_id VARCHAR(128) NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('telemetry', 'diagnostics', 'status', 'heartbeat')),
    type VARCHAR(64) NOT NULL,
    event_at TIMESTAMPTZ NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    data JSONB NOT NULL,
    quality JSONB NOT NULL,
    UNIQUE (device_id, message_id)
);

CREATE INDEX vehicle_events_history ON vehicle_events (device_id, kind, event_at DESC, id DESC);
CREATE INDEX vehicle_events_history_type ON vehicle_events (device_id, kind, type, event_at DESC, id DESC);

CREATE TABLE audit_events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_id INTEGER REFERENCES users(id),
    action TEXT NOT NULL,
    target_type TEXT,
    target_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
