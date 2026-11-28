#!/usr/bin/env bash
# Deploys mail forwarding for charlesbannister.com to the Shabba AWS account (216989108664, us-east-2).
# Works from the Mac, the Windows laptop or the AWS worker (all have the `shabba` profile).
# Usage: infra/mail-forward/deploy.sh   (TO_ADDRESS defaults to the contact form's recipient)
set -euo pipefail
unset AWS_PROFILE AWS_DEFAULT_PROFILE AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN AWS_REGION AWS_DEFAULT_REGION
cd "$(dirname "$0")"
aws_() { aws --profile shabba --region us-east-2 "$@"; }
PY=python3; "$PY" -c pass 2>/dev/null || PY=python  # Windows has a python3 stub that only opens the Store
[ "$(aws_ sts get-caller-identity --query Account --output text)" = 216989108664 ] || { echo "wrong AWS account" >&2; exit 1; }
TO_ADDRESS="${TO_ADDRESS:-$(aws_ lambda get-function-configuration --function-name charlesbannister-contact-form --query Environment.Variables.TO_ADDRESS --output text)}"

"$PY" - <<'EOF'
from pathlib import Path
code = Path("handler.py").read_text()
assert len(code.encode()) <= 4096, f"handler.py is {len(code.encode())} bytes; limit 4096"
inlined = "\n".join("          " + l if l else "" for l in code.splitlines())
Path("template.yaml").write_text(Path("template.in.yaml").read_text().replace("{{HANDLER}}", inlined))
EOF
aws_ cloudformation deploy --stack-name charlesbannister-mail-forward --template-file template.yaml \
  --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset --parameter-overrides "ToAddress=$TO_ADDRESS"
aws_ ses set-active-receipt-rule-set --rule-set-name charlesbannister-mail
echo "Mail forwarding deployed; active rule set: charlesbannister-mail"
