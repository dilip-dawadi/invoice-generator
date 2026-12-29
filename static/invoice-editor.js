const lineItems = document.getElementById("line-items");
const lineItemTemplate = document.getElementById("line-item-template");
const addItemButton = document.getElementById("add-item");
const totalAmount = document.getElementById("total-amount");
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
const fieldEditor = document.getElementById("field-editor");
const fieldEditorInput = document.getElementById("field-editor-input");
const fieldEditorAmountInput =
  document.getElementById("field-editor-amount");
const fieldEditorLabel = document.getElementById("field-editor-label");
const fieldEditorTitle = document.getElementById("field-editor-title");
const fieldEditorHelp = document.getElementById("field-editor-help");
const fieldEditorSaveButton = document.getElementById("field-editor-save");
const featurePicker = document.getElementById("feature-picker");
const featurePickerButton = document.getElementById("open-feature-picker");
const featureCount = document.getElementById("feature-count");
const featureSelectionStatus = document.getElementById(
  "feature-selection-status",
);
const mobileEditQuery = window.matchMedia("(max-width: 779px)");
const originalEditableAttributes = new WeakMap();
let activeEditable = null;
let activeAmountInput = null;
let activeAmountTrigger = null;
let pendingNewLineItem = null;
let currencyFormatter;

function addLineItem(description = "", amount = "0.00") {
  const row = lineItemTemplate.content.firstElementChild.cloneNode(true);
  const amountInput = row.querySelector(".amount");
  row.querySelector(".item-description").textContent = description;
  amountInput.defaultValue = amount;
  amountInput.value = amount;
  lineItems.append(row);
  configureEditableFields();
  updateTotal();
  return row;
}

function isBlankLineItem(description, amount) {
  return description.trim() === "" && amount === 0;
}

function updateTotal() {
  let totalCents = 0;
  let isValid = true;
  const hasDescribedItem = Array.from(lineItems.rows).some((row) =>
    row.querySelector(".item-description").innerText.trim(),
  );

  for (const row of lineItems.rows) {
    const amountInput = row.querySelector(".amount");
    const amount = amountInput.valueAsNumber;
    const description = row
      .querySelector(".item-description")
      .innerText.trim();
    const lineCents = Math.round(amount * 100);
    const valid =
      Number.isFinite(amount) &&
      amount >= 0 &&
      Number.isSafeInteger(lineCents);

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

    if (!valid || !Number.isSafeInteger(totalCents + lineCents)) {
      row.querySelector(".line-total").textContent = "--";
      isValid = false;
      continue;
    }

    row.querySelector(".line-total").textContent =
      currencyFormatter.format(lineCents / 100);
    totalCents += lineCents;
  }

  totalAmount.textContent = isValid
    ? currencyFormatter.format(totalCents / 100)
    : "--";
}

function updateDocumentType() {
  const isReceipt = documentType.value === "receipt";
  const label = isReceipt ? "receipt" : "invoice";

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
    : "DATE ISSUED";
  totalLabel.textContent = isReceipt ? "TOTAL PAID" : "TOTAL AMOUNT DUE";
  totalTable.setAttribute(
    "aria-label",
    isReceipt ? "Receipt total paid" : "Invoice total amount due",
  );
  servicesTable.setAttribute("aria-label", `${label} services`);
  previewButton.textContent = `Preview ${label}`;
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
  document.querySelectorAll(".amount").forEach((input) => {
    input.setAttribute("aria-label", `Amount in ${currencyCode}`);
    input
      .closest("td")
      .querySelector(".mobile-amount-editable")
      .setAttribute("aria-label", `Edit amount in ${currencyCode}`);
  });
  updateTotal();
}

function updateToolbarHint() {
  const label = documentType.value === "receipt" ? "receipt" : "invoice";
  if (document.body.classList.contains("preview")) {
    toolbarHint.textContent =
      window.location.protocol === "file:"
        ? `Review the ${label}, then print or save it as a PDF in your browser.`
        : `Review the ${label}. Download sends details to the PDF service; Print / Save uses your browser.`;
  } else {
    toolbarHint.textContent = `Fill in your ${label} details, then preview it before printing or saving as a PDF.`;
  }
}

