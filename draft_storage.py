from __future__ import annotations

import os
import sqlite3
import threading
import time
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


_RETENTION_SECONDS = 365 * 24 * 60 * 60


class DraftLineItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    description: str = Field(default="", max_length=2000)
    amount: str = Field(default="0.00", max_length=64)
    kind: Literal["service", "shipping-expense"] = "service"


class InvoiceDraft(BaseModel):
    model_config = ConfigDict(extra="forbid")

    document_type: Literal["invoice", "estimate", "receipt"] = "invoice"
    business_name: str = Field(default="", max_length=200)
    from_name: str = Field(default="", max_length=1000)
    bill_to: str = Field(default="", max_length=1000)
    reference: str = Field(default="", max_length=500)
    date: str = Field(default="", max_length=100)
    document_number: str = Field(default="", max_length=100)
    due_date: str = Field(default="", max_length=100)
    location: str = Field(default="", max_length=500)
    payment_type: str = Field(default="", max_length=500)
    currency: Literal["CAD", "USD", "EUR", "GBP", "AUD", "NZD", "INR", "NPR"] = "CAD"
    payment_method: str = Field(default="", max_length=1000)
    payment_url: str = Field(default="", max_length=2048)
    business_logo_data: str = Field(default="", max_length=180000)
    tax_enabled: bool = False
    tax_label: str = Field(default="Tax", max_length=60)
    tax_id: str = Field(default="", max_length=100)
    tax_rate: str = Field(default="0", max_length=64)
    discount_enabled: bool = False
    discount_type: Literal["percent", "fixed"] = "percent"
    discount_value: str = Field(default="0", max_length=64)
    due_date_enabled: bool = False
    invoice_number_enabled: bool = False
    branding_enabled: bool = False
    shipping_expenses_enabled: bool = False
    online_payments_enabled: bool = False
    estimates_enabled: bool = False
    thank_you: str = Field(default="Thank you for your business.", max_length=500)
    signature: str = Field(default="", max_length=500)
    line_items: list[DraftLineItem] = Field(
        default_factory=lambda: [DraftLineItem()],
        min_length=1,
        max_length=50,
    )


class DraftStore:
    def __init__(self, path: Path | str | None = None) -> None:
        configured_path = path
        if configured_path is None:
            configured_path = os.environ.get("INVOICE_DRAFT_DB")
        if configured_path is None or not str(configured_path).strip():
            configured_path = Path(__file__).with_name("data") / "invoice-drafts.sqlite3"

        self.path = Path(configured_path).expanduser().resolve()
        self._initialized = False
        self._initialize_lock = threading.Lock()

    def _initialize(self) -> None:
        if self._initialized:
            return

        with self._initialize_lock:
            if self._initialized:
                return

            self.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            connection = sqlite3.connect(self.path, timeout=10)
            try:
                with connection:
                    connection.execute("PRAGMA journal_mode=WAL")
                    connection.execute(
                        """
                        CREATE TABLE IF NOT EXISTS invoice_drafts (
                            browser_id_hash TEXT PRIMARY KEY,
                            payload TEXT NOT NULL,
                            updated_at REAL NOT NULL
                        )
                        """
                    )
            finally:
                connection.close()

            self.path.chmod(0o600)
            self._initialized = True

    def load(self, browser_id_hash: str) -> InvoiceDraft | None:
        self._initialize()
        connection = sqlite3.connect(self.path, timeout=10)
        connection.row_factory = sqlite3.Row
        try:
            with connection:
                self._delete_expired(connection)
                row = connection.execute(
                    """
                    SELECT payload
                    FROM invoice_drafts
                    WHERE browser_id_hash = ?
                    """,
                    (browser_id_hash,),
                ).fetchone()
                if row is None:
                    return None
                connection.execute(
                    """
                    UPDATE invoice_drafts
                    SET updated_at = ?
                    WHERE browser_id_hash = ?
                    """,
                    (time.time(), browser_id_hash),
                )
                return InvoiceDraft.model_validate_json(row["payload"])
        finally:
            connection.close()

    def save(self, browser_id_hash: str, draft: InvoiceDraft) -> None:
        self._initialize()
        connection = sqlite3.connect(self.path, timeout=10)
        try:
            with connection:
                self._delete_expired(connection)
                connection.execute(
                    """
                    INSERT INTO invoice_drafts (browser_id_hash, payload, updated_at)
                    VALUES (?, ?, ?)
                    ON CONFLICT(browser_id_hash) DO UPDATE SET
                        payload = excluded.payload,
                        updated_at = excluded.updated_at
                    """,
                    (browser_id_hash, draft.model_dump_json(), time.time()),
                )
        finally:
            connection.close()

    @staticmethod
    def _delete_expired(connection: sqlite3.Connection) -> None:
        connection.execute(
            "DELETE FROM invoice_drafts WHERE updated_at < ?",
            (time.time() - _RETENTION_SECONDS,),
        )
