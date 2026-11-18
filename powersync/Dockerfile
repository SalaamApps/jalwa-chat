# The PowerSync service with this repo's config baked in, so a deploy picks up a changed sync config
FROM journeyapps/powersync-service:1.28.3

COPY service.yaml sync-config.yaml /config/

ENV POWERSYNC_CONFIG_PATH=/config/service.yaml

CMD ["start", "-r", "unified"]
