(() => {
  const modules = (window.InvoiceEditorModules ??= {});

  modules.initializeEditableFields = ({
    lineItems,
    updateTotal,
    currency,
    mobileEditQuery,
  }) => {
    const fieldEditor = document.getElementById("field-editor");
    const fieldEditorInput = document.getElementById("field-editor-input");
    const fieldEditorAmountInput = document.getElementById(
      "field-editor-amount",
    );
    const fieldEditorLabel = document.getElementById("field-editor-label");
    const fieldEditorTitle = document.getElementById("field-editor-title");
    const fieldEditorHelp = document.getElementById("field-editor-help");
    const fieldEditorSaveButton = document.getElementById("field-editor-save");
    const originalEditableAttributes = new WeakMap();
    let activeEditable = null;
    let activeAmountInput = null;
    let activeAmountTrigger = null;
    let pendingNewLineItem = null;

    function configure(isPreview = document.body.classList.contains("preview")) {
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

          element.setAttribute(
            "contenteditable",
            String(!isPreview && !useDialog),
          );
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
          activeEditable.dispatchEvent(new Event("input", { bubbles: true }));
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

    mobileEditQuery.addEventListener("change", () => configure());

    return { configure, openAmountEditor, openFieldEditor };
  };
})();
