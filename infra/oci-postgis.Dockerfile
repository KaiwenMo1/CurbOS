FROM postgres:17.12-trixie@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9

# This base already uses the signed PGDG repository.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
      postgresql-17-postgis-3=3.7.0+dfsg-2.pgdg13+1 \
      postgresql-17-postgis-3-scripts=3.7.0+dfsg-2.pgdg13+1 \
    && rm -rf /var/lib/apt/lists/*
