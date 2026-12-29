(() => {
  const modules = (window.InvoiceEditorModules ??= {});

  modules.initializeFeatures = ({ documentType, updateTotal, getCurrency }) => {
    const featurePicker = document.getElementById("feature-picker");
    const featurePickerButton = document.getElementById("open-feature-picker");
    const featureCount = document.getElementById("feature-count");
    const featureSelectionStatus = document.getElementById(
      "feature-selection-status",
    );
    const featureFeedback = document.getElementById("feature-feedback");
    const taxControls = document.getElementById("tax-controls");
    const taxLabelInput = document.getElementById("tax-label");
    const taxIdInput = document.getElementById("tax-id");
    const taxRateInput = document.getElementById("tax-rate");
    const discountControls = document.getElementById("discount-controls");
    const discountTypeInput = document.getElementById("discount-type");
    const discountValueInput = document.getElementById("discount-value");
    const documentNumberCell = document.getElementById("document-number-cell");
    const documentNumberLabel = document.getElementById(
      "document-number-label",
    );
    const documentNumberValue = document.getElementById(
      "document-number-value",
    );
    const dueDateCell = document.getElementById("due-date-cell");
    const dueDateValue = document.getElementById("due-date-value");
    const invoiceExtraRow = document.getElementById("invoice-extra-row");
    const invoiceInfoTable = document.querySelector(".info");
    const taxIdDisplay = document.getElementById("tax-id-display");
    const taxIdDisplayValue = document.getElementById("tax-id-value");
    let generatedDocumentNumber = "";

    const availableFeatures = new Map([
      ["taxes", "Tax calculation"],
      ["discounts-deposits", "Discounts"],
      ["due-dates-fees", "Due date"],
      ["invoice-number", "Invoice number"],
    ]);

    function isEnabled(value) {
      return Boolean(
        featurePicker.querySelector(`input[value="${value}"]`)?.checked,
      );
    }

    function makeDocumentNumber() {
      const date = new Date();
      const prefix = documentType.value === "receipt" ? "REC" : "INV";
      const datePart = [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0"),
      ].join("");
      const suffix = (
        globalThis.crypto?.randomUUID
          ? globalThis.crypto.randomUUID().replaceAll("-", "").slice(0, 12)
          : Math.random().toString(36).slice(2, 14)
      ).toUpperCase();
      return `${prefix}-${datePart}-${suffix}`;
    }

    function defaultDueDate() {
      const date = new Date();
      date.setDate(date.getDate() + 30);
      return new Intl.DateTimeFormat("en-CA", {
        year: "numeric",
        month: "short",
        day: "numeric",
      }).format(date);
    }

    function updateInfoTableBorders() {
      const rows = Array.from(invoiceInfoTable.rows);
      const visibleRows = rows.filter((row) => !row.hidden);

      rows.forEach((row) => {
        row.classList.remove("info-table-bottom-row");
        Array.from(row.cells).forEach((cell) => {
          cell.classList.remove(
            "info-table-left-edge",
            "info-table-right-edge",
          );
        });
      });

      visibleRows.forEach((row, rowIndex) => {
        const visibleCells = Array.from(row.cells).filter(
          (cell) => !cell.hidden,
        );
        if (rowIndex === visibleRows.length - 1) {
          row.classList.add("info-table-bottom-row");
        }
        visibleCells.forEach((cell, cellIndex) => {
          if (cellIndex === 0) {
            cell.classList.add("info-table-left-edge");
          }
          if (cellIndex === visibleCells.length - 1) {
            cell.classList.add("info-table-right-edge");
          }
        });
      });
    }

    function updateOptionalFields() {
      const numberEnabled = isEnabled("invoice-number");
      const dueDateEnabled =
        isEnabled("due-dates-fees") && documentType.value !== "receipt";

      documentNumberLabel.textContent =
        documentType.value === "receipt" ? "RECEIPT NUMBER" : "INVOICE NUMBER";
      documentNumberValue.dataset.editLabel =
        documentType.value === "receipt" ? "Receipt number" : "Invoice number";
      documentNumberCell.hidden = !numberEnabled;
      dueDateCell.hidden = !dueDateEnabled;
      documentNumberCell.colSpan = numberEnabled && !dueDateEnabled ? 2 : 1;
      dueDateCell.colSpan = dueDateEnabled && !numberEnabled ? 2 : 1;
      invoiceExtraRow.hidden = !numberEnabled && !dueDateEnabled;
      updateInfoTableBorders();

      if (numberEnabled) {
        const prefix = documentType.value === "receipt" ? "REC-" : "INV-";
        const currentNumber = documentNumberValue.textContent.trim();
        if (
          !currentNumber ||
          (currentNumber === generatedDocumentNumber &&
            !currentNumber.startsWith(prefix))
        ) {
          generatedDocumentNumber = makeDocumentNumber();
          documentNumberValue.textContent = generatedDocumentNumber;
        }
      }

      if (dueDateEnabled && !dueDateValue.textContent.trim()) {
        dueDateValue.textContent = defaultDueDate();
      }
    }

    function updateDiscountValueLabel() {
      const isPercentage = discountTypeInput.value === "percent";
      document.getElementById("discount-value-label").textContent =
        isPercentage
          ? "Discount (%)"
          : `Discount (${getCurrency()})`;
    }

    function readDecimalInput(input) {
      const rawValue = input.value.trim();
      const value = /^(?:\d+\.?\d*|\.\d+)$/.test(rawValue)
        ? Number(rawValue)
        : Number.NaN;
      const scaledValue = value * 100;
      return {
        value,
        stepMismatch:
          Number.isFinite(value) &&
          Math.abs(scaledValue - Math.round(scaledValue)) > 1e-7,
      };
    }

    function getAdjustments() {
      const discount = readDecimalInput(discountValueInput);
      const tax = readDecimalInput(taxRateInput);
      return {
        discountEnabled: isEnabled("discounts-deposits"),
        discountType: discountTypeInput.value,
        discountValue: discount.value,
        discountStepMismatch: discount.stepMismatch,
        taxEnabled: isEnabled("taxes"),
        taxLabel: taxLabelInput.value.trim() || "Tax",
        taxRate: tax.value,
        taxStepMismatch: tax.stepMismatch,
      };
    }

    function getPayloadFields() {
      const adjustments = getAdjustments();
      return {
        due_date:
          isEnabled("due-dates-fees") && documentType.value === "invoice"
            ? dueDateValue.textContent.trim()
            : "",
        tax_enabled: adjustments.taxEnabled,
        tax_label: taxLabelInput.value.trim() || "Tax",
        tax_id: adjustments.taxEnabled ? taxIdInput.value.trim() : "",
        tax_rate: adjustments.taxEnabled ? adjustments.taxRate : 0,
        discount_enabled: adjustments.discountEnabled,
        discount_type: adjustments.discountType,
        discount_value: adjustments.discountEnabled
          ? adjustments.discountValue
          : 0,
        document_number: isEnabled("invoice-number")
          ? documentNumberValue.textContent.trim()
          : "",
      };
    }

    function syncTaxIdDisplay() {
      const taxId = taxIdInput.value.trim();
      taxIdDisplay.hidden = !isEnabled("taxes") || !taxId;
      taxIdDisplayValue.textContent = taxId;
    }

    function setValidationErrors(discountError, taxError) {
      discountValueInput.setAttribute(
        "aria-invalid",
        String(Boolean(discountError)),
      );
      taxRateInput.setAttribute("aria-invalid", String(Boolean(taxError)));
    }

    function restoreEnabledFeatures(featureStates) {
      Object.entries(featureStates).forEach(([value, enabled]) => {
        const checkbox = featurePicker.querySelector(
          `input[value="${value}"]`,
        );
        checkbox.checked = enabled;
      });
      taxControls.hidden = !isEnabled("taxes");
      discountControls.hidden = !isEnabled("discounts-deposits");
      featureFeedback.hidden = true;
      updateOptionalFields();
      syncTaxIdDisplay();
      updateSelectionCount();
    }

    function updateSelectionCount() {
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
      featureSelectionStatus.textContent = count
        ? `${count} ${count === 1 ? "feature" : "features"} enabled. ` +
          "Enabled features appear in the invoice preview and PDF."
        : "Enable one of the four available features to add it to your invoice.";
    }

    function initializeOptions() {
      featurePicker.querySelectorAll(".feature-option").forEach((option) => {
        const checkbox = option.querySelector('input[type="checkbox"]');
        const isAvailable = availableFeatures.has(checkbox.value);
        const badge = document.createElement("small");

        badge.className = `feature-option-badge${
          isAvailable ? " available" : ""
        }`;
        badge.textContent = isAvailable ? "Available now" : "Coming soon";
        option.querySelector("span").append(badge);
        option.classList.toggle("coming-soon", !isAvailable);
        checkbox.addEventListener("change", () => {
          const label = option.querySelector("strong").textContent;
          if (!isAvailable) {
            checkbox.checked = false;
            featureFeedback.textContent = `Coming soon: ${label}.`;
            featureFeedback.hidden = false;
            updateSelectionCount();
            return;
          }

          featureFeedback.hidden = false;
          if (checkbox.value === "taxes") {
            taxControls.hidden = !checkbox.checked;
          } else if (checkbox.value === "discounts-deposits") {
            discountControls.hidden = !checkbox.checked;
          } else {
            updateOptionalFields();
          }

          const setupLocation =
            checkbox.value === "invoice-number" ||
            checkbox.value === "due-dates-fees"
              ? "Use the new field in Invoice details."
              : "Configure it below the line items.";
          featureFeedback.textContent = checkbox.checked
            ? `${label} enabled. ${setupLocation}`
            : `${label} disabled.`;
          syncTaxIdDisplay();
          updateTotal();
          updateSelectionCount();
        });
      });
    }

    featurePickerButton.addEventListener("click", () => {
      featurePicker.showModal();
    });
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
    [taxLabelInput, taxIdInput, taxRateInput, discountValueInput].forEach(
      (input) =>
        input.addEventListener("input", () => {
          syncTaxIdDisplay();
          updateTotal();
        }),
    );
    [taxRateInput, discountValueInput].forEach((input) =>
      input.addEventListener("focus", () => input.select()),
    );
    discountTypeInput.addEventListener("change", () => {
      updateDiscountValueLabel();
      updateTotal();
    });

    initializeOptions();
    updateSelectionCount();
    updateOptionalFields();
    updateDiscountValueLabel();

    return {
      getAdjustments,
      getPayloadFields,
      isEnabled,
      restoreEnabledFeatures,
      setValidationErrors,
      syncTaxIdDisplay,
      updateDiscountValueLabel,
      updateOptionalFields,
    };
  };
})();
