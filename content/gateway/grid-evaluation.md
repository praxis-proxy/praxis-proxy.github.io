+++
title = "Grid evaluation and E2E guide"
description = "Choose a Grid scenario to run on Kind or through Triggered Integration Test."
type = "guides"
product = "grid"
+++

{{< release-checked product="grid" release="v0.3.2" >}}

<p>These are evaluation harnesses with setup and resource costs, not production installation tutorials. The commands below target Grid v0.3.2; use that checkout so command names and topology files match. Kind runs need Docker, Kind, Rust, and the pinned Forge tooling. Some scenarios also need kubectl, Helm, source-built images, or several clusters; check the linked run guide before starting.</p>

```sh
git clone --depth 1 --branch v0.3.2 https://github.com/praxis-proxy/grid.git grid-v0.3.2
cd grid-v0.3.2
export EVIDENCE_DIR="$PWD/evidence/grid-evaluation"
mkdir -p "$EVIDENCE_DIR"
export IMAGE_TAG="grid-token-quota-$(date -u +%Y%m%d%H%M%S)"
```

## Kind scenarios

<div class="gn-evaluation-table" role="region" tabindex="0" aria-label="Grid Kind evaluation scenarios (scroll horizontally to view all columns)">
<table>
<caption>Major Grid evaluation scenarios on Kind</caption>
<thead><tr><th scope="col">Scenario</th><th scope="col">What it demonstrates</th><th scope="col">Route path or important limit</th><th scope="col">Run command and guide</th></tr></thead>
<tbody>
<tr>
  <th scope="row">llm-d pool-metrics routing</th>
  <td>Quick mode checks local signals, score changes, overlay propagation, and recovery. Full mode adds cross-site EPP signals, stale-signal exclusion, and live route changes without restarting the Gateway.</td>
  <td>Grid's <code>grid_site_route</code> selects an eligible inference pool; llm-d's EPP schedules workers inside that pool. The simulator does not prove real GPU capacity.</td>
  <td><code>cargo xtask env run-grid-llmd-pool-metrics-demo --forge-config tests/e2e/topologies/grid-llmd-pool-metrics/forge.yaml --full --teardown --evidence-dir "$EVIDENCE_DIR"</code><small><strong>Full-mode images:</strong> Build the Grid Operator and Grid Gateway from this checkout; set <code>GRID_XTASK_OPERATOR_IMAGE</code>, <code>GRID_XTASK_GRID_GATEWAY_IMAGE</code>, and <code>GRID_XTASK_IMAGE_PULL_POLICY=Never</code>. The run guide has build commands and the quick-mode alternative.</small><a href="https://github.com/praxis-proxy/grid/blob/v0.3.2/tests/e2e/topologies/grid-llmd-pool-metrics/README.md">Setup and run</a></td>
</tr>
<tr>
  <th scope="row">Provider traffic and regional policy</th>
  <td>The quick scenarios send 60 requests across three providers without affinity. Full mode adds regional preference, permitted fallback, exclusion, and no-route checks.</td>
  <td>The entry Gateway selects a provider Gateway from accepted routing state; it does not test replica balancing behind one provider Gateway.</td>
  <td><code>cargo xtask env run-grid-provider-traffic-qualification --forge-config tests/e2e/topologies/grid-provider-traffic/forge.yaml --full --teardown --evidence-dir "$EVIDENCE_DIR"</code><small><strong>Full-mode images:</strong> Build Grid Operator, Praxis AI, Grid Gateway, and overlay-sync images plus the VCR simulator. Set <code>GRID_XTASK_OPERATOR_IMAGE</code>, <code>GRID_XTASK_GATEWAY_IMAGE</code>, <code>GRID_XTASK_GRID_GATEWAY_IMAGE</code>, <code>GRID_XTASK_OVERLAY_SYNC_IMAGE</code>, <code>GRID_XTASK_SIM_IMAGE</code>, and <code>GRID_XTASK_IMAGE_PULL_POLICY=Never</code>. The run guide lists image tags and build steps.</small><a href="https://github.com/praxis-proxy/grid/blob/v0.3.2/tests/e2e/topologies/grid-provider-traffic/README.md">Setup and run</a></td>
