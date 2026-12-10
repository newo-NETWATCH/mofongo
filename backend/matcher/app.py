"""Matching Lambda, started by DynamoDB Streams (data-model.md section 6).

Handler for the Terraform module:  app.handler   (file app.py at the top of the zip)

Two event source mappings (Items stream, Reports stream) start this one function. Lambda has
already applied the filters of section 6.2, but the code checks the same conditions again, so a
replayed or unfiltered record can never start the wrong direction.

Failure handling (ReportBatchItemFailures): the first record that cannot be finished is returned
in batchItemFailures and processing stops. Lambda retries from that record on, which is safe
because the conditional write into Matches makes every pair idempotent (section 6.7).
A record that is simply not for us, or is malformed, is skipped and is NOT a failure: retrying
it can never help and would block its shard.
"""

from __future__ import annotations

import json
import logging
import os
import re

from boto3.dynamodb.types import TypeDeserializer

from matching import process_new_report, process_tagged_item
from notify import resend
from settings import get_settings
from timeutil import UUID_RE
from vocab import ITEM_STATUS_LISTED, REPORT_STATUS_OPEN, TAG_PENDING, TAG_TAGGED

log = logging.getLogger("matcher")

_deserializer = TypeDeserializer()
_TABLE_FROM_ARN = re.compile(r":table/([^/]+)/stream/")


def _plain(image: dict | None) -> dict:
    """DynamoDB JSON (for example {"N": "81"}) to plain Python. Numbers become Decimal."""
    return {name: _deserializer.deserialize(value) for name, value in (image or {}).items()}


def _table_name(record: dict) -> str | None:
    match = _TABLE_FROM_ARN.search(record.get("eventSourceARN") or "")
    return match.group(1) if match else None


def _is_uuid(value) -> bool:
    return isinstance(value, str) and bool(UUID_RE.match(value))


def _record_id(record: dict) -> str | None:
    """How to report a failed record: an SQS messageId, otherwise the stream SequenceNumber."""
    if record.get("eventSource") == "aws:sqs":
        return record.get("messageId")
    return (record.get("dynamodb") or {}).get("SequenceNumber")


def _handle_flush(record: dict) -> str:
    """Flush-queue message (data-model 6.6): re-publish one report's alert after a late email
    confirmation. The pair is already recorded, so this only re-sends. A malformed body is skipped,
    not failed, because a retry cannot fix it."""
    try:
        message = json.loads(record.get("body") or "{}")
    except (TypeError, ValueError):
        log.warning("flush message skipped: body is not JSON")
        return "ignored-flush"
    if not isinstance(message, dict):
        # Valid JSON that is not an object (null, a list, a number): no .get, so skip rather than
        # raise, or the message would be retried to the DLQ. The API only ever sends an object.
        log.warning("flush message skipped: body is not a JSON object")
        return "ignored-flush"
    owner_id, report_id = message.get("ownerId"), message.get("reportId")
    if not (_is_uuid(owner_id) and _is_uuid(report_id)):
        log.warning("flush message skipped: missing or malformed ids")
        return "ignored-flush"
    resend(report_id=report_id, owner_id=owner_id)
    return "flush-sent"


def _handle_record(record: dict) -> str:
    """Process one record. Returns a short label for the log. Raises when it must be retried."""
    if record.get("eventSource") == "aws:sqs":
        return _handle_flush(record)
    settings = get_settings()
    table = _table_name(record)
    event_name = record.get("eventName")
    stream = record.get("dynamodb") or {}

    if table == settings.items_table:
        new, old = _plain(stream.get("NewImage")), _plain(stream.get("OldImage"))
        # Direction A (6.4): a LISTED item that just went PENDING -> TAGGED.
        if (
            event_name == "MODIFY"
            and new.get("status") == ITEM_STATUS_LISTED
            and new.get("tagStatus") == TAG_TAGGED
            and old.get("tagStatus") == TAG_PENDING
        ):
            process_tagged_item(new)
            return "item-tagged"
        return "ignored-item"

    if table == settings.reports_table:
        new = _plain(stream.get("NewImage"))
        # Direction B (6.5): a report that was just filed.
        if event_name == "INSERT" and new.get("status") == REPORT_STATUS_OPEN:
            process_new_report(new)
            return "report-filed"
        return "ignored-report"

    log.warning("record from an unknown stream skipped")
    return "ignored-unknown-stream"


def handler(event, context=None):
    logging.getLogger().setLevel(os.environ.get("LOG_LEVEL", "INFO").upper())
    failures: list[dict] = []
    for record in event.get("Records", []):
        identifier = _record_id(record)
        try:
            label = _handle_record(record)
            log.info("record %s id=%s", label, identifier)
        except Exception as exc:  # noqa: BLE001 - any error means: report this record as failed
            # The error type is logged, never the record: it holds the owner's report text.
            log.error("record failed id=%s error=%s", identifier, type(exc).__name__)
            if identifier:
                failures.append({"itemIdentifier": identifier})
                break  # Lambda retries from here; later records come back with it
            raise  # nothing to report this record by: fail the whole batch
    return {"batchItemFailures": failures}
