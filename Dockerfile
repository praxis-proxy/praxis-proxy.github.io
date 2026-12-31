FROM lycheeverse/lychee:0.24.2-alpine@sha256:2255c0b916cc8fc4193f59a4549358a6bae0f7d4ea16b5e1dd4c3b2733c35504 AS lychee

FROM ghcr.io/gohugoio/hugo:v0.173.2@sha256:0529a63bdeefc210bf91fda7beb9db9a9a98bb385e3453b3e3936b6b33a992e1

COPY --from=lychee /usr/local/bin/lychee /usr/local/bin/lychee

USER root
RUN apk add --no-cache make python3 \
    && mkdir -p /project/node_modules \
    && chmod 1777 /project/node_modules

WORKDIR /project
ENTRYPOINT []
