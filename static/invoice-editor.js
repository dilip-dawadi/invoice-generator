const lineItems = document.getElementById("line-items");
const lineItemTemplate = document.getElementById("line-item-template");
const addItemButton = document.getElementById("add-item");
const totalAmount = document.getElementById("total-amount");
const subtotalAmount = document.getElementById("subtotal-amount");
const discountTotalAmount = document.getElementById("discount-amount");
const taxTotalAmount = document.getElementById("tax-total-amount");
const adjustmentError = document.getElementById("adjustment-error");
const toolbarHint = document.getElementById("toolbar-hint");
const previewButton = document.getElementById("preview-invoice");
const backToEditButton = document.getElementById("back-to-edit");
const downloadPdfButton = document.getElementById("download-pdf");
const printButton = document.getElementById("print-invoice");
const documentType = document.getElementById("document-type");
const currency = document.getElementById("currency");
const documentTitle = document.getElementById("document-title");
const totalLabel = document.getElementById("total-label");
const totalTable = totalLabel.closest("table");
const servicesTable = document.getElementById("services-table");
const mobileEditQuery = window.matchMedia("(max-width: 779px)");
const invoiceEditorModules = window.InvoiceEditorModules;
let invoiceFeatures;
let editableFields;
let closeCustomSelects;
let currencyFormatter;

function addLineItem(description = "", amount = "0.00", kind = "service") {
  const row = lineItemTemplate.content.firstElementChild.cloneNode(true);
  const amountInput = row.querySelector(".amount");
  row.dataset.kind = kind;
  row.querySelector(".item-description").textContent = description;
  amountInput.defaultValue = amount;
  amountInput.value = amount;
  lineItems.append(row);
  editableFields.configure();
  updateTotal();
  return row;
}

function isBlankLineItem(description, amount) {
  return description.trim() === "" && amount === 0;
}

function formatCurrencyCents(cents) {
  return currencyFormatter.format(cents / 100);
}

function updateTotal() {
  let subtotalCents = 0;
  let isValid = true;
  const hasDescribedItem = Array.from(lineItems.rows).some((row) =>
    row.querySelector(".item-description").innerText.trim(),
  );

  for (const row of lineItems.rows) {
    const amountInput = row.querySelector(".amount");
    const amount = amountInput.valueAsNumber;
    const description = row.querySelector(".item-description").innerText.trim();
    const lineCents = Math.round(amount * 100);
    const valid =
      Number.isFinite(amount) && amount >= 0 && Number.isSafeInteger(lineCents);

    row.classList.toggle(
      "empty-line-item",
      hasDescribedItem && isBlankLineItem(description, amount),
    );
    amountInput.setAttribute(
      "aria-invalid",
      String(!Number.isFinite(amount) || amount < 0),
    );
    row.querySelector(".mobile-amount-text").textContent = valid
      ? (lineCents / 100).toFixed(2)
      : amountInput.value || "--";

    if (!valid || !Number.isSafeInteger(subtotalCents + lineCents)) {
      row.querySelector(".line-total").textContent = "--";
      isValid = false;
      continue;
    }

    row.querySelector(".line-total").textContent =
      formatCurrencyCents(lineCents);
    subtotalCents += lineCents;
  }

  const adjustments = invoiceFeatures.getAdjustments();
  const totals = invoiceEditorModules.calculateAdjustments({
    subtotalCents,
    ...adjustments,
  });
  isValid = isValid && totals.isValid;

  const hasAdjustments =
    adjustments.taxEnabled || adjustments.discountEnabled;
  document.getElementById("subtotal-row").hidden = !hasAdjustments;
  document.getElementById("discount-row").hidden = !adjustments.discountEnabled;
  document.getElementById("tax-row").hidden = !adjustments.taxEnabled;
  subtotalAmount.textContent = isValid
    ? formatCurrencyCents(subtotalCents)
    : "--";
  document.getElementById("discount-label").textContent =
    adjustments.discountType === "percent"
      ? `Discount (${totals.discountPercent}%)`
      : "Discount";
  discountTotalAmount.textContent = isValid
    ? `-${formatCurrencyCents(totals.discountCents)}`
    : "--";
  document.getElementById("tax-total-label").textContent =
    `${adjustments.taxLabel} (${totals.taxPercent}%)`;
  taxTotalAmount.textContent = isValid
    ? formatCurrencyCents(totals.taxCents)
    : "--";
  adjustmentError.hidden = !totals.errorMessage;
  adjustmentError.textContent = totals.errorMessage;
  invoiceFeatures.setValidationErrors(
    totals.discountErrorMessage,
    totals.taxErrorMessage,
  );
  invoiceFeatures.syncTaxIdDisplay();
  totalAmount.textContent = isValid
    ? formatCurrencyCents(totals.totalCents)
    : "--";
}

