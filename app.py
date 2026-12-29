from pathlib import Path
from typing import Literal

from fastapi import FastAPI
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

from generate_invoice import build_document


EDITOR_PATH = Path(__file__).with_name("invoice-editor.html")
STATIC_PATH = Path(__file__).with_name("static")

app = FastAPI(title="Invoice and Receipt PDF Service")
app.mount("/static", StaticFiles(directory=STATIC_PATH), name="static")


class LineItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    description: str = Field(default="", max_length=2000)
    amount: float = Field(ge=0, allow_inf_nan=False)


class DocumentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    document_type: Literal["invoice", "receipt"]
    business_name: str = Field(default="", max_length=200)
    from_name: str = Field(default="", max_length=1000)
    bill_to: str = Field(default="", max_length=1000)
    reference: str = Field(default="", max_length=500)
    date: str = Field(default="", max_length=100)
    location: str = Field(default="", max_length=500)
    payment_type: str = Field(default="", max_length=500)
    currency: Literal["CAD", "USD", "EUR", "GBP", "AUD", "NZD", "INR", "NPR"] = "CAD"
    payment_method: str = Field(default="", max_length=1000)
    thank_you: str = Field(default="Thank you for your business.", max_length=500)
    signature: str = Field(default="", max_length=500)
    line_items: list[LineItem] = Field(min_length=1, max_length=50)


@app.get("/", include_in_schema=False)
def editor() -> FileResponse:
    return FileResponse(EDITOR_PATH, media_type="text/html")


@app.get("/healthz", include_in_schema=False)
def health() -> dict[str, str]:
    return {"status": "ok"}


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
