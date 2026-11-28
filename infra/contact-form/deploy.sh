#!/usr/bin/env bash
# Deploys the contact form stack to the Shabba AWS account (216989108664, us-east-2).
# Usage: TO_ADDRESS=you@example.com infra/contact-form/deploy.sh
# Optional: FROM_EMAIL (default hello@charlesbannister.com).
# The sender's domain must be verified in SES. On the first run this script creates the
# SES domain identity, prints the DNS records to add at Namecheap, and stops until they verify.
set -euo pipefail
unset AWS_PROFILE AWS_DEFAULT_PROFILE AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN AWS_REGION AWS_DEFAULT_REGION
cd "$(dirname "$0")"
: "${TO_ADDRESS:?set TO_ADDRESS}"
FROM_EMAIL="${FROM_EMAIL:-hello@charlesbannister.com}"
DOMAIN="${FROM_EMAIL#*@}"
aws_() { aws --profile shabba --region us-east-2 "$@"; }
[ "$(aws_ sts get-caller-identity --query Account --output text)" = 216989108664 ] || { echo "wrong AWS account" >&2; exit 1; }

if ! aws_ sesv2 get-email-identity --email-identity "$DOMAIN" >/dev/null 2>&1; then
  aws_ sesv2 create-email-identity --email-identity "$DOMAIN" >/dev/null
  echo "Created SES identity for $DOMAIN."
fi
status=$(aws_ sesv2 get-email-identity --email-identity "$DOMAIN" --query VerificationStatus --output text)
if [ "$status" != SUCCESS ]; then
  echo "SES has not verified $DOMAIN yet (status: $status). Add these records in Namecheap (Advanced DNS):"
  for t in $(aws_ sesv2 get-email-identity --email-identity "$DOMAIN" --query 'DkimAttributes.Tokens' --output text); do
    echo "  CNAME  host: ${t}._domainkey   value: ${t}.dkim.amazonses.com"
  done
  echo "  TXT    host: @   change the SPF record to: v=spf1 include:spf.efwd.registrar-servers.com include:amazonses.com ~all"
  echo "  TXT    host: _dmarc   value: v=DMARC1; p=none;"
  echo "Then run this script again. The live form keeps working on the old sender until then."
  exit 2
fi
[ "$(aws_ sesv2 get-account --query ProductionAccessEnabled --output text)" = True ] || \
  echo "WARNING: SES is in sandbox mode, so replies to visitors will fail until production access is granted." >&2

python3 build.py
aws_ cloudformation deploy --stack-name charlesbannister-contact-form --template-file template.yaml \
  --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset \
  --parameter-overrides "ToAddress=$TO_ADDRESS" "FromEmail=$FROM_EMAIL"
aws_ cloudformation describe-stacks --stack-name charlesbannister-contact-form \
  --query "Stacks[0].Outputs[?OutputKey=='FunctionUrl'].OutputValue" --output text
