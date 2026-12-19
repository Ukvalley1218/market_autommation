# Deployment

> These files have not been run yet: there was no Docker or server to test them on. Use a staging server first.

## You need

- An Ubuntu 24.04 server with 4 GB memory or more, and a domain name that points to it
- An email account for sending (SMTP). Invitations and password resets depend on it
- Optional: an S3-compatible bucket for files, a WhatsApp Business account

## Prepare the server once

1. Install Docker Engine with the Compose plugin ([docs.docker.com/engine/install/ubuntu](https://docs.docker.com/engine/install/ubuntu/)), then Nginx and Certbot: `sudo apt install nginx certbot python3-certbot-nginx`.
2. Allow only SSH and web traffic: `sudo ufw allow OpenSSH`, `sudo ufw allow 'Nginx Full'`, `sudo ufw enable`.
3. Create a user for deployments, put it in the `docker` group, and create these folders owned by it: `/etc/growth-valley`, `/var/lib/growth-valley`, `/var/backups/growth-valley`. Membership of `docker` is as powerful as administrator access, so use this account for nothing else.
4. Clone the repository, for example into `/opt/growth-valley/production`. Staging gets its own clone.
5. Copy `deploy/env.example` to `/etc/growth-valley/production.env`, fill in every value, and run `chmod 600` on it. Deployments never change this file.

## First start

```
bash deploy/deploy.sh production
bash deploy/run.sh production node src/seed/index.js
```

The second command creates the organisation and the administrator, and shows the administrator's password **once**. Sign in and change it.

## HTTPS

Copy `deploy/host-nginx.conf` to `/etc/nginx/sites-available/growth-valley`, put in your domain, link it into `sites-enabled`, then:

```
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d app.example.com
```

Certbot renews the certificate by itself. Check with `sudo certbot renew --dry-run`.

## Later versions

`git fetch`, check out the version, and run `bash deploy/deploy.sh production`. It builds, makes a backup, starts the new version, waits until it is healthy, and returns to the earlier version if it is not. Files, database and settings stay as they are. The app is briefly unavailable while containers are replaced.

To go back by hand: `bash deploy/rollback.sh production`.

## From GitHub

`main` goes to production and `dev-stage` to staging, after all checks pass. It is off until you set it up:

1. Create the environments `production` and `staging`. Adding a required reviewer to production is wise.
2. In each, add the secrets `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY` and `DEPLOY_KNOWN_HOSTS` (the output of `ssh-keyscan`, compared with the server's real key), and the variable `DEPLOY_DIR`.
3. Set the repository variable `DEPLOY_ENABLED` to `true`.

## Staging

Same steps with `staging`: its own clone, its own environment file with **different** secrets, `WEB_PORT=8081`, and its own domain. Database, files and network are separate. Never copy real client data into it.

## Watching it

- `https://your-domain/health` answers `{"database":"up"}`. Point an uptime monitor at it.
- **System settings** in the app shows when each scheduled job last ran, and its last error.
- Logs: `docker compose -p growth-valley-production logs -f api worker`. Every error shown in the app has a request number to search for.

## With S3 storage

Set `STORAGE=s3` and the `S3_*` values. Keep the bucket private, allow `PUT` and `GET` from your domain in its CORS rules, and add its address to `connect-src` and `img-src` in `deploy/web.conf`. Files already in local storage are not moved for you.
