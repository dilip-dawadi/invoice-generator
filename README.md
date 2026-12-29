# Invoice and Receipt Editor

Run the app with:

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m uvicorn app:app --reload
```

Drafts are saved by the server in SQLite at `data/invoice-drafts.sqlite3` by
default. Set `INVOICE_DRAFT_DB` to use another database-file path. Each browser
gets a separate draft, associated with a random HttpOnly cookie; invoice
contents are not stored in localStorage. The database directory is created
with restricted permissions, and drafts expire after a year without access.

The editor supports invoices, receipts, and estimates; optional tax, discounts,
due dates and numbering; business logos; and shipping/expense line items.
Enabling estimates also selects the Estimate / quote document type, which can
still be changed from the document-type menu.

Open the editor through the running app at `http://127.0.0.1:8000/`. Opening
`invoice-editor.html` directly as a file does not enable server-side saving.

The current Render configuration uses a Free web service, whose filesystem is
ephemeral. Drafts stored there do not survive restarts or redeploys. Configure
persistent storage and point `INVOICE_DRAFT_DB` to it before relying on hosted
draft persistence.