function updateDocumentType() {
  const isReceipt = documentType.value === "receipt";
  const isEstimate = documentType.value === "estimate";
  const label = isReceipt ? "receipt" : isEstimate ? "estimate" : "invoice";

  documentTitle.textContent = label.toUpperCase();
  document.getElementById("from-label").textContent = isReceipt
    ? "RECEIVED BY"
    : "FROM";
  document.getElementById("to-label").textContent = isReceipt
    ? "RECEIVED FROM"
    : "BILL TO";
  document.getElementById("reference-label").textContent = isReceipt
    ? "REFERENCE"
    : "PROJECT / REFERENCE";
  document.getElementById("date-label").textContent = isReceipt
    ? "DATE RECEIVED"
    : isEstimate
      ? "DATE PREPARED"
      : "DATE ISSUED";
  totalLabel.textContent = isReceipt
    ? "TOTAL PAID"
    : isEstimate
      ? "ESTIMATED TOTAL"
      : "TOTAL AMOUNT DUE";
  totalTable.setAttribute(
    "aria-label",
    isReceipt
      ? "Receipt total paid"
      : isEstimate
        ? "Estimate total"
        : "Invoice total amount due",
  );
  servicesTable.setAttribute("aria-label", `${label} services`);
  previewButton.textContent = `Preview ${label}`;
  invoiceFeatures.updateOptionalFields();
  updateTotal();
  updateToolbarHint();
}

function updateCurrency() {
  const currencyCode = currency.value;
  currencyFormatter = new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: currencyCode,
    currencyDisplay: "narrowSymbol",
  });
  document.getElementById("currency-label").textContent = currencyCode;
  document.getElementById("total-currency").textContent = currencyCode;
  invoiceFeatures.updateDiscountValueLabel();
  document.querySelectorAll(".amount").forEach((input) => {
    input.setAttribute("aria-label", `Amount in ${currencyCode}`);
    input
      .closest("td")
      .querySelector(".mobile-amount-editable")
      .setAttribute("aria-label", `Edit amount in ${currencyCode}`);
  });
  updateTotal();
}

function getEditableText(id) {
  return document.getElementById(id).innerText;
}

function readDraft() {
  return {
    document_type: documentType.value,
    business_name: getEditableText("business-name"),
    from_name: getEditableText("from-value"),
    bill_to: getEditableText("to-value"),
    reference: getEditableText("reference-value"),
    date: getEditableText("date-value"),
    document_number: getEditableText("document-number-value"),
    due_date: getEditableText("due-date-value"),
    location: getEditableText("location-value"),
    payment_type: getEditableText("payment-type-value"),
    currency: currency.value,
    payment_method: getEditableText("payment-method"),
    business_logo_data: document.getElementById("business-logo-data").value,
    tax_enabled: invoiceFeatures.isEnabled("taxes"),
    tax_label: document.getElementById("tax-label").value,
    tax_id: document.getElementById("tax-id").value,
    tax_rate: document.getElementById("tax-rate").value,
    discount_enabled: invoiceFeatures.isEnabled("discounts-deposits"),
    discount_type: document.getElementById("discount-type").value,
    discount_value: document.getElementById("discount-value").value,
    due_date_enabled: invoiceFeatures.isEnabled("due-dates-fees"),
    invoice_number_enabled: invoiceFeatures.isEnabled("invoice-number"),
    branding_enabled: invoiceFeatures.isEnabled("branding"),
    shipping_expenses_enabled: invoiceFeatures.isEnabled("shipping-expenses"),
    estimates_enabled: invoiceFeatures.isEnabled("estimates"),
    thank_you: getEditableText("thank-you"),
    signature: getEditableText("signature-value"),
    line_items: Array.from(lineItems.rows, (row) => ({
      description: row.querySelector(".item-description").innerText,
      amount: row.querySelector(".amount").value,
      kind:
        row.dataset.kind === "shipping-expense" ? "shipping-expense" : "service",
    })),
  };
}

