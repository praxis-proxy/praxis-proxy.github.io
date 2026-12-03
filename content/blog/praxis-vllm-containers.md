+++
title = "Using Praxis and vLLM together with containers"
description = "A blog covering a simple path to standing up a Praxis server using vLLM with containers"
date = "TODO"
type = "blog"
body_class = "praxis-blog"
author = "Nathan Weinberg"
+++

# Using Praxis and vLLM together with containers

This blog will cover how to easily standup a Praxis AI server alongside a [vLLM](https://vllm.ai/) instance using containers orchestrated by [podman](https://podman.io/). It includes how to setup your networking and credential management to ensure the stack can be used securely. Note that this blog is not intended for instruction around full production or enterprise usecases - please see the [Praxis documentation](https://praxis.fast/docs/) for more details around that.

## Overview

By the end of this blog you will be running
- A vLLM container, serving a Qwen model
- A PostgreSQL container, storing state for the Responses API
- A Praxis container, acting as the network proxy for users accessing these services

This blog will serve as a foundation for future blogs focusing on Praxis usecases.

## Prerequisites

At a high-level, you will need a host system that has functional GPUs capable of running vLLM with hardware acceleration. You will also need a container engine - Podman is used in this blog, but Docker can be used as well. Ensure your container engine is able to access your system's GPUs - for example, if you have NVIDIA GPUs you will need to install the [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html).

This blog was written using a system with the following specs.

```text
OS: Fedora Linux 43 (Workstation Edition) x86_64
Kernel: Linux 7.3.3-100.fc43.x86_64
CPU: Intel(R) Xeon(R) w5-3423 (24) @ 4.20 GHz
GPU 1: NVIDIA RTX A5500 (24Gi VRAM)
GPU 2: NVIDIA RTX A5500 (24Gi VRAM)
Memory: 125.03 GiB
```

Any Operating System will do. You may need to modify settings around vLLM as well as the model used to be compatabile with your hardware.

## Secrets

We will be using 3 secrets in this blog:
- `VLLM_API_KEY`
- `POSTGRES_PASSWORD`
- `GATEWAY_AUTH_PASSWORD`

Each allows for access to vLLM, Postgres, and Praxis respectively. You may create these however you want - one option is generating random passwords with `openssl rand -hex 32`

Set these in your shell environment - once our secrets are set, we are ready to begin bringing up services.

## Setting up vLLM

Pull the latest official vLLM container image via `podman pull docker.io/vllm/vllm-openai:latest`

In this blog we will be using a [Qwen3-8B](https://huggingface.co/Qwen/Qwen3-8B) model from HuggingFace - as mentioned above, you may want to use a different model with different vLLM configurations depending on your hardware.

```bash
podman run -d --name vllm \
  --device nvidia.com/gpu=all \
  --ipc=host \
  -p 8000:8000 \
  -v "$HOME/.cache/huggingface:/root/.cache/huggingface" \
  -e VLLM_API_KEY \
  docker.io/vllm/vllm-openai:latest \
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

vLLM should start up without issue - you can investigate logs via `podman logs -f vllm` - after some time you should see something similar to the below.

```bash
(APIServer pid=1) INFO 12-03 19:26:10 [entry.py:139] Starting vLLM server on http://127.0.0.1:8000
(APIServer pid=1) INFO 12-03 19:26:10 [launcher.py:188] Available routes are:
(APIServer pid=1) INFO 12-03 19:26:10 [launcher.py:197] Route: /openapi.json, Methods: GET, HEAD
(APIServer pid=1) INFO 12-03 19:26:10 [launcher.py:197] Route: /docs, Methods: GET, HEAD
(APIServer pid=1) INFO 12-03 19:26:10 [launcher.py:197] Route: /docs/oauth2-redirect, Methods: GET, HEAD
...
INFO:     Started server process [1]
INFO:     Waiting for application startup.
INFO:     Application startup complete.
```

You can also check your GPU utilization via tools such as [nvtop](https://nvtop.org/).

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

```bash
2026-12-03 19:52:30.408 UTC [1] LOG:  starting PostgreSQL 17.12 on x86_64-pc-linux-musl, compiled by gcc (Alpine 15.2.0) 15.2.0, 64-bit
2026-12-03 19:52:30.409 UTC [1] LOG:  listening on IPv4 address "127.0.0.1", port 5432
2026-12-03 19:52:30.453 UTC [1] LOG:  listening on Unix socket "/run/postgresql/.s.PGSQL.5432"
2026-12-03 19:52:30.513 UTC [1] LOG:  database system is ready to accept connections
```

If you face issues getting Postgres up and running, you can find their version 17 docs [here](https://www.postgresql.org/docs/17/index.html).

## Setting up Praxis

Pull the official Praxis AI image via `podman pull ghcr.io/praxis-proxy/ai:latest-experiemental`

We pull the experiemental image here because, at the time of writing, the standard published image leaves out the experimental Responses filters, the agentic loop, and both stores, and rejects those filters at startup.

Create a local file `praxis.yaml` - you may use whatever filter configuration you desire - for this blog we will be using the upstream example [`sandbox-coding-clients.yaml`](https://github.com/praxis-proxy/ai/blob/main/examples/configs/openshell/sandboxed-coding-clients.yaml) (note that while OpenShell is mentioned in this example, we will not be using it.. [yet...](https://github.com/praxis-proxy/ai/blob/main/docs/developing/openshell-cli-vllm-through-praxis.md))

```yaml
wget -O praxis.yaml https://raw.githubusercontent.com/praxis-proxy/ai/main/examples/configs/openshell/sandboxed-coding-clients.yaml
```

Once saved, run the following from the same directory from which you saved the file.

```bash
podman run -d --name praxis \
  --network host \
  -e VLLM_API_KEY \
  -e GATEWAY_AUTH_PASSWORD \
  -e PGPASSWORD="$POSTGRES_PASSWORD" \
  -v "./praxis.yaml:/etc/praxis/praxis.yaml:ro,z" \
  ghcr.io/praxis-proxy/ai:latest-experimental \
  -c /etc/praxis/praxis.yaml
```

Praxis should start up without issue - you can investigate logs via `podman logs -f praxis` - after some time you should see something similar to the below.

```bash
2026-12-03T20:31:03.200848Z  INFO praxis_ai::server: starting server
2026-12-03T20:31:03.201101Z  INFO pingora_core::server: Server starting
2026-12-03T20:31:03.201109Z  INFO pingora_core::server: Starting services in dependency order: ["BG store-provision", "http-proxy:responses-gateway", "http-proxy:messages-chat-gateway", "BG lifecycle monitor"]
...
2026-12-03T20:31:03.245743Z  INFO praxis_ai::store_provision: all persisted-state stores provisioned
```

If you face issues getting Postgres up and running, you can find our full docs [here](https://praxis.fast/docs/).

## Testing the Praxis server

Once all three containers are confirmed up and running, it's time to test our server. We are running on two ports - port 8080 for the Messages and Chat Completions APIs, and port 8081 for the Responses API. You can test that our Qwen model is available via all three APIs with the following snippet.

```bash
export PRAXIS_AUTH_HEADER="Authorization: Basic $(printf 'gateway:%s' "$GATEWAY_AUTH_PASSWORD" | base64 -w0)"
for port in 8080 8081; do
  echo "== Port :${port} =="
  curl "http://127.0.0.1:${port}/v1/models" \
    -H "${PRAXIS_AUTH_HEADER}" \
    | jq
done
```

Both ports should show the following JSON output.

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

## Bonus: Using a single Pod for all three containers

"But Nathan, why would I run all of these containers seperately instead of unifying all three in a podified environment for easy setup and teardown?"

Great point. Let's cover that - if you're not interested, feel free to skip this section. Note this is Podman only - if you're using Docker, you won't be able to do this next bit.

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
        path: praxis.yaml
        type: File
    - name: praxis-data
      persistentVolumeClaim:
        claimName: praxis-data
  containers:
    - name: vllm
      image: docker.io/vllm/vllm-openai:latest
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
      imagePullPolicy: Always
      env:
        - name: VLLM_API_KEY
          valueFrom:
            secretKeyRef:
              name: praxis-pod-secrets
              key: VLLM_API_KEY
      ports:
        - containerPort: 8000
          hostPort: 8000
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
      image: ghcr.io/praxis-proxy/ai:latest-experimental
      command: ["/bin/sh", "-c"]
      args:
        - until nc -z 127.0.0.1 5432; do sleep 1; done; exec praxis-ai -c /etc/praxis/praxis.yaml
      imagePullPolicy: Always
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
        - containerPort: 8081
          hostPort: 8081
      volumeMounts:
        - name: praxis-config
          mountPath: /etc/praxis/praxis.yaml
          readOnly: true
```

Now run `podman kube play --replace praxis-pod.yaml` - you can view logs for each individual container as before but with the `praxis-pod` prefix, e.g. `podman logs -f praxis-pod-vllm`

Note that all containers start at once. Praxis waits only for Postgres (a few seconds), since it opens its store at startup and exits if it can't. It doesn't wait for vLLM, so the gateway is reachable minutes before it is useful: Praxis binds its listeners and returns 502 "Upstream connection refused" until the model finishes loading, then serves normally without a restart. Wait for the vLLM startup line before launching an agent, or it will treat the 502 as a hard failure.

## Conclusion

Congratulations! You are now running your own Praxis server, capable of handling requests for the Anthropic Messages API and OpenAPI Chat Completion and Response APIs - entirely using containers. As mentioned above, keep an eye out for future blogs from the Praxis team around how you can use this server with tools such as Claude Code, Codex, OpenShell, and more.

For more in-depth coverage around some of the content in this blog, check out our [official guide in the Praxis AI repository](https://github.com/praxis-proxy/ai/blob/main/docs/developing/cli-vllm-through-praxis.md)
