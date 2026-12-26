#!/usr/bin/env bash
set -euo pipefail
set +x
cd "$(dirname "$0")/.."
project="${PROJECT_ID:-dsa-learning-dashboard}"
region="${REGION:-asia-south1}"
service=phraseway
runtime="phraseway-runtime@$project.iam.gserviceaccount.com"
builder="phraseway-build@$project.iam.gserviceaccount.com"
gc() { gcloud --quiet --project="$project" "$@"; }

echo "Checking project $project and billing..."
gc projects describe "$project" --format='value(projectId)'
billing=$(gc billing projects describe "$project" --format='value(billingEnabled)')
[[ "${billing,,}" == true ]] || { echo 'Billing is disabled.'; exit 1; }
email="${PROVIDER_EMAIL:-$(gcloud config get-value account 2>/dev/null)}"
[[ "$email" == *@* && "$email" != *,* ]] || { echo 'Set PROVIDER_EMAIL to the email you will register in Phraseway.'; exit 1; }
echo "Service $service in $region. One CPU, 512 MiB, min 0, max 1. Your Google account can be billed after credits expire or for uncovered usage."
echo "The service stays private. Use Google sign-in through IAP. Register inside Phraseway with $email for YouTube discovery."
if [[ "${CONFIRM_DEPLOY:-}" != yes ]]; then
  read -rp "Type deploy to enable APIs and deploy to $project: " consent
  [[ "$consent" == deploy ]] || exit 1
fi
if [[ -z "${MONGODB_URI:-}" ]]; then
  read -rsp 'Atlas connection URI (hidden): ' MONGODB_URI; echo
fi
[[ "$MONGODB_URI" == mongodb+srv://*".mongodb.net/"* ]] || { echo 'Use the Atlas Drivers URI.'; exit 1; }
if [[ -z "${YOUTUBE_API_KEY:-}" && -t 0 ]]; then
  read -rsp 'YouTube API key (optional, hidden): ' YOUTUBE_API_KEY; echo
fi
gc services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com iam.googleapis.com iap.googleapis.com
for account in "$runtime" "$builder"; do
  if ! gc iam service-accounts describe "$account" >/dev/null 2>&1; then
    gc iam service-accounts create "${account%%@*}" --display-name="${account%%@*}"
  fi
done
gc projects add-iam-policy-binding "$project" --member="serviceAccount:$builder" --role=roles/run.builder --condition=None --format=none
bindings=""
bind_secret() {
  local name="$1" id="$2" value="$3" version
  if ! gc secrets describe "$id" >/dev/null 2>&1; then
    gc secrets create "$id" --replication-policy=automatic
  fi
  if [[ "$name" == SESSION_SECRET ]]; then
    version=$(gc secrets versions list "$id" --filter='state=ENABLED' --limit=1 --format='value(name)')
  else
    version=""
  fi
  if [[ -z "$version" ]]; then
    version=$(printf '%s' "$value" | gc secrets versions add "$id" --data-file=- --format='value(name)')
  fi
  version="${version##*/}"
  [[ "$version" =~ ^[0-9]+$ ]] || { echo "Unable to identify secret version for $name"; exit 1; }
  gc secrets add-iam-policy-binding "$id" --member="serviceAccount:$runtime" --role=roles/secretmanager.secretAccessor --format=none
  bindings="${bindings:+$bindings,}$name=$id:$version"
}
bind_secret MONGODB_URI phraseway-atlas "$MONGODB_URI"
bind_secret SESSION_SECRET phraseway-session "$(openssl rand -hex 48)"
if [[ -n "${YOUTUBE_API_KEY:-}" ]]; then bind_secret YOUTUBE_API_KEY phraseway-youtube "$YOUTUBE_API_KEY"; fi
# Deploy from a fixed source allowlist. Never upload local credentials or the media library.
stage=$(mktemp -d)
cp -r .gcloudignore .dockerignore Dockerfile package.json package-lock.json core.ts tsconfig.json vite.config.ts index.html server src public seed "$stage/"
gc run deploy "$service" --region="$region" --source="$stage" \
  --service-account="$runtime" --build-service-account="projects/$project/serviceAccounts/$builder" \
  --set-secrets="$bindings" \
  --set-env-vars="PROXY_HOPS=1,PROVIDER_EMAIL=$email,MAX_DAILY_USD=0,MAX_MONTHLY_USD=0" \
  --cpu=1 --memory=512Mi --min=0 --max=1 --max-instances=1 \
  --no-cpu-throttling --concurrency=16 --timeout=300 --no-allow-unauthenticated --invoker-iam-check
url=$(gc run services describe "$service" --region="$region" --format='value(status.url)')
[[ "$url" == https://*.run.app ]] || exit 1
echo "Private service deployed to $url"
security="https://console.cloud.google.com/run/detail/$region/$service/security?project=$project"
echo "Google sign-in settings: $security"
echo "If Google requests OAuth setup, enable Identity-Aware Proxy in the Security tab and add only $email."
if identity=$(gc auth print-identity-token 2>/dev/null); then
  IDENTITY_TOKEN="$identity" python3 deploy/verify.py "$url" || echo "IAM verification unavailable. Check the revision logs and IAP sign-in."
  unset identity
fi
number=$(gc projects describe "$project" --format='value(projectNumber)')
parent=$(gc projects describe "$project" --format='value(parent.type)')
if [[ -z "$parent" && "${IAP_OAUTH_READY:-}" != yes ]]; then
  echo "Personal Google project detected. Google requires the console for first-time OAuth setup."
  echo "Open $security and select Require authentication, then Identity-Aware Proxy. Save and grant access only to $email."
  exit 0
fi
gc run services update "$service" --region="$region" --iap
gc run services add-iam-policy-binding "$service" --region="$region" \
  --member="serviceAccount:service-$number@gcp-sa-iap.iam.gserviceaccount.com" --role=roles/run.invoker --format=none
gc iap web add-iam-policy-binding --region="$region" --resource-type=cloud-run \
  --service="$service" --member="user:$email" --role=roles/iap.httpsResourceAccessor --format=none
echo "Open $url and sign in as $email."
