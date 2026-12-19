# Backup and restore

> Not yet run on a real server. Practise one restore on staging before relying on it.

## Back up

`bash deploy/backup.sh production` saves the database, uploaded files and version into `/var/backups/growth-valley/production/<time>`, with checksums. Folders older than 14 days are removed (`KEEP_DAYS` changes that). Every deployment makes one too.

Every night at 02:00, with `crontab -e` as the deployment user:

```
0 2 * * * cd /opt/growth-valley/production && bash deploy/backup.sh production >> /var/backups/growth-valley/backup.log 2>&1
```

**Copy the backups to another place** each day, for example with `rclone`. A backup on the same server is lost with the server. Backups hold personal and client data, so encrypt them there.

Keep a copy of `/etc/growth-valley/production.env` in a password manager. Without its `ENCRYPTION_KEY`, saved integration secrets cannot be read after a restore.

With S3 storage, files are in the bucket and not in the backup: turn on versioning there.

## Restore

```
ls /var/backups/growth-valley/production
bash deploy/restore.sh production 20270105T020000Z
```

It checks the backup, asks you to type `production`, saves the present state, replaces the database and files, and starts again. Anything entered after that backup is gone from the app, but is still in the backup made just before.

On a new server: follow [DEPLOYMENT_GUIDE](DEPLOYMENT_GUIDE.md) up to the first `deploy.sh`, using the saved environment file and the same version, copy the backup folder into place, then restore.

## Practise

Every three months, restore a backup into staging and check that you can sign in, open a project and download a file. Delete that data afterwards.
