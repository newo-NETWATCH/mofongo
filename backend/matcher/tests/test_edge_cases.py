"""Compensation and pagination edge cases that test_handler.py does not reach (data-model.md 6.7).

test_handler.py already covers the common SNS-failure paths: a refusal that undoes the row and
fails the record, a lost answer that keeps the row, the retry, per-pair isolation, the notifiedAt
failure, and the candidate cap. These are the branches left over:

  * the undo (AP16) itself failing, so the row is kept without an email (the loud, lossy case);
  * a lost connection (ConnectionClosedError), the other "maybe it sent" case beside a read timeout;
  * the candidate query following several pages when the cap is NOT hit (the happy path of the
    pagination loop, as opposed to the cap test which stops early and warns).
"""

from __future__ import annotations

from botocore.exceptions import ClientError, ConnectionClosedError

from conftest import TEST_ENV, make_item, make_report, new_id, stream_record

ITEMS = TEST_ENV["ITEMS_TABLE"]
REPORTS = TEST_ENV["REPORTS_TABLE"]


def run(*records):
    import app

    return app.handler({"Records": list(records)}, None)


def tagged_event(item, seq="1"):
    old = {**item, "tagStatus": "PENDING"}
    old.pop("clipTags", None)
    return stream_record(ITEMS, "MODIFY", new=item, old=old, seq=seq)


def seed_item(aws, **kw):
    item = make_item(**kw)
    aws.items.put_item(Item=item)
    return item


def seed_report(aws, **kw):
    report = make_report(**kw)
    aws.reports.put_item(Item=report)
    return report


def match_rows(aws):
    return aws.matches.scan()["Items"]


# ---- the undo (AP16) itself fails -----------------------------------------------------------

def test_undo_failure_keeps_the_row_and_still_fails_the_record(aws, monkeypatch, caplog):
    """SNS refuses, so the row must be undone -- but the delete also fails. The row then stays
    (a later retry finds it and sends nothing: a lost email), the record is still reported as
    failed so Lambda retries, and the kept-without-email case is logged loudly."""
    import notify

    seed_report(aws)
    real_matches = notify.matches_table

    class UndoBreaks:
        """put_item and update_item are real; delete_item (the undo) always fails."""

        def __init__(self, table):
            self._t = table

        def put_item(self, **kw):
            return self._t.put_item(**kw)

        def delete_item(self, **kw):
            raise ClientError(
                {"Error": {"Code": "ProvisionedThroughputExceededException", "Message": "x"}}, "DeleteItem"
            )

        def update_item(self, **kw):
            return self._t.update_item(**kw)

    monkeypatch.setattr(notify, "matches_table", lambda: UndoBreaks(real_matches()))

    class Refuses:
        def publish(self, **_):
            raise ClientError({"Error": {"Code": "AuthorizationError", "Message": "no"}}, "Publish")

    monkeypatch.setattr(notify, "sns_client", lambda: Refuses())

    with caplog.at_level("ERROR", logger="matcher"):
        result = run(tagged_event(seed_item(aws), seq="42"))

    assert result == {"batchItemFailures": [{"itemIdentifier": "42"}]}
    rows = match_rows(aws)
    assert len(rows) == 1 and "notifiedAt" not in rows[0]  # the row the undo could not remove
    assert "undo failed" in caplog.text


# ---- a lost connection keeps the row, like a lost answer ------------------------------------

def test_connection_closed_keeps_the_row_and_does_not_fail(aws, monkeypatch):
    """ConnectionClosedError means the request may have reached SNS, so (like ReadTimeoutError)
    the row stays and the record is not retried -- a retry would find the row and send nothing."""
    import notify

    seed_report(aws)

    class Closes:
        def publish(self, **_):
            raise ConnectionClosedError(endpoint_url="https://sns.us-east-2.amazonaws.com")

    monkeypatch.setattr(notify, "sns_client", lambda: Closes())

    result = run(tagged_event(seed_item(aws)))

    assert result == {"batchItemFailures": []}
    rows = match_rows(aws)
    assert len(rows) == 1 and "notifiedAt" not in rows[0]


# ---- the candidate query follows every page when the cap is not reached ---------------------

def test_pagination_follows_every_page_under_the_cap(aws, monkeypatch):
    """Six open reports with a page size of two: all three pages are read and every qualifying
    pair is recorded. This is the happy path of the _query_candidates loop; the cap test covers
    the early stop."""
    import matching

    monkeypatch.setattr(matching, "QUERY_PAGE_SIZE", 2)
    monkeypatch.setattr(matching, "MAX_CANDIDATES", 100)

    for i in range(6):
        seed_report(aws, ownerId=new_id(), colors=["black"], created_at=f"2026-10-20T18:00:0{i}.000Z")

    assert run(tagged_event(seed_item(aws))) == {"batchItemFailures": []}
    assert len(match_rows(aws)) == 6  # nothing dropped between pages
