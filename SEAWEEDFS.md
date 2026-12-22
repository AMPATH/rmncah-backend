# SeaweedFS file storage

Files are stored in SeaweedFS through its S3 API. MySQL stores only the storage key and file details. Each developer runs their own copy, so data is not shared.

## Setup

You need Docker with Compose.

1. Copy the example files. `-n` keeps files you already have.

   ```bash
   cp -n .env.example .env
   mkdir -p secrets
   cp -n s3.example.json secrets/s3.dev.json
   ```

2. Choose an access key and secret key. Put the same pair in `secrets/s3.dev.json` and in `STORAGE_ACCESS_KEY_ID` and `STORAGE_SECRET_ACCESS_KEY` in `.env`.

3. Start storage:

   ```bash
   docker compose -f docker-compose.seaweedfs.yml up -d
   docker compose -f docker-compose.seaweedfs.yml logs seaweedfs-init
   ```

   The log should show `Bucket ready`.

4. Set up the database, then run the eMONC seed to upload the section PDFs.

## Where files are kept

| Feature | Key prefix in `rmncah-files` |
|---|---|
| Seeded section PDFs | `emonc/curriculum/` |
| Uploaded section PDFs | `emonc/modules/` |
| Learning materials | `emonc/learning-materials/` |
| Content library | `emonc/content-library/` |
| MPDSR evidence | `mpdsr/recommendation-completions/` |

## Useful commands

List stored files:

```bash
echo "fs.tree /buckets/rmncah-files" | docker exec -i rmncah-seaweedfs-s3 weed shell -master=seaweedfs-master:9333 -filer=seaweedfs-filer:8888
```

Stop storage and keep the data:

```bash
docker compose -f docker-compose.seaweedfs.yml down
```

**Warning:** adding `-v` to `down` deletes all stored files.

## Troubleshooting

- **Access denied:** check that the keys in both files match, then run `docker compose -f docker-compose.seaweedfs.yml restart seaweedfs-s3`.
- **Port 8333 in use:** stop the other service or SeaweedFS copy using it.
- **Missing files after a new setup:** run the seed. Files uploaded on another computer are not copied over.

## For developers

Use `FileStorageService` (`src/shared/file-storage/`) for all file uploads, downloads and deletes. If a database save fails, delete the file you just uploaded. When deleting records, delete their files too.
