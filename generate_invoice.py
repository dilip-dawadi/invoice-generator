"""Generate a generic invoice, estimate, or receipt PDF.

Edit DOCUMENT_TYPE, DOCUMENT, and LINE_ITEMS below, then run:
    python3 generate_invoice.py

Requires ReportLab: python3 -m pip install reportlab
"""

from __future__ import annotations

import math
import base64
import binascii
from decimal import Decimal, ROUND_HALF_UP
from io import BytesIO
from pathlib import Path
from typing import Any, Mapping, Optional, Sequence
from xml.sax.saxutils import escape

from PIL import Image as PillowImage
from reportlab.lib import colors
from reportlab.lib.colors import HexColor, black
from reportlab.lib.enums import TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import (
    HRFlowable,
    Image as ReportLabImage,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)


# Choose "invoice" or "receipt".
DOCUMENT_TYPE = "invoice"

# Fill in the details for the document you are creating.
DOCUMENT = {
    "business_name": "",
    "from_name": "",
    "bill_to": "",
    "reference": "",
    "date": "",
    "location": "",
    "payment_type": "",
    "currency": "CAD",
    "payment_method": "",
    "thank_you": "Thank you for your business.",
    "signature": "",
}

LINE_ITEMS = [
    {"description": "", "amount": 0.00},
]

OUTPUT_PATH = Path(__file__).with_name(f"{DOCUMENT_TYPE.title()}_Template.pdf")