function setSelectWidgetValue(inputId, value) {
  const input = document.getElementById(inputId);
  const widget = input.closest("[data-select-widget]");
  const options = Array.from(widget.querySelectorAll(".select-option"));
  const selected = options.find((option) => option.dataset.value === value);
  if (!selected) {
    throw new Error(`Saved value for ${inputId} is not available.`);
  }

  input.value = value;
  widget.querySelector(".select-trigger span").textContent =
    selected.textContent.trim();
  options.forEach((option) => {
    option.setAttribute("aria-selected", String(option === selected));
  });
  widget.querySelector(".select-menu").hidden = true;
  widget
    .querySelector(".select-trigger")
    .setAttribute("aria-expanded", "false");
}

function restoreDraft(draft) {
  setSelectWidgetValue("document-type", draft.document_type);
  setSelectWidgetValue("currency", draft.currency);
  setSelectWidgetValue("discount-type", draft.discount_type);

  for (const [id, value] of [
    ["business-name", draft.business_name],
    ["from-value", draft.from_name],
    ["to-value", draft.bill_to],
    ["reference-value", draft.reference],
    ["date-value", draft.date],
    ["document-number-value", draft.document_number],
    ["due-date-value", draft.due_date],
    ["location-value", draft.location],
    ["payment-type-value", draft.payment_type],
    ["payment-method", draft.payment_method],
    ["thank-you", draft.thank_you],
    ["signature-value", draft.signature],
  ]) {
    document.getElementById(id).textContent = value;
  }

  document.getElementById("tax-label").value = draft.tax_label;
  document.getElementById("tax-id").value = draft.tax_id;
  document.getElementById("tax-rate").value = draft.tax_rate;
  document.getElementById("discount-value").value = draft.discount_value;
  const logoData = draft.business_logo_data;
  document.getElementById("business-logo-data").value = logoData;
  const businessLogo = document.getElementById("business-logo");
  if (logoData) {
    businessLogo.src = logoData;
  } else {
    businessLogo.removeAttribute("src");
  }
  businessLogo.hidden = !logoData;
  document.getElementById("remove-business-logo").hidden = !logoData;
  lineItems.replaceChildren();
  const legacyShippingRows =
    draft.shipping_expenses_enabled &&
    !draft.line_items.some((item) => item.kind === "shipping-expense");
  draft.line_items.forEach((item) => {
    const isLegacyShippingRow =
      legacyShippingRows &&
      item.description.trim().toLowerCase() === "shipping / expense";
    addLineItem(
      item.description,
      item.amount,
      item.kind === "shipping-expense" || isLegacyShippingRow
        ? "shipping-expense"
        : "service",
    );
  });
  const enabledFeatures = {
    taxes: draft.tax_enabled,
    "discounts-deposits": draft.discount_enabled,
    "due-dates-fees": draft.due_date_enabled,
    "invoice-number": draft.invoice_number_enabled,
    branding: draft.branding_enabled,
    "shipping-expenses": draft.shipping_expenses_enabled,
    estimates: draft.estimates_enabled,
  };
  const featurePicker = document.getElementById("feature-picker");
  featurePicker.dataset.restoring = "true";
  try {
    Object.entries(enabledFeatures).forEach(([value, enabled]) => {
      const checkbox = featurePicker.querySelector(`input[value="${value}"]`);
      checkbox.checked = enabled;
      checkbox.dispatchEvent(new Event("change", { bubbles: true }));
    });
  } finally {
    delete featurePicker.dataset.restoring;
  }
  document.getElementById("feature-feedback").hidden = true;
  updateCurrency();
  updateDocumentType();
  editableFields.configure();
  updateTotal();
}

