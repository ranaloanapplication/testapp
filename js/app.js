(function () {
  "use strict";

  const config = window.DEMO_CONFIG;
  const storageDatabaseName = "upi-checkout-demo";
  const storageObjectStore = "databases";
  const storageDatabaseKey = "payment.sqlite";
  let SQL = null;
  let database = null;
  let defaultDatabaseBytes = null;
  let paymentSettings = null;
  const body = document.body;
  const mainContent = document.querySelector("main");
  const overlay = document.querySelector("[data-overlay]");
  const paymentSheet = document.querySelector("[data-payment-sheet]");
  const toast = document.querySelector("[data-toast]");
  const helpOverlay = document.querySelector("[data-help-overlay]");
  const utrInputs = Array.from(document.querySelectorAll("[data-utr-input]"));
  const submitButtons = Array.from(document.querySelectorAll("[data-submit-button]"));
  const utrErrors = Array.from(document.querySelectorAll("[data-utr-error]"));
  const submitMessages = Array.from(document.querySelectorAll("[data-submit-message]"));
  let countdownInterval = null;
  let remainingSeconds = config.countdownSeconds;
  let toastTimeout = null;
  let launchTimeout = null;
  let popupOpener = null;
  let interactionsReady = false;

  async function initializeCheckout() {
    document.querySelector("[data-reset-settings]").addEventListener("click", restoreBundledSettings);
    try {
      SQL = await window.initSqlJs({
        locateFile: function (fileName) {
          return new URL(config.wasmDirectory + fileName, document.baseURI).href;
        }
      });
      const databaseResponse = await fetch(new URL(config.databasePath, document.baseURI));
      if (!databaseResponse.ok) {
        throw new Error("Bundled SQLite database request failed with status " + databaseResponse.status + ".");
      }
      defaultDatabaseBytes = new Uint8Array(await databaseResponse.arrayBuffer());
      const storedBytes = await loadSavedDatabase();
      database = new SQL.Database(storedBytes || defaultDatabaseBytes);
      validateDatabaseSchema(database);
      paymentSettings = getActiveSettings();
      if (!paymentSettings) {
        throw new Error("The SQLite database has no active merchant configuration.");
      }
    } catch (error) {
      showConfigurationError("Checkout settings could not be loaded. Serve this folder over HTTP or HTTPS and reload the page.");
      console.error("Could not initialize the browser SQLite database.", error);
      return;
    }

    document.documentElement.style.setProperty("--primary", config.primaryColor);
    renderPaymentSettings();
    document.getElementById("instruction-text").textContent = config.instructionText;
    document.getElementById("popup-instructions").textContent = config.popupInstructionText;
    document.querySelectorAll(".main-qr, .sheet-qr").forEach(function (image) {
      image.src = config.qrImagePath;
    });
    document.querySelectorAll("[data-copy-button]").forEach(function (button) {
      button.textContent = config.buttonLabels.copy;
    });
    document.querySelectorAll("[data-submit-button]").forEach(function (button) {
      button.textContent = config.buttonLabels.submit;
    });
    document.querySelector("[data-settings-form]").addEventListener("submit", saveSettings);
    document.querySelectorAll("[data-payment-app]").forEach(function (button) {
      button.addEventListener("click", function () {
        openPaymentPopup(button.dataset.paymentApp);
      });
    });
    document.querySelectorAll(".wallet-row").forEach(function (button) {
      button.addEventListener("click", function () {
        if (button.dataset.wallet === "PhonePe") {
          openPaymentPopup("PhonePe");
          return;
        }
        showToast(button.dataset.wallet + " is shown for demonstration only.");
      });
    });
    document.querySelectorAll("[data-copy-button]").forEach(function (button) {
      button.addEventListener("click", copyUPI);
    });
    utrInputs.forEach(function (input) {
      input.addEventListener("input", function () {
        input.value = input.value.replace(/\D/g, "").slice(0, 12);
        synchronizeUTR(input);
      });
      input.addEventListener("blur", function () {
        validateUTR(input.value, true);
      });
    });
    document.querySelectorAll("[data-utr-form]").forEach(function (form) {
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        submitDemoReference(form);
      });
    });
    document.querySelector("[data-close-payment]").addEventListener("click", closePaymentPopup);
    overlay.addEventListener("click", closePaymentPopup);
    document.querySelector("[data-open-help]").addEventListener("click", openUTRHelp);
    document.querySelector("[data-close-help]").addEventListener("click", closeUTRHelp);
    helpOverlay.addEventListener("click", function (event) {
      if (event.target === helpOverlay) closeUTRHelp();
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        if (!helpOverlay.hidden) closeUTRHelp();
        else closePaymentPopup();
      }
    });
    interactionsReady = true;
  }

  function showConfigurationError(message) {
    const errorBanner = document.getElementById("configuration-error");
    errorBanner.textContent = message;
    errorBanner.hidden = false;
    document.querySelector(".settings-panel").open = true;
  }

  function validateDatabaseSchema(sqlDatabase) {
    const requiredColumns = [
      "id", "merchant_name", "upi_id", "amount", "currency",
      "is_active", "created_at", "updated_at"
    ];
    const actualColumns = sqlDatabase.exec("PRAGMA table_info(payment_settings)")[0];
    if (!actualColumns) throw new Error("The SQLite payment_settings table is missing.");
    const names = actualColumns.values.map(function (row) { return row[1]; });
    if (!requiredColumns.every(function (column) { return names.indexOf(column) !== -1; })) {
      throw new Error("The SQLite payment_settings table does not match the expected schema.");
    }
  }

  function getActiveSettings() {
    return getSettingsFromDatabase(database);
  }

  function getSettingsFromDatabase(sqlDatabase) {
    const result = sqlDatabase.exec(`
      SELECT id, merchant_name, upi_id, amount, currency
      FROM payment_settings
      WHERE is_active = 1
      ORDER BY id DESC
      LIMIT 1
    `);
    if (!result.length || !result[0].values.length) return null;
    const row = result[0].values[0];
    const settings = {
      id: Number(row[0]),
      merchantName: String(row[1]),
      upiId: String(row[2]),
      amount: Number(row[3]),
      currency: String(row[4]).toUpperCase()
    };
    if (!settings.merchantName.trim() || !settings.upiId.trim() ||
        !Number.isFinite(settings.amount) || settings.amount < 0 || settings.amount > 10000000 ||
        !/^[A-Z]{3}$/.test(settings.currency)) {
      throw new Error("The active SQLite merchant settings are invalid.");
    }
    return settings;
  }

  function renderPaymentSettings() {
    document.getElementById("merchant-name").textContent = paymentSettings.merchantName;
    document.getElementById("upi-value").textContent = paymentSettings.upiId;
    document.getElementById("payment-amount").textContent = config.paymentAmountLabel + " · " +
      new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: paymentSettings.currency
      }).format(paymentSettings.amount);
    document.getElementById("settings-merchant").value = paymentSettings.merchantName;
    document.getElementById("settings-upi").value = paymentSettings.upiId;
    document.getElementById("settings-amount").value = paymentSettings.amount;
    document.getElementById("settings-currency").value = paymentSettings.currency;
  }

  function openStorage() {
    return new Promise(function (resolve, reject) {
      const request = window.indexedDB.open(storageDatabaseName, 1);
      request.onupgradeneeded = function () {
        request.result.createObjectStore(storageObjectStore);
      };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error); };
    });
  }

  async function loadSavedDatabase() {
    const storage = await openStorage();
    try {
      return await new Promise(function (resolve, reject) {
        const transaction = storage.transaction(storageObjectStore, "readonly");
        const request = transaction.objectStore(storageObjectStore).get(storageDatabaseKey);
        request.onsuccess = function () {
          const value = request.result;
          if (!value) {
            resolve(null);
          } else if (value instanceof ArrayBuffer) {
            resolve(new Uint8Array(value));
          } else if (value instanceof Uint8Array) {
            resolve(value);
          } else {
            reject(new Error("Saved SQLite data has an unsupported format."));
          }
        };
        request.onerror = function () { reject(request.error); };
        transaction.onabort = function () { reject(transaction.error); };
      });
    } finally {
      storage.close();
    }
  }

  async function saveDatabase(sqlDatabase) {
    const storage = await openStorage();
    try {
      const exported = sqlDatabase.export();
      const bytes = exported.buffer.slice(exported.byteOffset, exported.byteOffset + exported.byteLength);
      await new Promise(function (resolve, reject) {
        const transaction = storage.transaction(storageObjectStore, "readwrite");
        transaction.objectStore(storageObjectStore).put(bytes, storageDatabaseKey);
        transaction.oncomplete = resolve;
        transaction.onerror = function () { reject(transaction.error); };
        transaction.onabort = function () { reject(transaction.error); };
      });
    } finally {
      storage.close();
    }
  }

  async function saveSettings(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const message = document.querySelector("[data-settings-message]");
    const merchantName = form.elements.merchantName.value.trim();
    const upiId = form.elements.upiId.value.trim();
    const amount = Number(form.elements.amount.value);
    const currency = form.elements.currency.value.trim().toUpperCase();
    if (!merchantName || !upiId || !Number.isFinite(amount) || amount < 0 ||
        amount > 10000000 || !/^[A-Z]{3}$/.test(currency)) {
      message.textContent = "Enter a merchant, UPI ID, non-negative amount, and three-letter currency code.";
      return;
    }

    const previous = paymentSettings;
    try {
      database.run(`
        UPDATE payment_settings
        SET merchant_name = ?, upi_id = ?, amount = ?, currency = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `, [merchantName, upiId, amount, currency, previous.id]);
      await saveDatabase(database);
      paymentSettings = getActiveSettings();
      renderPaymentSettings();
      message.textContent = "Settings saved in this browser only.";
    } catch (error) {
      database.run(`
        UPDATE payment_settings
        SET merchant_name = ?, upi_id = ?, amount = ?, currency = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `, [previous.merchantName, previous.upiId, previous.amount, previous.currency, previous.id]);
      message.textContent = "Could not save settings in this browser.";
      console.error("Could not persist browser SQLite settings.", error);
    }
  }

  async function restoreBundledSettings() {
    const message = document.querySelector("[data-settings-message]");
    let freshDatabase = null;
    try {
      if (!SQL || !defaultDatabaseBytes) {
        throw new Error("SQL.js or the bundled database is not available.");
      }
      freshDatabase = new SQL.Database(defaultDatabaseBytes);
      validateDatabaseSchema(freshDatabase);
      const freshSettings = getSettingsFromDatabase(freshDatabase);
      if (!freshSettings) throw new Error("Bundled database has no active merchant configuration.");
      await saveDatabase(freshDatabase);
      if (database) database.close();
      database = freshDatabase;
      paymentSettings = freshSettings;
      renderPaymentSettings();
      message.textContent = "Bundled demo settings restored in this browser.";
      if (!interactionsReady) window.location.reload();
    } catch (error) {
      if (freshDatabase && freshDatabase !== database) freshDatabase.close();
      message.textContent = "Could not restore the bundled settings.";
      console.error("Could not restore browser SQLite settings.", error);
    }
  }

  function openPaymentPopup(paymentApp) {
    popupOpener = document.activeElement;
    resetCountdown();
    overlay.hidden = false;
    paymentSheet.removeAttribute("inert");
    paymentSheet.setAttribute("aria-hidden", "false");
    body.classList.add("modal-open");
    mainContent.setAttribute("inert", "");
    requestAnimationFrame(function () {
      overlay.classList.add("is-visible");
      paymentSheet.classList.add("is-open");
    });
    startCountdown();
    window.setTimeout(function () {
      document.querySelector("[data-close-payment]").focus();
    }, 50);
    if (paymentApp && isMobileDevice()) {
      window.clearTimeout(launchTimeout);
      launchTimeout = window.setTimeout(function () {
        launchTimeout = null;
        if (paymentSheet.getAttribute("aria-hidden") === "false") {
          window.location.href = buildPaymentAppDeepLink(paymentApp);
        }
      }, 500);
    }
  }

  function isMobileDevice() {
    return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Windows Phone|Mobile|mobile|CriOS|FxiOS|HarmonyOS/i
      .test(navigator.userAgent);
  }

  function buildPaymentAppDeepLink(paymentApp) {
    const app = paymentApp.toLowerCase();
    if (app !== "phonepe" && app !== "paytm") {
      throw new Error("Unsupported demo payment app: " + paymentApp);
    }

    const params = new URLSearchParams();
    if (!paymentSettings) {
      throw new Error("Demo checkout configuration is not available.");
    }
    params.set("pa", paymentSettings.upiId);
    if (app === "phonepe") {
      params.set("tid", config.demoOrderCode);
    } else {
      params.set("mc", config.paytmMerchantCategoryCode);
    }
    params.set("tn", String(paymentSettings.amount));
    params.set("cu", paymentSettings.currency);
    return (app === "phonepe" ? "phonepe://" : "paytmmp://") + "pay?" + params.toString();
  }

  function closePaymentPopup() {
    if (paymentSheet.getAttribute("aria-hidden") === "true") return;
    window.clearTimeout(launchTimeout);
    launchTimeout = null;
    stopCountdown();
    paymentSheet.classList.remove("is-open");
    overlay.classList.remove("is-visible");
    paymentSheet.setAttribute("aria-hidden", "true");
    paymentSheet.setAttribute("inert", "");
    body.classList.remove("modal-open");
    mainContent.removeAttribute("inert");
    window.setTimeout(function () {
      if (paymentSheet.getAttribute("aria-hidden") === "true") {
        overlay.hidden = true;
        if (popupOpener && typeof popupOpener.focus === "function") popupOpener.focus();
        popupOpener = null;
      }
    }, 340);
  }

  function startCountdown() {
    stopCountdown();
    renderCountdown();
    countdownInterval = window.setInterval(function () {
      remainingSeconds = Math.max(0, remainingSeconds - 1);
      renderCountdown();
      if (remainingSeconds === 0) {
        stopCountdown();
        showToast("Demo session expired. No payment was processed.");
      }
    }, 1000);
  }

  function stopCountdown() {
    if (countdownInterval !== null) {
      window.clearInterval(countdownInterval);
      countdownInterval = null;
    }
  }

  function resetCountdown() {
    stopCountdown();
    remainingSeconds = config.countdownSeconds;
    const countdown = document.querySelector("[data-countdown]");
    countdown.classList.remove("is-expired");
    renderCountdown();
  }

  function renderCountdown() {
    const countdown = document.querySelector("[data-countdown]");
    if (remainingSeconds <= 0) {
      countdown.textContent = "Session expired";
      countdown.classList.add("is-expired");
      return;
    }
    const minutes = Math.floor(remainingSeconds / 60);
    const seconds = remainingSeconds % 60;
    countdown.textContent = String(minutes).padStart(2, "0") + ":" + String(seconds).padStart(2, "0");
    countdown.classList.remove("is-expired");
  }

  function validateUTR(value, showError) {
    const valid = /^\d{12}$/.test(value);
    submitButtons.forEach(function (button) { button.disabled = !valid; });
    utrErrors.forEach(function (error) {
      error.textContent = showError && value.length > 0 && !valid
        ? "Enter exactly 12 digits to continue with this demo."
        : "";
    });
    return valid;
  }

  function synchronizeUTR(sourceInput) {
    utrInputs.forEach(function (input) {
      if (input !== sourceInput) input.value = sourceInput.value;
    });
    submitMessages.forEach(function (message) { message.textContent = ""; });
    validateUTR(sourceInput.value, false);
  }

  async function copyUPI(event) {
    const button = event.currentTarget;
    try {
      if (!paymentSettings) {
        throw new Error("Demo checkout configuration is not available.");
      }
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== "function") {
        throw new Error("Clipboard access is unavailable in this browser context.");
      }
      await navigator.clipboard.writeText(paymentSettings.upiId);
      button.textContent = config.buttonLabels.copied;
      showToast("Demo UPI copied.");
      window.setTimeout(function () {
        button.textContent = config.buttonLabels.copy;
      }, 2000);
    } catch (error) {
      console.warn("Could not copy the demo UPI.", error);
      showToast("Copy is unavailable. Select the demo UPI text to copy it.");
    }
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(toastTimeout);
    toastTimeout = window.setTimeout(function () {
      toast.classList.remove("is-visible");
    }, 2600);
  }

  function submitDemoReference(form) {
    const input = form.querySelector("[data-utr-input]");
    if (!validateUTR(input.value, true)) {
      input.focus();
      return;
    }
    submitMessages.forEach(function (message) {
      message.textContent = "Demo reference submitted. No payment has been processed or verified.";
    });
    showToast("Demo reference submitted. No payment has been processed or verified.");
  }

  function openUTRHelp() {
    helpOverlay.hidden = false;
    document.querySelector("[data-close-help]").focus();
  }

  function closeUTRHelp() {
    helpOverlay.hidden = true;
    if (paymentSheet.getAttribute("aria-hidden") === "false") {
      document.querySelector("[data-open-help]").focus();
    }
  }

  window.initializeCheckout = initializeCheckout;
  window.openPaymentPopup = openPaymentPopup;
  window.closePaymentPopup = closePaymentPopup;
  window.startCountdown = startCountdown;
  window.stopCountdown = stopCountdown;
  window.resetCountdown = resetCountdown;
  window.validateUTR = validateUTR;
  window.synchronizeUTR = synchronizeUTR;
  window.copyUPI = copyUPI;
  window.showToast = showToast;
  window.submitDemoReference = submitDemoReference;
  window.openUTRHelp = openUTRHelp;
  window.closeUTRHelp = closeUTRHelp;
  window.buildPaymentAppDeepLink = buildPaymentAppDeepLink;

  initializeCheckout();
}());
