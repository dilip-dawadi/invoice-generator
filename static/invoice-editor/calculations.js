(() => {
  const modules = (window.InvoiceEditorModules ??= {});

  modules.calculateAdjustments = ({
    subtotalCents,
    discountEnabled,
    discountValue,
    discountType,
    discountStepMismatch,
    taxEnabled,
    taxRate,
    taxStepMismatch,
  }) => {
    let discountCents = 0;
    let discountErrorMessage = "";

    if (discountEnabled) {
      if (
        !Number.isFinite(discountValue) ||
        discountValue < 0 ||
        discountStepMismatch
      ) {
        discountErrorMessage = "Enter a valid discount.";
      } else if (discountType === "percent" && discountValue > 100) {
        discountErrorMessage = "A percentage discount must be 100% or less.";
      } else {
        discountCents =
          discountType === "percent"
            ? Math.round(
                (subtotalCents * Math.round(discountValue * 100)) / 10000,
              )
            : Math.round(discountValue * 100);
        if (
          !Number.isSafeInteger(discountCents) ||
          discountCents > subtotalCents
        ) {
          discountErrorMessage =
            "A fixed discount cannot exceed the subtotal.";
        }
      }
    }

    let taxCents = 0;
    let taxErrorMessage = "";
    if (taxEnabled) {
      if (
        !Number.isFinite(taxRate) ||
        taxRate < 0 ||
        taxRate > 100 ||
        taxStepMismatch
      ) {
        taxErrorMessage = "Enter a tax rate from 0% to 100%.";
      } else {
        taxCents = Math.round(
          ((subtotalCents - discountCents) * Math.round(taxRate * 100)) / 10000,
        );
      }
    }

    const totalCents = subtotalCents - discountCents + taxCents;
    const errorMessage = discountErrorMessage || taxErrorMessage;

    return {
      discountCents,
      discountErrorMessage,
      discountPercent: Number.isFinite(discountValue)
        ? Number(discountValue.toFixed(2))
        : 0,
      errorMessage,
      isValid: Number.isSafeInteger(totalCents) && !errorMessage,
      taxCents,
      taxErrorMessage,
      taxPercent: Number.isFinite(taxRate) ? Number(taxRate.toFixed(2)) : 0,
      totalCents,
    };
  };
})();
