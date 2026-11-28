"""Forwards mail sent to any @charlesbannister.com address to Charles's inbox.
SES stores each message in S3, then calls this. We rewrite From (SES may only send
as our own domain), keep the sender as Reply-To, and drop spam and viruses."""
import email
import email.utils
import json
import os
from email import policy

import boto3

BUCKET = os.environ["BUCKET"]
TO = os.environ["TO_ADDRESS"]
FROM = os.environ["FROM_EMAIL"]
s3 = boto3.client("s3")
ses = boto3.client("sesv2")
DROP = ("DKIM-Signature", "Return-Path", "Sender", "Message-ID", "Reply-To", "From",
        "X-SES-Spam-Verdict", "X-SES-Virus-Verdict", "X-SES-Receipt", "X-SES-DKIM-Signature")


def _log(outcome, **extra):
    print(json.dumps({"event": "mail_forward", "outcome": outcome, **extra}))


def handler(event, context):
    rec = event["Records"][0]["ses"]
    mail, receipt = rec["mail"], rec["receipt"]
    for k in ("spamVerdict", "virusVerdict"):
        if receipt.get(k, {}).get("status") == "FAIL":
            _log("dropped", reason=k)
            return
    raw = s3.get_object(Bucket=BUCKET, Key="in/" + mail["messageId"])["Body"].read()
    msg = email.message_from_bytes(raw, policy=policy.SMTP)
    orig_from = str(msg.get("From", ""))
    reply_to = str(msg.get("Reply-To", "")) or orig_from
    name, addr = email.utils.parseaddr(orig_from)
    for h in DROP:
        del msg[h]
    msg["From"] = email.utils.formataddr(((name or addr or "Someone") + " via charlesbannister.com", FROM))
    if reply_to:
        msg["Reply-To"] = reply_to
    msg["X-Original-To"] = ", ".join(receipt.get("recipients", []))
    try:
        ses.send_email(FromEmailAddress=FROM, Destination={"ToAddresses": [TO]},
                       Content={"Raw": {"Data": msg.as_bytes()}})
    except Exception as exc:
        _log("send_failed", error=type(exc).__name__, message_id=mail["messageId"])
        raise
    _log("forwarded", recipients=len(receipt.get("recipients", [])))
