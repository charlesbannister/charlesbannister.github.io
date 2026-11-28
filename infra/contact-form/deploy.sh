#!/usr/bin/env bash
# Deploys the contact form stack to the Shabba AWS account (216989108664, us-east-2).
# Works from the Mac, the Windows laptop or the AWS worker (all have the `shabba` profile).
# Usage: infra/contact-form/deploy.sh   (TO_ADDRESS defaults to the current recipient)
# Optional: FROM_EMAIL (default hello@charlesbannister.com).
# The sender's domain must be verified in SES. On the first run this script creates the
# SES domain identity, prints the DNS records to add at Namecheap, and stops until they verify.
set -euo pipefail
unset AWS_PROFILE AWS_DEFAULT_PROFILE AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN AWS_REGION AWS_DEFAULT_REGION
cd "$(dirname "$0")"
FROM_EMAIL="${FROM_EMAIL:-hello@charlesbannister.com}"
DOMAIN="${FROM_EMAIL#*@}"
aws_() { aws --profile shabba --region us-east-2 "$@"; }
PY=python3; "$PY" -c pass 2>/dev/null || PY=python  # Windows has a python3 stub that only opens the Store
[ "$(aws_ sts get-caller-identity --query Account --output text)" = 216989108664 ] || { echo "wrong AWS account" >&2; exit 1; }
TO_ADDRESS="${TO_ADDRESS:-$(aws_ lambda get-function-configuration --function-name charlesbannister-contact-form --query Environment.Variables.TO_ADDRESS --output text)}"

if ! aws_ sesv2 get-email-identity --email-identity "$DOMAIN" >/dev/null 2>&1; then
  aws_ sesv2 create-email-identity --email-identity "$DOMAIN" >/dev/null
  echo "Created SES identity for $DOMAIN."
fi
status=$(aws_ sesv2 get-email-identity --email-identity "$DOMAIN" --query VerificationStatus --output text)
if [ "$status" != SUCCESS ]; then
  echo "SES has not verified $DOMAIN yet (status: $status). Its DKIM records:"
  for t in $(aws_ sesv2 get-email-identity --email-identity "$DOMAIN" --query 'DkimAttributes.Tokens' --output text); do
    echo "  CNAME  host: ${t}._domainkey   value: ${t}.dkim.amazonses.com"
  done
  echo "(DNS is in Route 53 in this account; these should already exist. Verification can take up to 72 hours after a nameserver change.)"
  echo "Run this script again once verified. The live form keeps working on the old sender until then."
  exit 2
fi
[ "$(aws_ sesv2 get-account --query ProductionAccessEnabled --output text)" = True ] || \
  echo "WARNING: SES is in sandbox mode, so replies to visitors will fail until production access is granted." >&2

"$PY" build.py
aws_ cloudformation deploy --stack-name charlesbannister-contact-form --template-file template.yaml \
  --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset \
  --parameter-overrides "ToAddress=$TO_ADDRESS" "FromEmail=$FROM_EMAIL"
aws_ cloudformation describe-stacks --stack-name charlesbannister-contact-form \
  --query "Stacks[0].Outputs[?OutputKey=='FunctionUrl'].OutputValue" --output text
