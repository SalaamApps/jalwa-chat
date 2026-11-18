# The PowerSync service with this repo's config baked in, so a deploy picks up a changed sync config
FROM journeyapps/powersync-service:1.28.3

COPY service.yaml sync-config.yaml /config/

ENV POWERSYNC_CONFIG_PATH=/config/service.yaml
EXPOSE 8080
# 127.0.0.1, since the service listens on IPv4 only and localhost resolves to ::1 first
HEALTHCHECK --interval=10s --timeout=3s --retries=3 CMD wget -qO- http://127.0.0.1:8080/probes/liveness || exit 1

CMD ["start", "-r", "unified"]
