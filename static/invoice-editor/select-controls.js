(() => {
  const modules = (window.InvoiceEditorModules ??= {});

  modules.initializeSelectControls = () => {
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
      const visibleOptions = Array.from(menu.querySelectorAll(".select-option"))
        .filter((option) => !option.hidden);
      const selected = visibleOptions.find((option) =>
        option.matches('[aria-selected="true"]'),
      );
      (selected || visibleOptions[0]).focus();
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
        const visibleOptions = options.filter((option) => !option.hidden);
        const currentIndex = visibleOptions.indexOf(document.activeElement);
        let nextIndex;

        if (event.key === "ArrowDown") {
          nextIndex = (currentIndex + 1) % visibleOptions.length;
        } else if (event.key === "ArrowUp") {
          nextIndex =
            (currentIndex - 1 + visibleOptions.length) % visibleOptions.length;
        } else if (event.key === "Home") {
          nextIndex = 0;
        } else if (event.key === "End") {
          nextIndex = visibleOptions.length - 1;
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
        visibleOptions[nextIndex].focus();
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
  };
})();