function configureEditableFields(
  isPreview = document.body.classList.contains("preview"),
) {
  const useDialog = mobileEditQuery.matches && !isPreview;

  document
    .querySelectorAll(
      ".invoice [contenteditable], .invoice .mobile-editable",
    )
    .forEach((element) => {
      if (!originalEditableAttributes.has(element)) {
        originalEditableAttributes.set(element, {
          role: element.getAttribute("role"),
          ariaMultiline: element.getAttribute("aria-multiline"),
          ariaLabel: element.getAttribute("aria-label"),
        });
      }

      element.setAttribute("contenteditable", String(!isPreview && !useDialog));
      element.classList.toggle("mobile-editable", useDialog);

      if (useDialog) {
        const label = element.dataset.editLabel || "this field";
        element.setAttribute("role", "button");
        element.setAttribute("tabindex", "0");
        element.setAttribute("aria-label", `Edit ${label}`);
        element.removeAttribute("aria-multiline");
      } else {
        const original = originalEditableAttributes.get(element);
        element.removeAttribute("tabindex");
        for (const [name, value] of [
          ["role", original.role],
          ["aria-multiline", original.ariaMultiline],
          ["aria-label", original.ariaLabel],
        ]) {
          if (value === null) {
            element.removeAttribute(name);
          } else {
            element.setAttribute(name, value);
          }
        }
      }
    });
}

function openFieldEditor(element, options = {}) {
  if (
    !mobileEditQuery.matches ||
    document.body.classList.contains("preview")
  ) {
    return;
  }

  activeEditable = element;
  activeAmountInput = null;
  activeAmountTrigger = null;
  pendingNewLineItem = options.newLineItemRow || null;
  fieldEditorInput.hidden = false;
  fieldEditorInput.disabled = false;
  fieldEditorAmountInput.hidden = true;
  fieldEditorAmountInput.disabled = true;
  fieldEditorAmountInput.required = false;
  const label = options.label || element.dataset.editLabel || "Text";
  fieldEditorLabel.textContent = label;
  fieldEditorLabel.htmlFor = fieldEditorInput.id;
  fieldEditorTitle.textContent =
    options.title || `Edit ${label.toLowerCase()}`;
  fieldEditorHelp.textContent = options.helpText || "";
  fieldEditorHelp.hidden = !options.helpText;
  fieldEditorSaveButton.textContent = options.saveLabel || "Save";
  fieldEditorInput.value = element.innerText;
  fieldEditorInput.placeholder = element.dataset.placeholder || "";
  fieldEditor.showModal();
  fieldEditorInput.focus();
}

function openAmountEditor(amountInput, trigger) {
  if (
    !mobileEditQuery.matches ||
    document.body.classList.contains("preview")
  ) {
    return;
  }

  activeEditable = null;
  activeAmountInput = amountInput;
  activeAmountTrigger = trigger;
  pendingNewLineItem = null;
  fieldEditorInput.hidden = true;
  fieldEditorInput.disabled = true;
  fieldEditorAmountInput.hidden = false;
  fieldEditorAmountInput.disabled = false;
  fieldEditorAmountInput.required = true;
  fieldEditorLabel.textContent = `Amount in ${currency.value}`;
  fieldEditorLabel.htmlFor = fieldEditorAmountInput.id;
  fieldEditorTitle.textContent = "Edit amount";
  fieldEditorHelp.hidden = true;
  fieldEditorAmountInput.setAttribute(
    "aria-label",
    `Amount in ${currency.value}`,
  );
  fieldEditorAmountInput.value = amountInput.value;
  fieldEditor.showModal();
  fieldEditorAmountInput.focus();
}

fieldEditor.addEventListener("close", () => {
  const focusTarget = activeEditable || activeAmountTrigger;
  if (pendingNewLineItem) {
    pendingNewLineItem.remove();
    pendingNewLineItem = null;
    updateTotal();
  }
  activeEditable = null;
  activeAmountInput = null;
  activeAmountTrigger = null;
  fieldEditorSaveButton.textContent = "Save";
  fieldEditorInput.disabled = false;
  fieldEditorAmountInput.hidden = true;
  fieldEditorAmountInput.disabled = true;
  fieldEditorAmountInput.required = false;
  if (
    focusTarget?.isConnected &&
    !document.body.classList.contains("preview")
  ) {
    focusTarget.focus();
  }
});

