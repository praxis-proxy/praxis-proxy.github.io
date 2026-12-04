+++
title = "Using Praxis and vLLM together with containers"
description = "A blog covering a simple path to standing up a Praxis server using vLLM with containers"
date = "2026-12-03T00:00:00Z"
type = "blog"
body_class = "praxis-blog"
author = "Nathan Weinberg"
author_url = "https://github.com/nathan-weinberg"
+++

This blog will cover how to easily stand up a Praxis AI server alongside a [vLLM](https://vllm.ai/) instance using containers orchestrated by [Podman](https://podman.io/). It includes how to set up your networking and credential management so that only Praxis is reachable, and only with a password. Note that this blog is not intended as instruction for full production or enterprise use cases - please see the [Praxis documentation]({{< relref "/docs/_index.md" >}}) for more details around that.

## Overview

By the end of this blog you will be running:
- A vLLM container, serving a Qwen model
- A PostgreSQL container, storing state for the Responses API
- A Praxis container, acting as the network proxy for users accessing these services

This blog will serve as a foundation for future blogs focusing on Praxis use cases.

## Prerequisites

At a high level, you will need a host system that has functional GPUs capable of running vLLM with hardware acceleration. You will also need a container engine - Podman is used in this blog, but Docker can be used as well. Ensure your container engine is able to access your system's GPUs - for example, if you have NVIDIA GPUs you will need to install the [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html).

This blog was written using a system with the following specs.

```text
OS: Fedora Linux 43 (Workstation Edition) x86_64
Kernel: Linux 7.3.3-100.fc43.x86_64
CPU: Intel(R) Xeon(R) w5-3423 (24) @ 4.20 GHz
GPU 1: NVIDIA RTX A5500 (24Gi VRAM)
GPU 2: NVIDIA RTX A5500 (24Gi VRAM)
Memory: 125.03 GiB
```

The steps below were tested with Podman 5.8, vLLM 0.34.0, and Praxis AI 0.13.0. Every image is pinned to a released tag so the steps stay reproducible; to move to a newer release, update the image tags and the matching example configuration together. The commands assume a Linux host, since they use host networking. You may need to modify settings around vLLM as well as the model used to be compatible with your hardware.

## Secrets

We will be using 3 secrets in this blog:
- `VLLM_API_KEY`
- `POSTGRES_PASSWORD`
- `GATEWAY_AUTH_PASSWORD`

Each allows for access to vLLM, Postgres, and Praxis respectively. You may create these however you want - one option is generating random passwords with `openssl rand -hex 32`:

```bash
export VLLM_API_KEY="$(openssl rand -hex 32)"
export POSTGRES_PASSWORD="$(openssl rand -hex 32)"
export GATEWAY_AUTH_PASSWORD="$(openssl rand -hex 32)"
```

Run every command in this blog from the shell where these are set - once our secrets are set, we are ready to begin bringing up services.

## Setting up vLLM

Pull the official vLLM container image via `podman pull docker.io/vllm/vllm-openai:v0.34.0`

In this blog we will be using a [Qwen3-8B](https://huggingface.co/Qwen/Qwen3-8B) model from Hugging Face - as mentioned above, you may want to use a different model with different vLLM configurations depending on your hardware.

```bash
podman run -d --name vllm \
  --device nvidia.com/gpu=all \
  --ipc=host \
  -p 127.0.0.1:8000:8000 \
  -v "$HOME/.cache/huggingface:/root/.cache/huggingface:z" \
  -e VLLM_API_KEY \
  docker.io/vllm/vllm-openai:v0.34.0 \
  --model Qwen/Qwen3-8B \
  --served-model-name qwen3-8b \
  --max-model-len 32768 \
  --enable-auto-tool-choice \
  --tool-call-parser hermes \
  --reasoning-parser qwen3 \
  --default-chat-template-kwargs '{"enable_thinking":false}' \
  --gpu-memory-utilization 0.97 \
  --enforce-eager
```

Publishing on `127.0.0.1` keeps vLLM reachable only from this host, so clients have to go through Praxis. The `:z` on the cache mount relabels it so the container can write to your Hugging Face cache on SELinux-enforcing hosts such as Fedora - the shared relabel keeps the mount usable by more than one container. With Docker, replace `--device nvidia.com/gpu=all` with `--gpus all`; Docker ignores `:z`, so that part of the command is fine as-is.

vLLM should start up without issue - you can investigate logs via `podman logs -f vllm` - after some time you should see something similar to the below.

```text
(APIServer pid=1) INFO 12-03 19:26:10 [entry.py:139] Starting vLLM server on http://0.0.0.0:8000
(APIServer pid=1) INFO 12-03 19:26:10 [launcher.py:188] Available routes are:
(APIServer pid=1) INFO 12-03 19:26:10 [launcher.py:197] Route: /openapi.json, Methods: GET, HEAD
(APIServer pid=1) INFO 12-03 19:26:10 [launcher.py:197] Route: /docs, Methods: GET, HEAD
(APIServer pid=1) INFO 12-03 19:26:10 [launcher.py:197] Route: /docs/oauth2-redirect, Methods: GET, HEAD
...
INFO:     Started server process [1]
INFO:     Waiting for application startup.
INFO:     Application startup complete.
```

You can also check your GPU utilization via tools such as [nvtop](https://github.com/Syllo/nvtop).

If you face issues getting vLLM up and running, you can find their latest docs [here](https://docs.vllm.ai/en/latest/).

## Setting up PostgreSQL

Pull the official PostgreSQL 17 image via `podman pull docker.io/library/postgres:17-alpine`

The purpose of PostgreSQL is to store state for the Responses API. SQLite can also be used if desired - see the official guide linked in the blog's conclusion.

```bash
podman run -d --name postgres \
  --network host \
  -e POSTGRES_USER=praxis \
  -e POSTGRES_DB=praxis \
  -e POSTGRES_PASSWORD \
  -v praxis-data:/var/lib/postgresql/data \
  docker.io/library/postgres:17-alpine \
  -c listen_addresses=127.0.0.1
```

Postgres should start up without issue - you can investigate logs via `podman logs -f postgres` - after some time you should see something similar to the below.

```text
2026-12-03 19:52:30.408 UTC [1] LOG:  starting PostgreSQL 17.12 on x86_64-pc-linux-musl, compiled by gcc (Alpine 15.2.0) 15.2.0, 64-bit
2026-12-03 19:52:30.409 UTC [1] LOG:  listening on IPv4 address "127.0.0.1", port 5432
2026-12-03 19:52:30.453 UTC [1] LOG:  listening on Unix socket "/run/postgresql/.s.PGSQL.5432"
2026-12-03 19:52:30.513 UTC [1] LOG:  database system is ready to accept connections
```

Postgres only reads `POSTGRES_PASSWORD` when it first initializes the `praxis-data` volume. If you later generate new secrets, remove the volume (see [Cleaning up](#cleaning-up)) before starting Postgres again.

If you face issues getting Postgres up and running, you can find their version 17 docs [here](https://www.postgresql.org/docs/17/index.html).

## Setting up Praxis

Pull the official Praxis AI image via `podman pull ghcr.io/praxis-proxy/ai:0.13.0-experimental`

We pull the experimental image here because, at the time of writing, the standard published image leaves out the experimental Responses filters, the agentic loop, and both stores, and rejects those filters at startup.

Download a filter configuration to a local file named `praxis.yaml` - you may use whatever filter configuration you desire - for this blog we will be using the upstream example [`sandboxed-coding-clients.yaml`](https://github.com/praxis-proxy/ai/blob/v0.13.0/examples/configs/openshell/sandboxed-coding-clients.yaml) (note that while OpenShell is mentioned in this example, we will not be using it... {{< docs-link product="ai" source="docs/developing/openshell-cli-vllm-through-praxis.md" label="yet..." >}})

```bash
wget -O praxis.yaml https://raw.githubusercontent.com/praxis-proxy/ai/v0.13.0/examples/configs/openshell/sandboxed-coding-clients.yaml
```

The example needs two edits before it will work here:

1. Its Responses store uses SQLite with a relative path, which the container cannot create - Praxis exits at startup with `unable to open database file`. Point it at our Postgres container instead.
2. Its listeners bind `0.0.0.0` so OpenShell sandboxes can reach them. With host networking that exposes Praxis on every interface of your host, over plain HTTP, so bind loopback instead.

In `praxis.yaml`, change both listener addresses:

```yaml
    address: "127.0.0.1:8080"
# ...
    address: "127.0.0.1:8081"
```

And replace the `openai_responses_store` filter with:

```yaml
      - filter: openai_responses_store
        backend: postgres
        database_url: "postgres://praxis@127.0.0.1:5432/praxis"
        responses_table: openai_responses
        conversations_table: openai_conversations
        allow_private_database_url: true
        ssl_mode: disable
```

The URL carries no password: Praxis reads it from the `PGPASSWORD` environment variable. `allow_private_database_url` permits a loopback database, and `ssl_mode: disable` is acceptable only because the connection never leaves the host.

Once saved, run the following from the same directory where you saved the file.

```bash
podman run -d --name praxis \
  --network host \
  -e VLLM_API_KEY \
  -e GATEWAY_AUTH_PASSWORD \
  -e PGPASSWORD="$POSTGRES_PASSWORD" \
  -v "$PWD/praxis.yaml:/etc/praxis/praxis.yaml:ro,z" \
  ghcr.io/praxis-proxy/ai:0.13.0-experimental \
  -c /etc/praxis/praxis.yaml
```

Praxis should start up without issue - you can investigate logs via `podman logs -f praxis` - after some time you should see something similar to the below.

```text
2026-12-03T20:31:03.200848Z  INFO praxis_ai::server: starting server
2026-12-03T20:31:03.201101Z  INFO pingora_core::server: Server starting
2026-12-03T20:31:03.201109Z  INFO pingora_core::server: Starting services in dependency order: ["BG store-provision", "http-proxy:responses-gateway", "http-proxy:messages-chat-gateway", "BG lifecycle monitor"]
...
2026-12-03T20:31:03.245721Z  INFO praxis_ai_store_backends::postgres: postgres response store initialized responses="openai_responses" conversations="openai_conversations"
2026-12-03T20:31:03.245743Z  INFO praxis_ai::store_provision: all persisted-state stores provisioned
```

If you face issues getting Praxis up and running, you can find our full docs [here]({{< relref "/docs/_index.md" >}}).

## Testing the Praxis server

Once all three containers are confirmed up and running, it's time to test our server. We are running on two ports - port 8080 for the Messages and Chat Completions APIs, and port 8081 for the Responses API. You can test that our Qwen model is available on both ports with the following snippet.

```bash
export PRAXIS_AUTH_HEADER="Authorization: Basic $(printf 'gateway:%s' "$GATEWAY_AUTH_PASSWORD" | base64 -w0)"
for port in 8080 8081; do
  echo "== Port :${port} =="
  curl -sS "http://127.0.0.1:${port}/v1/models" \
    -H "${PRAXIS_AUTH_HEADER}" \
    | jq
done
```

Both ports should show JSON output similar to the following.

```json
{
  "object": "list",
  "data": [
    {
      "id": "qwen3-8b",
      "object": "model",
      "created": 1796330198,
      "owned_by": "vllm",
      "root": "Qwen/Qwen3-8B",
      "parent": null,
      "max_model_len": 32768,
      "permission": [
        {
          "id": "modelperm-b936e243e653b788",
          "object": "model_permission",
          "created": 1796330198,
          "allow_create_engine": false,
          "allow_sampling": true,
          "allow_logprobs": true,
          "allow_search_indices": false,
          "allow_view": true,
          "allow_fine_tuning": false,
          "organization": "*",
          "group": null,
          "is_blocking": false
        }
      ]
    }
  ]
}
```

A request without the `Authorization` header gets `401`. To send a prompt through each of the three APIs:

```bash
# Anthropic Messages (port 8080)
curl -sS http://127.0.0.1:8080/v1/messages \
  -H "${PRAXIS_AUTH_HEADER}" -H "Content-Type: application/json" \
  -d '{"model":"qwen3-8b","max_tokens":32,"messages":[{"role":"user","content":"Say hello in five words."}]}' \
  | jq -r '.content[0].text'

# OpenAI Chat Completions (port 8080)
curl -sS http://127.0.0.1:8080/v1/chat/completions \
  -H "${PRAXIS_AUTH_HEADER}" -H "Content-Type: application/json" \
  -d '{"model":"qwen3-8b","max_tokens":32,"messages":[{"role":"user","content":"Say hello in five words."}]}' \
  | jq -r '.choices[0].message.content'

# OpenAI Responses (port 8081), stored in Postgres
curl -sS http://127.0.0.1:8081/v1/responses \
  -H "${PRAXIS_AUTH_HEADER}" -H "Content-Type: application/json" \
  -d '{"model":"qwen3-8b","input":"Say hello in five words.","store":true,"max_output_tokens":32}' \
  | jq '{id, status}'
```

Each should print a short greeting, and the Responses call a `resp_...` ID with `"status": "completed"`. You can pass that ID as `previous_response_id` in a follow-up request to continue the conversation from the state Praxis stored in Postgres.

## Bonus: Using a single Pod for all three containers

"But Nathan, why would I run all of these containers separately instead of unifying all three in a podified environment for easy setup and teardown?"

Great point. Let's cover that - if you're not interested, feel free to skip this section. Note this is Podman only - if you're using Docker, you won't be able to do this next bit. If you followed the steps above, first remove the standalone containers with `podman rm -f vllm postgres praxis` so the ports are free.

First let's load all of our secrets into the Podman environment with the following snippet

```bash
cat <<EOF | podman secret create --replace praxis-pod-secrets -
apiVersion: v1
kind: Secret
metadata:
  name: praxis-pod-secrets
data:
  VLLM_API_KEY: $(printf '%s' "$VLLM_API_KEY" | base64 -w0)
  GATEWAY_AUTH_PASSWORD: $(printf '%s' "$GATEWAY_AUTH_PASSWORD" | base64 -w0)
  POSTGRES_PASSWORD: $(printf '%s' "$POSTGRES_PASSWORD" | base64 -w0)
EOF
```

Inside a pod, Praxis has to listen on `0.0.0.0`: Podman forwards each `hostPort` to the pod's network interface, not its loopback, so a `127.0.0.1` listener resets every connection. Make a copy of the config for the pod with that change - the `hostIP: 127.0.0.1` entries in the pod definition below keep the ports loopback-only on the host side.

```bash
sed 's/"127.0.0.1:808/"0.0.0.0:808/' praxis.yaml > praxis-pod-config.yaml
```

Now we need a pod definition - one is defined for you below - save it locally as `praxis-pod.yaml` with any desired tweaks

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: praxis-pod
spec:
  restartPolicy: Never
  hostIPC: true
  volumes:
    - name: praxis-config
      hostPath:
        path: praxis-pod-config.yaml
        type: File
    - name: praxis-data
      persistentVolumeClaim:
        claimName: praxis-data
  containers:
    - name: vllm
      image: docker.io/vllm/vllm-openai:v0.34.0
      args:
        - --model
        - Qwen/Qwen3-8B
        - --served-model-name
        - qwen3-8b
        - --max-model-len
        - 32768
        - --enable-auto-tool-choice
        - --tool-call-parser
        - hermes
        - --reasoning-parser
        - qwen3
        - --default-chat-template-kwargs
        - '{"enable_thinking":false}'
        - --gpu-memory-utilization
        - 0.97
        - --enforce-eager
      resources:
        limits:
          "nvidia.com/gpu=all": 1
      imagePullPolicy: IfNotPresent
      env:
        - name: VLLM_API_KEY
          valueFrom:
            secretKeyRef:
              name: praxis-pod-secrets
              key: VLLM_API_KEY
      ports:
        - containerPort: 8000
          hostPort: 8000
          hostIP: 127.0.0.1
    - name: postgres
      image: docker.io/library/postgres:17-alpine
      args: ["-c", "listen_addresses=127.0.0.1"]
      env:
        - name: POSTGRES_USER
          value: praxis
        - name: POSTGRES_DB
          value: praxis
        - name: POSTGRES_PASSWORD
          valueFrom:
            secretKeyRef:
              name: praxis-pod-secrets
              key: POSTGRES_PASSWORD
      volumeMounts:
        - name: praxis-data
          mountPath: /var/lib/postgresql/data
    - name: praxis
      image: ghcr.io/praxis-proxy/ai:0.13.0-experimental
      command: ["/bin/sh", "-c"]
      args:
        - until nc -z 127.0.0.1 5432; do sleep 1; done; exec praxis-ai -c /etc/praxis/praxis.yaml
      imagePullPolicy: IfNotPresent
      env:
        - name: PGPASSWORD
          valueFrom:
            secretKeyRef:
              name: praxis-pod-secrets
              key: POSTGRES_PASSWORD
        - name: VLLM_API_KEY
          valueFrom:
            secretKeyRef:
              name: praxis-pod-secrets
              key: VLLM_API_KEY
        - name: GATEWAY_AUTH_PASSWORD
          valueFrom:
            secretKeyRef:
              name: praxis-pod-secrets
              key: GATEWAY_AUTH_PASSWORD
      ports:
        - containerPort: 8080
          hostPort: 8080
          hostIP: 127.0.0.1
        - containerPort: 8081
          hostPort: 8081
          hostIP: 127.0.0.1
      volumeMounts:
        - name: praxis-config
          mountPath: /etc/praxis/praxis.yaml
          readOnly: true
```

Now run `podman kube play --replace praxis-pod.yaml` from the directory that holds `praxis-pod-config.yaml` - Podman resolves the relative `hostPath` against your current directory, not the pod file's. You can view logs for each individual container as before but with the `praxis-pod` prefix, e.g. `podman logs -f praxis-pod-vllm`. The test commands from the previous section work unchanged.

Note that all containers start at once. Praxis waits only for Postgres (a few seconds), since it opens its store at startup and exits if it can't. It doesn't wait for vLLM, so the gateway is reachable minutes before it is useful: Praxis binds its listeners and returns 502 "Upstream connection refused" until the model finishes loading, then serves normally without a restart. Wait for the vLLM startup line before launching an agent, or it will treat the 502 as a hard failure.

## Cleaning up

To stop the standalone containers:

```bash
podman rm -f praxis postgres vllm
```

Or, if you used the pod:

```bash
podman kube down praxis-pod.yaml
podman secret rm praxis-pod-secrets
```

Either way, the stored Responses state stays in the `praxis-data` volume for next time. Remove it with `podman volume rm praxis-data` when you no longer need it, or before reusing the volume with a new `POSTGRES_PASSWORD`.

## Conclusion

Congratulations! You are now running your own Praxis server, capable of handling requests for the Anthropic Messages API and the OpenAI Chat Completions and Responses APIs - entirely using containers. As mentioned above, keep an eye out for future blogs from the Praxis team around how you can use this server with tools such as Claude Code, Codex, OpenShell, and more.

For more in-depth coverage of some of the content in this blog, check out the {{< docs-link product="ai" source="docs/developing/cli-vllm-through-praxis.md" label="official guide to running a code harness through Praxis and vLLM" >}}.
