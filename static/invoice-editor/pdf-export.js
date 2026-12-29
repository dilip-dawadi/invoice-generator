(() => {
  const modules = (window.InvoiceEditorModules ??= {});

  modules.initializePdfExport = ({
    button,
    toolbarHint,
    totalAmount,
    adjustmentError,
    lineItems,
    documentType,
    features,
    isBlankLineItem,
  }) => {
    async function downloadPdf() {
      button.disabled = true;
      button.textContent = "Creating PDF...";
      try {
        if (!adjustmentError.hidden) {
          throw new Error(adjustmentError.textContent);
        }
        if (totalAmount.textContent === "--") {
          throw new Error("Complete all amounts before downloading the PDF.");
        }

        const pdfLineItems = Array.from(lineItems.rows, (row) => ({
          description: row.querySelector(".item-description").innerText.trim(),
          amount: row.querySelector(".amount").valueAsNumber,
        }));
        const hasDescribedItem = pdfLineItems.some((item) => item.description);
        const payload = {
          document_type: documentType.value,
          business_name: document
            .getElementById("business-name")
            .innerText.trim(),
          business_logo_data: document.getElementById("business-logo-data").value,
          from_name: document.getElementById("from-value").innerText.trim(),
          bill_to: document.getElementById("to-value").innerText.trim(),
          reference: document
            .getElementById("reference-value")
            .innerText.trim(),
          date: document.getElementById("date-value").innerText.trim(),
          location: document.getElementById("location-value").innerText.trim(),
          payment_type: document
            .getElementById("payment-type-value")
            .innerText.trim(),
          currency: document.getElementById("currency").value,
          payment_method: document
            .getElementById("payment-method")
            .innerText.trim(),
          ...features.getPayloadFields(),
          thank_you: document.getElementById("thank-you").innerText.trim(),
          signature: document
            .getElementById("signature-value")
            .innerText.trim(),
          line_items: hasDescribedItem
            ? pdfLineItems.filter(
                (item) => !isBlankLineItem(item.description, item.amount),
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
        button.disabled = false;
        button.textContent = "Download PDF";
      }
    }

    button.addEventListener("click", downloadPdf);
  };
})();