document
  .getElementById("field-editor-form")
  .addEventListener("submit", (event) => {
    event.preventDefault();
    if (activeAmountInput) {
      activeAmountInput.value = fieldEditorAmountInput.value;
      activeAmountInput.dispatchEvent(
        new Event("input", { bubbles: true }),
      );
    } else if (activeEditable) {
      activeEditable.textContent = fieldEditorInput.value;
      updateTotal();
    }
    pendingNewLineItem = null;
    fieldEditor.close();
  });

document
  .getElementById("field-editor-cancel")
  .addEventListener("click", () => fieldEditor.close());

document.addEventListener("click", (event) => {
  if (event.target instanceof Element) {
    const editable = event.target.closest(".mobile-editable");
    if (editable) {
      openFieldEditor(editable);
    }
  }
});

document.addEventListener("keydown", (event) => {
  if (
    (event.key === "Enter" || event.key === " ") &&
    event.target instanceof Element
  ) {
    const editable = event.target.closest(".mobile-editable");
    if (editable) {
      event.preventDefault();
      openFieldEditor(editable);
    }
  }
});

mobileEditQuery.addEventListener("change", () => configureEditableFields());

function initializeCustomSelects() {
  const widgets = Array.from(
    document.querySelectorAll("[data-select-widget]"),
  );

  function closeWidget(widget, restoreFocus = false) {
    const trigger = widget.querySelector(".select-trigger");
    const menu = widget.querySelector(".select-menu");
    menu.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    if (restoreFocus) {
      trigger.focus();
    }
  }

  function closeAllWidgets() {
    widgets.forEach((widget) => closeWidget(widget));
  }

  function openWidget(widget) {
    closeAllWidgets();
    const trigger = widget.querySelector(".select-trigger");
    const menu = widget.querySelector(".select-menu");
    menu.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    const selected = menu.querySelector('[aria-selected="true"]');
    (selected || menu.querySelector(".select-option")).focus();
  }

  widgets.forEach((widget) => {
    const input = widget.querySelector('input[type="hidden"]');
    const trigger = widget.querySelector(".select-trigger");
    const valueLabel = trigger.querySelector("span");
    const menu = widget.querySelector(".select-menu");
    const options = Array.from(menu.querySelectorAll(".select-option"));

    trigger.addEventListener("click", () => {
      if (trigger.getAttribute("aria-expanded") === "true") {
        closeWidget(widget);
      } else {
        openWidget(widget);
      }
    });

    trigger.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        openWidget(widget);
      }
    });

    options.forEach((option) => {
      option.addEventListener("click", () => {
        input.value = option.dataset.value;
        valueLabel.textContent = option.textContent.trim();
        options.forEach((item) => {
          item.setAttribute("aria-selected", String(item === option));
        });
        input.dispatchEvent(new Event("change", { bubbles: true }));
        closeWidget(widget, true);
      });
    });

    menu.addEventListener("keydown", (event) => {
      const currentIndex = options.indexOf(document.activeElement);
      let nextIndex;

      if (event.key === "ArrowDown") {
        nextIndex = (currentIndex + 1) % options.length;
      } else if (event.key === "ArrowUp") {
        nextIndex = (currentIndex - 1 + options.length) % options.length;
      } else if (event.key === "Home") {
        nextIndex = 0;
      } else if (event.key === "End") {
        nextIndex = options.length - 1;
      } else if (event.key === "Escape") {
        event.preventDefault();
        closeWidget(widget, true);
        return;
      } else if (event.key === "Tab") {
        closeWidget(widget);
        return;
      } else {
        return;
      }

      event.preventDefault();
      options[nextIndex].focus();
    });
  });

  document.addEventListener("click", (event) => {
    if (event.target instanceof Node) {
      widgets.forEach((widget) => {
        if (!widget.contains(event.target)) {
          closeWidget(widget);
        }
      });
    }
  });

  return closeAllWidgets;
}

const closeCustomSelects = initializeCustomSelects();

function updateFeatureSelectionCount() {
  const count = featurePicker.querySelectorAll(
    'input[type="checkbox"]:checked',
  ).length;

  featureCount.textContent = String(count);
  featurePickerButton.setAttribute(
    "aria-label",
    count === 0
      ? "Explore extra features"
      : `Explore extra features, ${count} selected`,
  );
  featureSelectionStatus.textContent =
    `${count} ${count === 1 ? "option" : "options"} selected. ` +
    "Your choices are only a preview and aren't saved.";
}

