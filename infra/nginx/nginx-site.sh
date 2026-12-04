#!/bin/sh
# Chooses the Nginx site config: HTTPS once a certificate for TLS_DOMAIN exists, plain
# HTTP otherwise. Runs from /docker-entrypoint.d before Nginx starts, then keeps
# watching the certificate in the background: when certbot issues or renews it, the
# config is re-rendered and Nginx reloaded (checked every CERT_CHECK_INTERVAL seconds).
set -eu

site_dir=/etc/nginx/site
target=/etc/nginx/conf.d/default.conf
domain="${TLS_DOMAIN:-}"
interval="${CERT_CHECK_INTERVAL:-60}"

case "$domain" in
  *[!a-zA-Z0-9.-]*)
    echo "nginx-site: invalid TLS_DOMAIN '$domain'" >&2
    exit 1
    ;;
esac

cert_dir="/etc/letsencrypt/live/$domain"

# Prints the certificate's modification time, or "none" while there is no usable one.
cert_state() {
  if [ -n "$domain" ] && [ -s "$cert_dir/fullchain.pem" ] && [ -s "$cert_dir/privkey.pem" ]; then
    stat -L -c %Y "$cert_dir/fullchain.pem"
  else
    echo none
  fi
}

render() {
  if [ "$1" = none ]; then
    cp "$site_dir/http.conf" "$target"
    if [ -n "$domain" ]; then
      echo "nginx-site: no certificate for $domain yet, serving HTTP only"
    else
      echo "nginx-site: TLS_DOMAIN not set, serving HTTP only"
    fi
  else
    sed "s|__TLS_DOMAIN__|$domain|g" "$site_dir/https.conf" > "$target"
    echo "nginx-site: serving HTTPS for $domain"
  fi
}

watch() {
  last="$1"
  while sleep "$interval"; do
    current="$(cert_state)"
    if [ "$current" != "$last" ]; then
      render "$current"
      if nginx -t -q; then
        nginx -s reload
        last="$current"
      else
        echo "nginx-site: new config failed nginx -t, keeping the running one" >&2
      fi
    fi
  done
}

state="$(cert_state)"
render "$state"
if [ -n "$domain" ]; then
  watch "$state" &
fi