</tr>
<tr>
  <th scope="row">Operator-derived local routing</th>
  <td>Checks operator-generated backend dials, request attribution, backend health withdrawal and recovery, and endpoint replacement.</td>
  <td>The operator publishes local backend configuration to its embedded Gateway. This is a local backend-routing check, not WAN routing.</td>
  <td><code>cargo xtask env run-grid-operator-routing-qualification --forge-config tests/e2e/topologies/grid-operator-routing/forge.yaml --teardown --keep-on-failure --evidence-dir "$EVIDENCE_DIR"</code><small>Build the three Grid images from the same checkout; see the run guide for Forge, Kind, and cleanup prerequisites.</small><a href="https://github.com/praxis-proxy/grid/blob/v0.3.2/tests/e2e/topologies/grid-operator-routing/README.md">Setup and run</a></td>
</tr>
<tr>
  <th scope="row">Static weighted routing</th>
  <td>Checks operator-configured relative provider weights across eligible candidates.</td>
  <td>Weights apply within the selected group; they are not live queue or KV-cache signals and do not promise exact request percentages.</td>
  <td><code>GRID_XTASK_SIM_IMAGE=ghcr.io/llm-d/llm-d-inference-sim:v0.10.2 cargo xtask env run-grid-static-weighted-qualification --forge-config tests/e2e/topologies/grid-static-weighted/forge.yaml --quick --teardown --evidence-dir "$EVIDENCE_DIR"</code><a href="https://github.com/praxis-proxy/grid/blob/v0.3.2/tests/e2e/topologies/grid-static-weighted/README.md">Setup and run</a></td>
</tr>
<tr>
  <th scope="row">Combined-site lifecycle</th>
  <td>Checks three sites with entry and inference Gateway capacity colocated, SWIM discovery, local preference, and provider lifecycle changes.</td>
  <td>Gateways share each site in this topology; it is not a dedicated edge/provider-cluster layout.</td>
  <td><code>cargo xtask env run-grid-combined-site-demo --forge-config tests/e2e/topologies/grid-combined-site/forge.yaml --quick --teardown --evidence-dir "$EVIDENCE_DIR"</code><a href="https://github.com/praxis-proxy/grid/blob/v0.3.2/tests/e2e/topologies/grid-combined-site/README.md">Setup and run</a></td>
</tr>
<tr>
  <th scope="row">Global load balancing</th>
  <td>Checks an active/active global-ingress topology, provider boundary, edge withdrawal, and recovery.</td>
  <td>The Kind topology uses a GTM emulator and separate edge and provider Gateways; it does not validate a public DNS service such as Route 53.</td>
  <td><code>cargo xtask env run-grid-glb-demo --forge-config tests/e2e/topologies/grid-glb-demo/forge.yaml --quick --teardown --evidence-dir "$EVIDENCE_DIR"</code><small><strong>Cluster-local variant:</strong> Add <code>--no-ingress</code> to remove the GTM emulator when evaluating workload inference without public ingress.</small><a href="https://github.com/praxis-proxy/grid/blob/v0.3.2/tests/e2e/topologies/grid-glb-demo/README.md">Setup and run</a> · <a href="https://github.com/praxis-proxy/grid/blob/v0.3.2/tests/e2e/topologies/grid-workload-inference/README.md">Cluster-local variant</a></td>
</tr>
<tr>
  <th scope="row">Single-cluster multi-gateway</th>
  <td>Checks two independent entry Gateways consuming shared local routing state and selecting among three inference Gateways.</td>
  <td>One Kubernetes control plane and one site; this does not demonstrate cross-cluster networking or WAN SWIM.</td>
  <td><code>cargo xtask env run-grid-single-cluster-multi-gateway-qualification --forge-config tests/e2e/topologies/grid-single-cluster-multi-gateway/forge.yaml --evidence-dir "$EVIDENCE_DIR"</code><a href="https://github.com/praxis-proxy/grid/blob/v0.3.2/tests/e2e/topologies/grid-single-cluster-multi-gateway/README.md">Setup and run</a></td>
