# Infra Map

See which services run on each host, follow their connections and review proposed changes before a deployment. Infra Map includes a self-hosted portal, an HTTP API, an MCP server and a GitHub Action. A single Node process owns the SQLite database and the inventory files.

![Demo dependency graph showing a gateway, application services and their data store](docs/demo.png)

## Try it locally

Use Node.js 24.22.1 or later, Git, npm and Bash.

```sh
npm ci --ignore-scripts
npm run demo
```

Open [the local portal](http://127.0.0.1:4174) as `superadmin`. The first launch asks for a password of at least 15 characters. The launcher stores a verifier in `~/.config/inframap.app/password-hash`. The demo builds five synthetic hosts and discards its temporary database on exit. Select **Grafo** and choose an application to explore dependencies. The interface is primarily in Spanish.

Use `npm run dev` for an empty, persistent installation in `~/.local/share/inframap.app`. To start with your own hosts, set `PORTAL_INVENTORY_FILE` to the absolute path of a protected JSON file outside the checkout. The root has `schemaVersion` 1, an ISO `generatedAt` timestamp, and arrays named `hosts`, `services`, `repositories` and `routes`. Each host needs a unique slug as `id` and a display `name`. Start with the other arrays empty. Use `node scripts/demo-inventory.mjs` to see a generated example. Adding a host to a proposal does not change this base.

## Register a repository

The repository that owns the services keeps its complete `infra-map.yaml` at the root of its Git tree. One step publishes all its instances. Pin the Action to a reviewed 40-character commit from this repository and use the same release for your server.

```yaml
permissions:
  contents: read
steps:
  - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803
    with:
      persist-credentials: false
  - uses: PinedaTec-EU/inframap.app@<reviewed-commit>
    with:
      endpoint: ${{ vars.INFRA_MAP_ORIGIN }}
      token: ${{ secrets.INFRA_MAP_TOKEN }}
```

For pull requests use `validate-only: 'true'` and omit both credentials and endpoint. Run publication only from a trusted release job after verification. Use an HTTPS origin without a trailing slash. The default inputs are `github.repository` and `github.sha`. A trusted orchestrator can instead provide a generated `document` together with `repository` and `commit`. An input cannot expand a scoped token's authority. Do not expose a central token to consumers.

**Version 1** uses a positive integer `revision` and a `deployments` array of up to 128 entries. Each entry has `service` and `host` slugs, a `version` string, `requirements` (an array of slugs), `connections` (an array of objects with `target` and `protocol`), and optionally an `icon` from [the catalog](server/serviceIcons.mjs). A target is a complete `owner/repository:host:service` ID. Use empty arrays for absent requirements and connections. Keep the UTF-8 document under 128 KiB. See [the shared schema](server/manifestSchema.mjs).

Increment the revision for any change. An empty deployment list withdraws all instances for that owner when inbound references permit. Replaying a revision with identical deployments preserves the original source commit. Conflicts return 409. Unknown hosts and unresolved links return 422. Local validation checks structure and local references. The server checks authorization and the live graph. Outputs are `revision`, `services` and `result` (`validated` or `accepted`). Inventory acceptance is separate from deployment confirmation.

## Operate your own instance

Build with `docker build -t inframap .`. Run one replica as UID 1000 with a writable persistent volume at `/data`, read-only configuration mounts, and HTTPS termination in front of port 8080. The health endpoint is `GET /healthz`. To test locally after the first launch, give the container read access to the verifier and run

```sh
docker run --rm -p 127.0.0.1:8080:8080 -v inframap-data:/data \
  -v "$HOME/.config/inframap.app/password-hash:/run/password-hash:ro" \
  -e PORTAL_SUPERADMIN_USERNAME=superadmin \
  -e PORTAL_PASSWORD_HASH_FILE=/run/password-hash \
  -e PORTAL_ORIGIN=http://127.0.0.1:8080 inframap
```

Login throttling groups attempts by socket peer. Behind a reverse proxy, set `PORTAL_TRUSTED_PROXY_IPS` only to a comma-separated list of exact peer addresses whose proxies overwrite `X-Real-IP` with the actual client IP. Block direct access to the application port. Enforce independent rate limits at the edge, especially when clients share an address.

For a server install, set `PORTAL_ORIGIN` to the exact browser origin. Produce a verifier with `node scripts/password-hash.mjs` using protected stdin. Do not put credentials into the build context.

| Optional setting | Purpose |
| --- | --- |
| `PORTAL_MCP_REPOSITORY_TOKENS_FILE` | Private JSON mapping each inventory owner to an absolute file path containing its unique 64-character lowercase hex bearer token. This authorizes `PUT /api/v1/manifest` and MCP `confirm_deployment` for that owner. |
| `PORTAL_MCP_READ_TOKEN_FILE`, `PORTAL_MCP_WRITE_TOKEN_FILE` | Distinct tokens for the streamable HTTP endpoint `/mcp`. Readers can inspect inventory, changes and history. Writers can also add and edit proposals. |
| `PORTAL_INFRASTRUCTURE_REPOSITORY` | Reserved infrastructure owner. Use `--infrastructure-only` with a complete attributed infrastructure base to restrict startup to shared resources. |
| `PORTAL_HARDWARE_PUBLIC_KEY_FILE`, `PORTAL_HARDWARE_SOURCE_PATH` | Ed25519 verification key and signed source path for hardware reports from the infrastructure owner. |
| `PORTAL_DEPLOYMENT_REPOSITORIES` | Operator-managed JSON mapping an existing owner to `{"source":"example/source","run":"example/operations"}`. New inventory records use the source repository and new confirmations link to the run repository. The instance ID remains stable. |
| `PORTAL_CI_PUBLISHER_TOKEN_FILE`, `PORTAL_PUBLISHER_ORG` | Optional privileged publisher for an organization and category updates. Keep exclusively in trusted automation. It cannot confirm deployments. |

Confirmation accepts a stable `serviceInstanceId`, `version`, decimal string `runId`, positive `runAttempt` and UTC `confirmedAt` with milliseconds. The caller must verify the deployment and its run before making this attestation. The server authenticates the caller and constructs the URL from operator configuration. It does not query GitHub.

## Feedback and forks

Open an issue for a bug or feature request. Use a minimal example with invented data and remove credentials and installation details. You can fork the project and run the checks locally. This repository does not accept external pull requests.

Upstream checks run only on branch pushes by the maintainer. Issues, comments, forks and pull requests do not start those jobs. A fork needs its own runner configuration and maintainer policy to enable CI. The bundled Action runs in the workflow that calls it.

## Checks and releases

Run `npm test` for the temporary consumer, HTTPS, MCP, audit and restart tests. Run `npm run build`, `npx playwright install chromium` and `npm run test:browser` for the synthetic browser checks. Set `EVIDENCE_DIR` outside the checkout to save the three screenshots.

After reviewing checks on main, the maintainer can manually dispatch **Publish reviewed image** from that branch. Record the source commit and the digest from the workflow summary. Verify package access before deployment. Use the digest for installation. Before an upgrade, pause publishers, stop the single writer and back up the entire data volume together with its base inventory and configuration. Restore to a separate volume first and check login, IDs, links, history and confirmations. Keep the old image and paired backup until the upgraded instance passes those checks. To roll back, stop the new writer and restore the old image, configuration and matching data copy. Reconcile any writes accepted since the backup before reopening publication.

## License

The application and Action are [MIT licensed](LICENSE). See [third-party notices](NOTICE.md).
