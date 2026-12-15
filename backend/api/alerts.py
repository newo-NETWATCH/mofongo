"""Email alerts: getMyAlerts, subscribeMyAlerts, and the subscription step of createReport.

data-model 6.6. The Lambda only subscribes and reads subscription state. Publishing
belongs to the matcher, so this role has no sns:Publish. The email always comes from the
verified token claim, never from a request.
"""

from __future__ import annotations

import json
import logging

from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError

from auth import Caller
from aws import matches_table, reports_table, sns_client, sqs_client, users_table
from config import get_settings
from errors import ApiError
from store import query_page
from timeutil import iso_now

logger = logging.getLogger(__name__)
Response = tuple[int, dict]


def _user_row(caller: Caller) -> dict | None:
    return users_table().get_item(Key={"userId": caller.sub}, ConsistentRead=True).get("Item")  # AP19


def _saved_arn(caller: Caller) -> str | None:
    row = _user_row(caller)
    return row.get("subscriptionArn") if row else None


def _state(arn: str) -> str:
    sns = sns_client()
    try:
        attributes = sns.get_subscription_attributes(SubscriptionArn=arn)["Attributes"]
    except sns.exceptions.NotFoundException:
        return "GONE"
    return "UNCONFIRMED" if attributes.get("PendingConfirmation") == "true" else "CONFIRMED"


def _subscribe(caller: Caller, email: str) -> str:
    """Subscribe the caller's email with a filter on their user ID. Returns the ARN.

    The filter policy goes inside the Subscribe call, so there is never a moment with an
    unfiltered subscription. It is never changed afterwards.
    """
    response = sns_client().subscribe(
        TopicArn=get_settings().alerts_topic_arn,
        Protocol="email",
        Endpoint=email,
        Attributes={"FilterPolicy": json.dumps({"ownerId": [caller.sub]})},
        ReturnSubscriptionArn=True,
    )
    return response["SubscriptionArn"]


def _save(caller: Caller, arn: str) -> None:
    """AP20: overwrites on purpose, a new subscription replaces the old ARN.

    pendingSeenAt records that this subscription started pending (every new email subscription
    does). It gates late-confirmation recovery (6.6): recovery runs only for a subscription whose
    pending phase we recorded, so a row written before that feature shipped never re-alerts.
    """
    now = iso_now()
    users_table().put_item(
        Item={
            "userId": caller.sub,
            "subscriptionArn": arn,
            "subscribedAt": now,
            "pendingSeenAt": now,
        }
    )


def start_for_new_report(caller: Caller) -> str:
    """The `alerts` value for POST /reports. Never raises: the report is already saved."""
    try:
        if _saved_arn(caller) is not None:
            return "existing"
        email = caller.alert_email
        if email is None:
            return "no-verified-email"
        _save(caller, _subscribe(caller, email))
        return "started"
    except Exception:
        logger.exception("Email alerts could not be started")
        return "unavailable"


def get_my_alerts(event: dict, caller: Caller) -> Response:
    row = _user_row(caller)
    arn = row.get("subscriptionArn") if row else None
    if arn is None:
        return 200, {"state": "NONE"}
    state = _state(arn)
    # Late-confirmation recovery (data-model 6.6): a match found while the subscription was still
    # unconfirmed was published to a pending endpoint, so SNS dropped it and never replays it. On
    # the first poll that sees the subscription confirmed, re-send one alert for each open report
    # that already has matches, then mark the user flushed so it happens only once. Gate on
    # pendingSeenAt so recovery runs only for a subscription whose pending phase we recorded: one
    # already confirmed before this feature shipped has none, so it never fires a spurious re-alert.
    if state == "CONFIRMED" and row is not None and row.get("pendingSeenAt") and not row.get("flushedAt"):
        _flush_pending_alerts(caller)
    return 200, {"state": state}


def subscribe_my_alerts(event: dict, caller: Caller) -> Response:
    email = caller.alert_email
    if email is None:
        raise ApiError(403, "Email alerts need a verified email address.")
    try:
        arn = _subscribe(caller, email)
    except ClientError as error:
        # For example FilterPolicyLimitExceeded at 200 filter policies per topic. Nothing saved.
        logger.error("SNS refused the subscription: %s", error.response.get("Error", {}).get("Code"))
        raise ApiError(503, "Email alerts are not available right now.")
    _save(caller, arn)
    return 200, {"state": _state(arn)}


def _flush_pending_alerts(caller: Caller) -> None:
    """Re-send alerts for matches the user missed while unconfirmed (data-model 6.6).

    The matcher is the only publisher, so this enqueues one flush message per open report that has
    matches and lets the matcher re-publish. "Runs once" is made atomic: the flushedAt marker is
    claimed with a conditional write BEFORE enqueuing, so of two concurrent confirmed polls only one
    wins the claim and enqueues, and the user never gets duplicate first-match emails. If the enqueue
    then fails, the claim is released so the next poll retries (a repeat only re-sends an email).
    Best-effort throughout: the GET must still return the state.
    """
    settings = get_settings()
    if not settings.flush_queue_url:
        return  # flush delivery not wired in this environment
    users = users_table()
    try:
        users.update_item(
            Key={"userId": caller.sub},
            UpdateExpression="SET flushedAt = :now",
            ConditionExpression="attribute_not_exists(flushedAt)",
            ExpressionAttributeValues={":now": iso_now()},
        )
    except ClientError as error:
        if error.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException":
            return  # another concurrent poll already claimed the one-time flush
        logger.exception("alert flush could not claim the run-once marker")
        return
    try:
        for report_id in _open_reports_with_matches(caller.sub):
            sqs_client().send_message(
                QueueUrl=settings.flush_queue_url,
                MessageBody=json.dumps({"ownerId": caller.sub, "reportId": report_id}),
            )
    except Exception:  # noqa: BLE001 - the GET must still return the state
        logger.exception("alert flush after confirmation failed; releasing the marker to retry")
        try:
            users.update_item(Key={"userId": caller.sub}, UpdateExpression="REMOVE flushedAt")
        except Exception:  # noqa: BLE001 - leave the marker; at worst recovery does not retry
            logger.exception("could not release the flush marker after a failed flush")


def _open_reports_with_matches(owner_id: str) -> list[str]:
    """The caller's OPEN reports that already have at least one match, via the ByOwner index."""
    table = reports_table()
    report_ids: list[str] = []
    start_key = None
    while True:
        rows, start_key = query_page(
            table,
            index=get_settings().idx_by_owner,
            key_condition=Key("ownerId").eq(owner_id),
            limit=50,
            start_key=start_key,
        )
        report_ids += [r["reportId"] for r in rows if r.get("status") == "OPEN" and _has_match(r["reportId"])]
        if not start_key:
            return report_ids


def _has_match(report_id: str) -> bool:
    response = matches_table().query(KeyConditionExpression=Key("reportId").eq(report_id), Limit=1)
    return bool(response.get("Items"))