</tr>
<tr>
  <th scope="row">Distributed token quota</th>
  <td>Checks one rule-scoped Alice budget across two entry Gateways, followed by regional provider selection for admitted requests. This upstream fixture is separate from the <a href="{{< relref "/gateway/multi-region" >}}#gn-scenarios-title">Alice and Bob token budget illustration</a> on the multi-region page.</td>
  <td>Admission rejects before <code>intelligent_route</code> or provider contact when the rule budget is exhausted. The qualification requires a custom Praxis AI build with its optional token-rate-limit feature.</td>
  <td><code>cargo xtask env run-grid-token-rate-limit-qualification --forge-config tests/e2e/topologies/grid-token-rate-limit/forge.yaml --image-tag "$IMAGE_TAG" --evidence-dir "$EVIDENCE_DIR"</code><small><strong>Custom images:</strong> <code>IMAGE_TAG</code> must match locally built Praxis AI (with <code>token-rate-limit-filter</code> enabled), Grid Operator, and Grid overlay-sync images. The standard Praxis AI image omits that optional filter; the guide has the build steps.</small><a href="https://github.com/praxis-proxy/grid/blob/v0.3.2/tests/e2e/topologies/grid-token-rate-limit/README.md">Setup and run</a></td>
</tr>
</tbody>
</table>
</div>

## Hub/site shell harness

This separate entry point installs the hub/site Helm example into two Kind clusters and checks enrollment, membership, serving, and peer trust. It builds the source images by default and runs the pin and SPIFFE trust modes; the topology guide lists prerequisites, options, evidence, and cleanup.

```sh
bash scripts/e2e-hub-site.sh
```

[Hub/site topology and runner guide](https://github.com/praxis-proxy/grid/blob/v0.3.2/tests/e2e/topologies/grid-hub-site/README.md) · [Shell runner source](https://github.com/praxis-proxy/grid/blob/v0.3.2/scripts/e2e-hub-site.sh)

For the separate HA fault scenarios, set `HA=1`; this selects a hub topology with two worker nodes and tests recovery while Gateway and operator replicas are restarted or a node is drained. It needs the same Kind and image-build prerequisites, plus the second hub worker. See the [HA topology guide](https://github.com/praxis-proxy/grid/blob/v0.3.2/tests/e2e/topologies/grid-hub-site-ha/README.md).

```sh
HA=1 MODES=pin bash scripts/e2e-hub-site.sh
```

## Standalone Praxis Gateway Forge harness

This separate Kind harness exercises the Praxis Gateway Helm chart without Grid CRDs or Grid values. It requires the pinned Forge tool and tears down its disposable cluster by default; the run guide covers image setup and cleanup.

```sh
make praxis-gateway-e2e
```

[Standalone gateway run guide](https://github.com/praxis-proxy/grid/blob/v0.3.2/tests/e2e/topologies/praxis-gateway-standalone/README.md) · [Forge tooling](https://github.com/praxis-proxy/grid/blob/v0.3.2/docs/developing/forge.md)

## Run in GitHub Actions

<p>The reusable <a href="https://github.com/praxis-proxy/grid/actions/workflows/triggered-integration-test.yaml">Triggered Integration Test</a> supports manual dispatch and workflow calls. Its manual choices include GLB quick/full, static-weighted, combined-site (including Local membership), llm-d quick/full, and operator-routing; dispatching it requires write access to Grid. Its nightly schedules run GLB quick and combined-site full. This workflow has no pull-request or release trigger, and the listed scenarios are not all run automatically for every change.</p>

{{< docs-link product="grid" source="docs/installation/existing-clusters.md" label="Install Grid on existing clusters" >}}
