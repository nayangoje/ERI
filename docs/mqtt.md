# MQTT ingestion contract

The checked-in fixture adapter subscribes to `eri/v1/devices/+/+`. Publish QoS 1 UTF-8 JSON to `eri/v1/devices/<deviceId>/<kind>` with the matching device ID and kind in the body. The configurable prefix is `MQTT_TOPIC_PREFIX`. Publishers must keep the same message ID on retries and use unique IDs per device across reboots. The worker inserts at most one event for each device and message ID. Use a stable, unique worker client ID per broker and deployment. If changing topic filters, retire the old broker session and use a fresh client ID.

```json
{
  "version": 1,
  "messageId": "demo-sample-001",
  "deviceId": "demo-device",
  "kind": "telemetry",
  "type": "engine",
  "eventAt": "2026-10-01T10:00:00.000Z",
  "quality": { "simulated": true },
  "data": { "roadSpeed": { "unit": "m/s", "value": 10 } }
}
```

Use a valid UTC timestamp ending in `Z` with up to millisecond precision. Historical arrivals are permitted. Events over five minutes ahead of the worker clock, unassigned devices, invalid topics, unsupported payloads and messages above 64 KiB are rejected and counted. Register the device before publishing.

| Kind | Data |
| --- | --- |
| `telemetry` | Named measurements, each with a unit and a numeric, null, or statistics value. |
| `diagnostics` | `code`, `severity` (info, warning, critical), `active`, and optional `description`. |
| `status` | `state` (online, offline, degraded). |
| `heartbeat` | An empty object. |

A statistics value has `samples`, `windowMs`, and nullable `min`, `max`, `mean`, `stddev`, `last`, and `slopePerSec`. Zero samples produce null statistics. The adapter preserves optional `simulated`, `partial`, and `degraded` flags. It normalizes speed to km/h, acceleration to m/s², voltage to V, current to A, temperature to °C, pressure to kPa, distance to m, angles to degrees, and duration to s. The allowed wire units are defined in the adapter. No device state is inferred from a heartbeat. Consumers can compare `lastHeartbeatAt` with the deployment’s expected heartbeat interval.

The worker uses a persistent MQTT session. It acknowledges normalized events only after the database statement commits and retries storage failures with backoff. Invalid or unknown-device messages are logged by reason and acknowledged. Broker queue sizes and offline delivery retention still depend on broker configuration.

## Group 4 acceptance

Confirm the TLS broker endpoint and credentials, publisher topic permissions, subscription filters, QoS/session retention, identity mapping, and sample JSON for all four message kinds. Confirm the producer’s message ID and UTC timestamp guarantees. Group 2’s binary format has a wrapping sequence and device uptime, so those fields alone do not meet this contract. Preserve explicit missing readings and distinguish simulated measurements.

If Group 4’s format differs, map it in `src/telemetry/adapter.js` and change the worker subscription filter to the approved topics. Add regression fixtures for the actual mapping. Validate four message kinds in staging, including at least one authorized live publish traced through to the REST response. Keep broker credentials out of tickets and fixtures.