def build_document(
    document_type: str,
    document: Mapping[str, str],
    line_items: Sequence[Mapping[str, Any]],
    output_path: Optional[Path] = None,
) -> Optional[bytes]:
    if document_type not in {"invoice", "estimate", "receipt"}:
        raise ValueError("document_type must be 'invoice', 'estimate', or 'receipt'.")
    if not line_items:
        raise ValueError("At least one line item is required.")

    buffer = BytesIO() if output_path is None else None
    target = buffer if buffer is not None else str(output_path)
    doc = SimpleDocTemplate(
        target,
        pagesize=letter,
        rightMargin=0.78 * inch,
        leftMargin=0.78 * inch,
        topMargin=0.72 * inch,
        bottomMargin=0.72 * inch,
    )

    styles = getSampleStyleSheet()
    styles.add(
        ParagraphStyle(
            name="BWTitle",
            fontName="Times-Bold",
            fontSize=27,
            leading=31,
            textColor=black,
            alignment=TA_LEFT,
            spaceAfter=2,
        )
    )
    styles.add(
        ParagraphStyle(
            name="BWMeta",
            fontName="Helvetica",
            fontSize=9,
            leading=13,
            textColor=HexColor("#444444"),
        )
    )
    styles.add(
        ParagraphStyle(
            name="BWBody",
            fontName="Helvetica",
            fontSize=10,
            leading=15,
            textColor=black,
        )
    )
    styles.add(
        ParagraphStyle(
            name="BWLabel",
            fontName="Helvetica-Bold",
            fontSize=8,
            leading=11,
            textColor=HexColor("#555555"),
        )
    )
    styles.add(
        ParagraphStyle(
            name="BWTableHead",
            fontName="Helvetica-Bold",
            fontSize=9,
            leading=12,
            textColor=colors.white,
        )
    )
    styles.add(
        ParagraphStyle(
            name="BWTableBody",
            fontName="Helvetica",
            fontSize=9.5,
            leading=15,
            textColor=black,
        )
    )
    styles.add(
        ParagraphStyle(
            name="BWAmount",
            fontName="Helvetica-Bold",
            fontSize=9.5,
            leading=13,
            alignment=TA_RIGHT,
            textColor=black,
        )
    )
    styles.add(
        ParagraphStyle(
            name="BWCurrency",
            fontName="Helvetica-Bold",
            fontSize=8,
            leading=12,
            alignment=TA_RIGHT,
            textColor=HexColor("#555555"),
        )
    )
    styles.add(
        ParagraphStyle(
            name="BWTotalLabel",
            fontName="Helvetica-Bold",
            fontSize=10,
            leading=14,
            textColor=black,
        )
    )
    styles.add(
        ParagraphStyle(
            name="BWTotalValue",
            fontName="Helvetica-Bold",
            fontSize=12,
            leading=15,
            alignment=TA_RIGHT,
            textColor=black,
        )
    )

    is_receipt = document_type == "receipt"
    is_estimate = document_type == "estimate"
    currency = document["currency"]
    line_item_amounts = [float(item["amount"]) for item in line_items]
    if any(
        not math.isfinite(amount)
        or amount < 0
        or not math.isfinite(amount * 100)
        or amount * 100 >= 2**53
        for amount in line_item_amounts
    ):
        raise ValueError("Line item amounts must be finite and non-negative.")
    line_item_cents = [
        int(
            (Decimal(str(amount)) * 100).quantize(
                Decimal("1"), rounding=ROUND_HALF_UP
            )
        )
        for amount in line_item_amounts
    ]
    if any(not 0 <= amount_cents < 2**53 for amount_cents in line_item_cents):
        raise ValueError("Line item amount exceeds the supported range.")
    subtotal_cents = sum(line_item_cents)
    if not 0 <= subtotal_cents < 2**53:
        raise ValueError("Invoice subtotal exceeds the supported range.")

    discount_enabled = bool(document.get("discount_enabled", False))
    discount_type = document.get("discount_type", "percent")
    discount_value = float(document.get("discount_value", 0) or 0)
    discount_cents = 0
    if discount_enabled:
        if not math.isfinite(discount_value) or discount_value < 0:
            raise ValueError("Discount must be a finite non-negative value.")
        if discount_type == "percent":
            if discount_value > 100:
                raise ValueError("Percentage discounts cannot exceed 100%.")
            discount_cents = int(
                (
                    Decimal(subtotal_cents)
                    * Decimal(str(discount_value))
                    / Decimal("100")
                ).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
            )
        elif discount_type == "fixed":
            discount_cents = int(
                (Decimal(str(discount_value)) * 100).quantize(
                    Decimal("1"), rounding=ROUND_HALF_UP
                )
            )
            if discount_cents > subtotal_cents:
                raise ValueError("Fixed discounts cannot exceed the subtotal.")
        else:
            raise ValueError("discount_type must be 'percent' or 'fixed'.")

    tax_enabled = bool(document.get("tax_enabled", False))
    tax_rate = float(document.get("tax_rate", 0) or 0)
    if not math.isfinite(tax_rate) or not 0 <= tax_rate <= 100:
        raise ValueError("Tax rate must be between 0% and 100%.")
    tax_cents = (
        int(
            (
                Decimal(subtotal_cents - discount_cents)
                * Decimal(str(tax_rate))
                / Decimal("100")
            ).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
        )
        if tax_enabled
        else 0
    )
    total_cents = subtotal_cents - discount_cents + tax_cents
    if not 0 <= total_cents < 2**53:
        raise ValueError("Invoice total exceeds the supported range.")

    def amount_cells(
        amount: float,
        width: float,
        total: bool = False,
        negative: bool = False,
    ) -> Table:
        currency_width = 30 if total else 25
        amount_style = styles["BWTotalValue"] if total else styles["BWAmount"]
        amount_text = f"{amount:,.2f}"
        if negative:
            amount_text = f"-{amount_text}"
        return Table(
            [
                [
                    Paragraph(amount_text, amount_style),
                    Paragraph(currency, styles["BWCurrency"]),
                ]
            ],
            colWidths=[width - currency_width, currency_width],
            style=TableStyle(
                [
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 0),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                    ("TOPPADDING", (0, 0), (-1, -1), 0),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
                ]
            ),
        )

    title = "RECEIPT" if is_receipt else "ESTIMATE" if is_estimate else "INVOICE"
    from_label = "RECEIVED BY" if is_receipt else "FROM"
    bill_to_label = "RECEIVED FROM" if is_receipt else "BILL TO"
    reference_label = "REFERENCE" if is_receipt else "PROJECT / REFERENCE"
    date_label = (
        "DATE RECEIVED"
        if is_receipt
        else "DATE PREPARED"
        if is_estimate
        else "DATE ISSUED"
    )
    total_label = (
        "TOTAL PAID"
        if is_receipt
        else "ESTIMATED TOTAL"
        if is_estimate
        else "TOTAL AMOUNT DUE"
    )
    business_meta = escape(str(document.get("business_name", "")))
    tax_id = str(document.get("tax_id", "") or "").strip() if tax_enabled else ""
    if tax_id:
        business_meta += f"<br/>Tax ID: {escape(tax_id)}"

    logo_data = str(document.get("business_logo_data", "") or "")
    title_flowable = Paragraph(title, styles["BWTitle"])
    if logo_data:
        encoded_image = decode_logo_data(logo_data)
        logo = ReportLabImage(
            BytesIO(encoded_image),
            width=1.45 * inch,
            height=0.68 * inch,
            kind="proportional",
        )
        heading = Table(
            [[title_flowable, logo]],
            colWidths=[5.15 * inch, 1.55 * inch],
            style=TableStyle(
                [
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("ALIGN", (1, 0), (1, 0), "RIGHT"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 0),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                    ("TOPPADDING", (0, 0), (-1, -1), 0),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
                ]
            ),
        )
    else:
        heading = title_flowable
    story = [
        heading,
        Paragraph(business_meta, styles["BWMeta"]),
        Spacer(1, 0.18 * inch),
        HRFlowable(width="100%", thickness=1.2, color=black),
        Spacer(1, 0.28 * inch),
    ]

    info = [
        [
            Paragraph(f"<b>{from_label}</b><br/>{escape(document['from_name'])}", styles["BWBody"]),
            Paragraph(f"<b>{bill_to_label}</b><br/>{escape(document['bill_to'])}", styles["BWBody"]),
        ],
        [
            Paragraph(f"<b>{reference_label}</b><br/>{escape(document['reference'])}", styles["BWBody"]),
            Paragraph(f"<b>{date_label}</b><br/>{escape(document['date'])}", styles["BWBody"]),
        ],
        [
            Paragraph(f"<b>LOCATION</b><br/>{escape(document['location'])}", styles["BWBody"]),
            Paragraph(f"<b>PAYMENT TYPE</b><br/>{escape(document['payment_type'])}", styles["BWBody"]),
        ],
    ]
    document_number = str(document.get("document_number", "") or "").strip()
    due_date = str(document.get("due_date", "") or "").strip()
    if is_receipt:
        due_date = ""
    if document_number or due_date:
        number_label = (
            "RECEIPT NUMBER"
            if is_receipt
            else "ESTIMATE NUMBER"
            if is_estimate
            else "INVOICE NUMBER"
        )
        info.append(
            [
                Paragraph(
                    f"<b>{number_label}</b><br/>{escape(document_number)}"
                    if document_number
                    else "",
                    styles["BWBody"],
                ),
                Paragraph(
                    f"<b>{'VALID UNTIL' if is_estimate else 'DUE DATE'}</b><br/>{escape(due_date)}"
                    if due_date
                    else "",
                    styles["BWBody"],
                ),
            ]
        )
    info_table = Table(
        info,
        colWidths=[3.35 * inch, 3.35 * inch],
        rowHeights=[0.52 * inch] * len(info),
    )
    info_table.setStyle(
        TableStyle(
            [
                ("BOX", (0, 0), (-1, -1), 0.7, black),
                ("INNERGRID", (0, 0), (-1, -1), 0.45, HexColor("#B8B8B8")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 12),
                ("RIGHTPADDING", (0, 0), (-1, -1), 12),
                ("TOPPADDING", (0, 0), (-1, -1), 8),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )
    story.extend(
        [
            info_table,
            Spacer(1, 0.38 * inch),
            Paragraph("SERVICES", styles["BWLabel"]),
            Spacer(1, 0.10 * inch),
        ]
    )

    items = [
        [
            Paragraph("DESCRIPTION", styles["BWTableHead"]),
            Paragraph(f"AMOUNT ({currency})", styles["BWTableHead"]),
        ],
    ]
    for item in line_items:
        items.append(
            [
                Paragraph(escape(item["description"]), styles["BWTableBody"]),
                amount_cells(item["amount"], 1.65 * inch - 24),
            ]
        )

    item_table = Table(
        items,
        colWidths=[5.05 * inch, 1.65 * inch],
        repeatRows=1,
    )
    item_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), black),
                ("BOX", (0, 0), (-1, -1), 0.8, black),
                ("INNERGRID", (0, 0), (-1, -1), 0.5, HexColor("#A8A8A8")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 12),
                ("RIGHTPADDING", (0, 0), (-1, -1), 12),
                ("TOPPADDING", (0, 0), (-1, -1), 12),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 12),
            ]
        )
    )
    story.extend([item_table, Spacer(1, 0.12 * inch)])

    total_rows = []
    if tax_enabled or discount_enabled:
        total_rows.append(
            [
                Paragraph("Subtotal", styles["BWLabel"]),
                amount_cells(subtotal_cents / 100, 2.05 * inch - 24),
            ]
        )
    if discount_enabled:
        discount_label = (
            f"Discount ({discount_value:g}%)"
            if discount_type == "percent"
            else "Discount"
        )
        total_rows.append(
            [
                Paragraph(escape(discount_label), styles["BWLabel"]),
                amount_cells(
                    discount_cents / 100,
                    2.05 * inch - 24,
                    negative=True,
                ),
            ]
        )
    if tax_enabled:
        tax_label = str(document.get("tax_label", "Tax") or "Tax").strip() or "Tax"
        total_rows.append(
            [
                Paragraph(
                    f"{escape(tax_label)} ({tax_rate:g}%)",
                    styles["BWLabel"],
                ),
                amount_cells(tax_cents / 100, 2.05 * inch - 24),
            ]
        )
    total_rows.append(
        [
            Paragraph(total_label, styles["BWTotalLabel"]),
            amount_cells(total_cents / 100, 2.05 * inch - 24, total=True),
        ]
    )
    total = Table(total_rows, colWidths=[4.65 * inch, 2.05 * inch])
    total.setStyle(
        TableStyle(
            [
                ("LINEABOVE", (0, 0), (-1, 0), 1.2, black),
                ("LINEBELOW", (0, 0), (-1, 0), 1.2, black),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 12),
                ("RIGHTPADDING", (0, 0), (-1, -1), 12),
                ("TOPPADDING", (0, 0), (-1, -1), 13),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 13),
            ]
        )
    )
    story.extend(
        [
            total,
            Spacer(1, 0.38 * inch),
            Paragraph("PAYMENT DETAILS", styles["BWLabel"]),
            Spacer(1, 0.07 * inch),
            Paragraph(f"Payment method: {escape(document['payment_method'])}", styles["BWBody"]),
        ]
    )
    story.extend(
        [
            Spacer(1, 0.28 * inch),
            HRFlowable(width="100%", thickness=0.6, color=HexColor("#777777")),
            Spacer(1, 0.18 * inch),
            Paragraph(escape(document["thank_you"]), styles["BWBody"]),
            Spacer(1, 0.42 * inch),
            Paragraph(f"Signed: {escape(document['signature'])}", styles["BWBody"]),
        ]
    )
    doc.build(story)
    if buffer is not None:
        return buffer.getvalue()

    print(f"Generated {output_path}")
    return None