function updateToolbarHint() {
  const label =
    documentType.value === "receipt"
      ? "receipt"
      : documentType.value === "estimate"
        ? "estimate"
        : "invoice";
  if (document.body.classList.contains("preview")) {
    toolbarHint.textContent =
      window.location.protocol === "file:"
        ? `Review the ${label}, then print or save it.`
        : `Review the ${label}, then download or print it.`;
  } else {
    toolbarHint.textContent = `Edit your ${label}, then preview or export it.`;
  }
}

function setPreviewMode(isPreview) {
  if (isPreview && !adjustmentError.hidden) {
    toolbarHint.textContent =
      `Fix the adjustment before previewing: ${adjustmentError.textContent}`;
    return false;
  }
  if (isPreview) {
    closeCustomSelects();
  }
  document.body.classList.toggle("preview", isPreview);
  editableFields.configure(isPreview);
  previewButton.hidden = isPreview;
  backToEditButton.hidden = !isPreview;
  downloadPdfButton.hidden = !isPreview || window.location.protocol === "file:";
  printButton.hidden = !isPreview;
  updateToolbarHint();
  return true;
}

invoiceFeatures = invoiceEditorModules.initializeFeatures({
  documentType,
  updateTotal,
  addLineItem,
  getCurrency: () => currency.value,
});
editableFields = invoiceEditorModules.initializeEditableFields({
  lineItems,
  updateTotal,
  currency,
  mobileEditQuery,
});
closeCustomSelects = invoiceEditorModules.initializeSelectControls();
invoiceEditorModules.initializePdfExport({
  button: downloadPdfButton,
  toolbarHint,
  totalAmount,
  adjustmentError,
  lineItems,
  documentType,
  features: invoiceFeatures,
  isBlankLineItem,
});

documentType.addEventListener("change", updateDocumentType);
currency.addEventListener("change", updateCurrency);

previewButton.addEventListener("click", () => {
  if (!setPreviewMode(true)) {
    return;
  }
  backToEditButton.focus();
  window.scrollTo(0, 0);
});

backToEditButton.addEventListener("click", () => {
  setPreviewMode(false);
  previewButton.focus();
});

printButton.addEventListener("click", () => {
  window.print();
});

addItemButton.addEventListener("click", () => {
  const row = addLineItem();
  const description = row.querySelector(".item-description");
  if (mobileEditQuery.matches) {
    editableFields.openFieldEditor(description, {
      title: "Add service or item",
      label: "Description",
      helpText:
        "After adding the description, tap the amount to enter what was paid or is due.",
      saveLabel: "Add item",
      newLineItemRow: row,
    });
  } else {
    description.focus();
  }
});

lineItems.addEventListener("input", updateTotal);
lineItems.addEventListener("click", (event) => {
  if (event.target instanceof Element) {
    const amountTrigger = event.target.closest(".mobile-amount-editable");
    if (amountTrigger) {
      const amountInput = amountTrigger.closest("td").querySelector(".amount");
      editableFields.openAmountEditor(amountInput, amountTrigger);
      return;
    }

    const removeButton = event.target.closest(".remove-item");
    if (removeButton) {
      removeButton.closest("tr").remove();
      lineItems.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }
});

updateCurrency();
addLineItem();
updateDocumentType();
editableFields.configure();
invoiceEditorModules.initializeDraftPersistence({
  readDraft,
  restoreDraft,
});
