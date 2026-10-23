# Mirrors: bucket setup

Every pinned build is copied to object storage we control, so a download
survives a deleted upstream release or a GitHub outage. The README's trust
model says what the mirror promises; this page is the setup. Nothing but
port and emulator binaries is ever stored: the script only reads
`catalog/lock`, and the lock only ever points at upstream release assets. A
build the VirusTotal scan flagged is skipped, and any mirror URL it had is
removed, so the mirror never offers a file the site hides.

## What the script needs

`npm run mirror-releases` reads these environment variables (the workflow
takes them from repository secrets of the same names):

| Variable | Value |
| --- | --- |
| `MIRROR_ENDPOINT` | S3 endpoint. R2: `https://<account-id>.r2.cloudflarestorage.com`. AWS: `https://s3.<region>.amazonaws.com`. |
| `MIRROR_BUCKET` | Bucket name, e.g. `recompiled-mirror`. |
| `MIRROR_ACCESS_KEY_ID` | A key with object read, write and delete on that bucket only. |
| `MIRROR_SECRET_ACCESS_KEY` | Its secret. |
| `MIRROR_PUBLIC_URL` | The base URL players download from, no trailing slash, e.g. `https://mirror.recompiled.gg`. |
| `MIRROR_REGION` | Optional. `auto` for R2 (the default); the bucket's region on AWS. |

The recorded `mirrorUrl` is `MIRROR_PUBLIC_URL` plus the object key, with
each path segment URL-encoded. Changing the public URL later means a one-off
run that rewrites every URL; the objects do not move.

## Cloudflare R2 (recommended: no egress fees)

1. In the Cloudflare dashboard, R2 Object Storage, create a bucket
   (`recompiled-mirror`). Location hint: wherever most players are; it does
   not matter much.
2. Public access: either connect a custom domain (`mirror.recompiled.gg`,
   which gives you Cloudflare's cache and TLS) or enable the `r2.dev`
   development URL for a first test. The custom domain is the one to record
   as `MIRROR_PUBLIC_URL`.
3. Manage R2 API Tokens, create a token with **Object Read & Write** scoped
   to that one bucket. Copy the Access Key ID and Secret Access Key; the
   endpoint is shown on the same page.
4. Add the five secrets to the GitHub repository (Settings, Secrets and
   variables, Actions). `MIRROR_REGION` can be left unset.
5. Optional but worth it: a lifecycle rule is **not** wanted here (old
   releases are kept on purpose), but do turn on the bucket's metrics so
   growth is visible. At roughly 4.5 GB for the current catalog and a few
   hundred MB per new release, storage cost is negligible.

## AWS S3

Create the bucket with public read via a bucket policy limited to
`s3:GetObject`, or front it with CloudFront and record that URL. The IAM user
needs `s3:GetObject`, `s3:PutObject`, `s3:DeleteObject` and `s3:ListBucket`
on the bucket. Set `MIRROR_REGION` to the bucket's region. Egress is billed,
which is why R2 is the recommendation.

## First run

The first run after the secrets exist copies every build in the catalog
(about 4.5 GB down from GitHub, up to the bucket, and down again for the
read-back check). Trigger `Mirror releases` by hand from the Actions tab
rather than waiting for the next lockfile merge, and expect it to take an
hour or so. The resulting `bot/mirror-urls` pull request should change
nothing but `mirrorUrl` fields; the review checklist in its body says so.

Every later run only touches builds whose object is missing or has the
wrong size, so a day with one new release moves a few hundred MB.

## Trying it without a bucket

`scripts/mock-s3.ts` is an in-memory S3-compatible server (PUT, HEAD, GET,
DELETE; no signature checks) used by the tests. It also runs standalone:

```bash
npx tsx scripts/mock-s3.ts
```

Then, in another shell, point the script at it and mirror one entry:

```bash
MIRROR_ENDPOINT=http://127.0.0.1:9000 MIRROR_BUCKET=recompiled MIRROR_ACCESS_KEY_ID=x MIRROR_SECRET_ACCESS_KEY=x MIRROR_PUBLIC_URL=http://127.0.0.1:9000/recompiled npm run mirror-releases -- --only sonic-mania
```

`--dry-run` reports what would be uploaded without downloading anything.
The mock keeps objects only in memory and never writes to disk, so a
mirrored build is gone when it stops; it exists to exercise the exact code
path (the real AWS SDK client, path-style addressing, the read-back hash)
that will run against R2. The lockfile under `catalog/lock` is rewritten
with the mock's URLs by a real (non-dry) run, so discard that change
afterwards with `git checkout catalog/lock`.

Docker users can run MinIO instead and point `MIRROR_ENDPOINT` at it; the
script does not care which S3 it talks to.

## What is deliberately not done

- No signed manifest of the mirror's contents yet. The lockfile in this
  repository, reviewed per change, is the manifest; a detached signature on
  it is the natural next step once a signing key is held somewhere safe.
- The site never prefers the mirror. Upstream is the primary link on every
  build so the project's own download counts and release pages keep
  mattering; the mirror is the second link, offered with the same hash.
- The launcher still downloads only from GitHub release assets. Letting it
  fall back to the mirror means teaching its download rules a second host,
  which is its own change.
