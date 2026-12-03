# Project delivery status

The repository contains the Node.js API, PostgreSQL migrations, MQTT worker, fixture publisher, Swagger UI, integration tests, and local and staging Docker configuration. See [README](README.md) for the local workflow.

Final release gates:

1. Obtain the approved Group 4 staging broker contract, credentials and fixtures. Adapt and test its concrete topics and payloads if they differ from the development contract.
2. Obtain the shared host and DNS, deploy the staging stack, and verify the HTTPS endpoint from a separate machine.
3. Trace a real Group 4 publish into the authorized API, verify owner isolation, and rehearse a staging restore. Record the URLs, deployed revision, and test evidence in the handoff.

See the [MQTT contract](docs/mqtt.md) and [staging runbook](docs/staging.md).
