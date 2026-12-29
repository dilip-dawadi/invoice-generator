(() => {
  const modules = (window.InvoiceEditorModules ??= {});

  modules.initializeDraftPersistence = ({ readDraft, restoreDraft }) => {
    const status = document.getElementById("draft-status");
    const retryButton = document.getElementById("draft-retry");
    const editor = document.querySelector(".invoice");
    const toolbarActions = document.querySelector(".toolbar-actions");
    const lineItems = document.getElementById("line-items");
    const addItemButton = document.getElementById("add-item");
    let state = "loading";
    let changedDuringLoad = false;
    let changeVersion = 0;
    let savedVersion = 0;
    let saveTimer;
    let saving = false;
    let saveAgain = false;
    let retryMode = "";

    function setBusy(busy) {
      editor.inert = busy;
      editor.setAttribute("aria-busy", String(busy));
      toolbarActions.inert = busy;
      toolbarActions.setAttribute("aria-busy", String(busy));
    }

    function setStatus(message, stateName = "", retryText = "") {
      status.textContent = message;
      if (stateName) {
        status.dataset.state = stateName;
      } else {
        status.removeAttribute("data-state");
      }
      retryButton.hidden = !retryText;
      retryButton.textContent = retryText || "Retry";
    }

    function scheduleSave(delay = 500) {
      if (state !== "ready") {
        return;
      }
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        saveTimer = undefined;
        void saveDraft();
      }, delay);
    }

    async function saveDraft() {
      if (state !== "ready" || changeVersion <= savedVersion) {
        return;
      }
      if (saving) {
        saveAgain = true;
        return;
      }

      saving = true;
      retryButton.hidden = true;
      setStatus("Saving...");
      try {
        do {
          saveAgain = false;
          const version = changeVersion;
          const response = await fetch("/api/draft", {
            method: "PUT",
            credentials: "same-origin",
            cache: "no-store",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(readDraft()),
          });
          if (!response.ok) {
            throw new Error(`Draft save failed with HTTP ${response.status}.`);
          }
          savedVersion = version;
          if (changeVersion !== version) {
            saveAgain = true;
          }
        } while (saveAgain);
        retryMode = "";
        setStatus("Saved on this browser.");
      } catch (error) {
        console.error("Could not save the invoice draft.", error);
        retryMode = "save";
        setStatus(
          "Draft not saved. Retry when the app is available.",
          "error",
          "Retry save",
        );
      } finally {
        saving = false;
        if (saveAgain) {
          saveAgain = false;
          scheduleSave(0);
        }
      }
    }

    async function loadDraft() {
      state = "loading";
      retryMode = "";
      retryButton.hidden = true;
      setBusy(true);
      setStatus("Loading saved draft...");
      try {
        const response = await fetch("/api/draft", {
          credentials: "same-origin",
          cache: "no-store",
          headers: { Accept: "application/json" },
        });
        if (!response.ok) {
          throw new Error(`Draft load failed with HTTP ${response.status}.`);
        }
        const result = await response.json();
        if (changedDuringLoad) {
          state = "ready";
          setBusy(false);
          scheduleSave(0);
          return;
        }
        if (result.draft) {
          restoreDraft(result.draft);
          savedVersion = changeVersion;
          setStatus("Saved draft restored.");
        } else {
          savedVersion = changeVersion;
          setStatus("Changes save automatically on this browser.");
        }
        state = "ready";
        setBusy(false);
      } catch (error) {
        console.error("Could not load the saved invoice draft.", error);
        state = "load-error";
        retryMode = "load";
        setStatus(
          "Could not load your saved draft. Retry before editing.",
          "error",
          "Retry loading",
        );
      }
    }

    function markChanged() {
      changeVersion += 1;
      if (state === "loading") {
        changedDuringLoad = true;
        return;
      }
      scheduleSave();
    }

    document.addEventListener("input", markChanged);
    document.addEventListener("change", markChanged);
    addItemButton.addEventListener("click", markChanged);
    lineItems.addEventListener("click", (event) => {
      if (
        event.target instanceof Element &&
        event.target.closest(".remove-item")
      ) {
        markChanged();
      }
    });

    retryButton.addEventListener("click", () => {
      if (retryMode === "load") {
        void loadDraft();
      } else if (retryMode === "save") {
        retryButton.hidden = true;
        scheduleSave(0);
      }
    });

    window.addEventListener("pagehide", () => {
      if (state !== "ready" || changeVersion <= savedVersion) {
        return;
      }
      try {
        void fetch("/api/draft", {
          method: "PUT",
          credentials: "same-origin",
          cache: "no-store",
          keepalive: true,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(readDraft()),
        }).catch((error) => {
          console.error("Could not finish saving the invoice draft.", error);
        });
      } catch (error) {
        console.error("Could not finish saving the invoice draft.", error);
      }
    });

    if (window.location.protocol === "file:") {
      state = "unavailable";
      setBusy(false);
      setStatus("Draft saving requires opening the editor through its server.");
      return;
    }

    setBusy(true);
    void loadDraft();
  };
})();
