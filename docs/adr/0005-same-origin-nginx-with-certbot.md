# Same-origin Nginx with Certbot at the edge

In production, one Nginx container serves the web app's static files and proxies `/api` to the API on the same origin. Certbot gets and renews a Let's Encrypt certificate, and `limit_req` rate-limits `/api` per client IP. Locally, the Vite dev server proxies `/api` the same way. Because the browser only ever talks to one origin, session cookies are first-party, there is no CORS to configure, and local development behaves like production.

## Considered options

- **API on its own subdomain** (`api.example.com`): needs CORS and cross-site cookie settings, and behaves differently locally and in production. Rejected.
- **Application Load Balancer + ACM certificates**: managed TLS and the path to several instances, but a fixed monthly cost that a single small instance doesn't justify. Documented as the upgrade path ([docs/upgrade-paths.md](../upgrade-paths.md)).
- **CloudFront in front**: edge caching isn't needed yet. Also documented as an upgrade path.

## Consequences

- Nginx owns the security headers, including the CSP. The deploy adds the bucket origin to `connect-src` (`CSP_CONNECT_SRC`) so browsers can upload to S3 directly.
- Nginx must set `X-Forwarded-For` to the client IP it saw (replacing any client-sent value), because Better Auth's rate limiting keys on it.
- Before Certbot can issue a certificate, the instance needs ports 80 and 443 open and a DNS A record pointing at its Elastic IP. Until then, Nginx serves plain HTTP.
