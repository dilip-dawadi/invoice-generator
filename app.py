import hashlib
import os
import re
import secrets
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from draft_storage import DraftStore, InvoiceDraft
from generate_invoice import build_document, decode_logo_data


EDITOR_PATH = Path(__file__).with_name("invoice-editor.html")
FAVICON_PATH = Path(__file__).with_name("favicon.ico")
STATIC_PATH = Path(__file__).with_name("static")
DRAFT_COOKIE_NAME = "invoice_draft_id"
DRAFT_COOKIE_MAX_AGE = 365 * 24 * 60 * 60
_DRAFT_COOKIE_PATTERN = re.compile(r"^[A-Za-z0-9_-]{32,128}$")
draft_store = DraftStore()

app = FastAPI(title="Invoice and Receipt PDF Service")
app.mount("/static", StaticFiles(directory=STATIC_PATH), name="static")


class LineItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    description: str = Field(default="", max_length=2000)
    amount: float = Field(ge=0, allow_inf_nan=False)


class DocumentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    document_type: Literal["invoice", "estimate", "receipt"]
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
    business_logo_data: str = Field(default="", max_length=180000)
    tax_enabled: bool = False
    tax_label: str = Field(default="Tax", max_length=60)
    tax_id: str = Field(default="", max_length=100)
    tax_rate: float = Field(default=0, ge=0, le=100, allow_inf_nan=False)
    discount_enabled: bool = False
    discount_type: Literal["percent", "fixed"] = "percent"
    discount_value: float = Field(default=0, ge=0, allow_inf_nan=False)
    thank_you: str = Field(default="Thank you for your business.", max_length=500)
    signature: str = Field(default="", max_length=500)
    line_items: list[LineItem] = Field(min_length=1, max_length=50)

    @field_validator("business_logo_data")
    @classmethod
    def validate_business_logo_data(cls, value: str) -> str:
        if value:
            decode_logo_data(value)
        return value

    @model_validator(mode="after")
    def validate_discount(self) -> "DocumentRequest":
        if not self.discount_enabled:
            return self

        if self.discount_type == "percent" and self.discount_value > 100:
            raise ValueError("Percentage discounts cannot exceed 100%.")
        if self.discount_type == "fixed":
            subtotal_cents = sum(
                int(
                    (Decimal(str(item.amount)) * 100).quantize(
                        Decimal("1"), rounding=ROUND_HALF_UP
                    )
                )
                for item in self.line_items
            )
            discount_cents = int(
                (Decimal(str(self.discount_value)) * 100).quantize(
                    Decimal("1"), rounding=ROUND_HALF_UP
                )
            )
            if discount_cents > subtotal_cents:
                raise ValueError("Fixed discounts cannot exceed the subtotal.")
        return self


@app.get("/", include_in_schema=False)
def editor() -> FileResponse:
    return FileResponse(EDITOR_PATH, media_type="text/html")


@app.get("/favicon.ico", include_in_schema=False)
def favicon() -> FileResponse:
    return FileResponse(FAVICON_PATH, media_type="image/png")


@app.get("/healthz", include_in_schema=False)
def health() -> dict[str, str]:
    return {"status": "ok"}


def _browser_draft_id(request: Request) -> str:
    token = request.cookies.get(DRAFT_COOKIE_NAME, "")
    if _DRAFT_COOKIE_PATTERN.fullmatch(token):
        return token
    return secrets.token_urlsafe(32)


def _browser_id_hash(token: str) -> str:
    return hashlib.sha256(token.encode("ascii")).hexdigest()


def _draft_response(
    request: Request,
    token: str,
    content: dict[str, object],
) -> JSONResponse:
    response = JSONResponse(content, headers={"Cache-Control": "no-store"})
    response.set_cookie(
        DRAFT_COOKIE_NAME,
        token,
        max_age=DRAFT_COOKIE_MAX_AGE,
        path="/",
        secure=(
            request.url.scheme == "https"
            or os.environ.get("INVOICE_COOKIE_SECURE", "").lower()
            in {"1", "true", "yes"}
        ),
        httponly=True,
        samesite="lax",
    )
    return response


@app.get("/api/draft")
def load_draft(request: Request) -> JSONResponse:
    token = _browser_draft_id(request)
    draft = draft_store.load(_browser_id_hash(token))
    return _draft_response(
        request,
        token,
        {"draft": draft.model_dump(mode="json") if draft is not None else None},
    )


@app.put("/api/draft")
def save_draft(draft: InvoiceDraft, request: Request) -> JSONResponse:
    token = _browser_draft_id(request)
    draft_store.save(_browser_id_hash(token), draft)
    return _draft_response(request, token, {"saved": True})


@app.post("/api/pdf", response_class=Response)
def create_pdf(request: DocumentRequest) -> Response:
    document = request.model_dump(exclude={"document_type", "line_items"})
    line_items = [item.model_dump() for item in request.line_items]
    pdf = build_document(request.document_type, document, line_items)
    if pdf is None:
        raise RuntimeError("PDF generation did not return a document.")

    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{request.document_type}.pdf"',
            "Cache-Control": "no-store",
        },
    )