def decode_logo_data(data_url: str) -> bytes:
    try:
        header, encoded = data_url.split(",", 1)
        if header not in {"data:image/jpeg;base64", "data:image/png;base64"}:
            raise ValueError("The logo must be a PNG or JPEG data URL.")
        image_bytes = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error) as error:
        raise ValueError("The uploaded logo is not a valid PNG or JPEG image.") from error

    if len(image_bytes) > 135_000:
        raise ValueError("The uploaded logo exceeds the supported size.")
    try:
        with PillowImage.open(BytesIO(image_bytes)) as image:
            if (
                image.format not in {"JPEG", "PNG"}
                or image.width > 4096
                or image.height > 4096
                or image.width * image.height > 16_000_000
            ):
                raise ValueError("The uploaded logo has unsupported dimensions or format.")
            image.verify()
        with PillowImage.open(BytesIO(image_bytes)) as image:
            converted = image.convert("RGBA")
            output = BytesIO()
            converted.save(output, format="PNG")
            return output.getvalue()
    except (
        OSError,
        ValueError,
        PillowImage.DecompressionBombError,
    ) as error:
        raise ValueError("The uploaded logo is not a valid PNG or JPEG image.") from error


if __name__ == "__main__":
    build_document(DOCUMENT_TYPE, DOCUMENT, LINE_ITEMS, OUTPUT_PATH)