featurePickerButton.addEventListener("click", () => {
  featurePicker.showModal();
});
featurePicker
  .querySelectorAll('input[type="checkbox"]')
  .forEach((checkbox) =>
    checkbox.addEventListener("change", updateFeatureSelectionCount),
  );
updateFeatureSelectionCount();
document
  .getElementById("close-feature-picker")
  .addEventListener("click", () => featurePicker.close());
document
  .getElementById("done-feature-picker")
  .addEventListener("click", () => featurePicker.close());
featurePicker.addEventListener("click", (event) => {
  if (event.target === featurePicker) {
    featurePicker.close();
  }
});

function setPreviewMode(isPreview) {
  if (isPreview) {
    closeCustomSelects();
  }
  document.body.classList.toggle("preview", isPreview);
  configureEditableFields(isPreview);
  previewButton.hidden = isPreview;
  backToEditButton.hidden = !isPreview;
  downloadPdfButton.hidden =
    !isPreview || window.location.protocol === "file:";
  printButton.hidden = !isPreview;
  updateToolbarHint();
}

documentType.addEventListener("change", updateDocumentType);
currency.addEventListener("change", updateCurrency);

previewButton.addEventListener("click", () => {
  setPreviewMode(true);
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

async function downloadPdf() {
  downloadPdfButton.disabled = true;
  downloadPdfButton.textContent = "Creating PDF...";
  try {
    if (totalAmount.textContent === "--") {
      throw new Error("Complete all amounts before downloading the PDF.");
    }

    const pdfLineItems = Array.from(lineItems.rows, (row) => ({
      description: row
        .querySelector(".item-description")
        .innerText.trim(),
      amount: row.querySelector(".amount").valueAsNumber,
    }));
    const hasDescribedItem = pdfLineItems.some(
      (item) => item.description,
    );
    const payload = {
      document_type: documentType.value,
      business_name: document
        .getElementById("business-name")
        .innerText.trim(),
      from_name: document.getElementById("from-value").innerText.trim(),
      bill_to: document.getElementById("to-value").innerText.trim(),
      reference: document
        .getElementById("reference-value")
        .innerText.trim(),
      date: document.getElementById("date-value").innerText.trim(),
      location: document
        .getElementById("location-value")
        .innerText.trim(),
      payment_type: document
        .getElementById("payment-type-value")
        .innerText.trim(),
      currency: currency.value,
      payment_method: document
        .getElementById("payment-method")
        .innerText.trim(),
      thank_you: document.getElementById("thank-you").innerText.trim(),
      signature: document
        .getElementById("signature-value")
        .innerText.trim(),
      line_items: hasDescribedItem
        ? pdfLineItems.filter(
            (item) =>
              !isBlankLineItem(item.description, item.amount),
          )
        : pdfLineItems,
    };
    const response = await fetch("/api/pdf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      throw new Error(`PDF service returned ${response.status}.`);
    }

    const pdfUrl = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = pdfUrl;
    link.download = `${documentType.value}.pdf`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(pdfUrl), 1000);
  } catch (error) {
    toolbarHint.textContent =
      error instanceof Error
        ? `Could not create PDF: ${error.message}`
        : "Could not create PDF.";
  } finally {
    downloadPdfButton.disabled = false;
    downloadPdfButton.textContent = "Download PDF";
  }
}

downloadPdfButton.addEventListener("click", downloadPdf);

addItemButton.addEventListener("click", () => {
  const row = addLineItem();
  const description = row.querySelector(".item-description");
  if (mobileEditQuery.matches) {
    openFieldEditor(description, {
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
    const amountTrigger = event.target.closest(
      ".mobile-amount-editable",
    );
    if (amountTrigger) {
      const amountInput = amountTrigger
        .closest("td")
        .querySelector(".amount");
      openAmountEditor(amountInput, amountTrigger);
      return;
    }

    const removeButton = event.target.closest(".remove-item");
    if (removeButton) {
      removeButton.closest("tr").remove();
      updateTotal();
    }
  }
});

updateCurrency();
addLineItem();
updateDocumentType();
configureEditableFields();
