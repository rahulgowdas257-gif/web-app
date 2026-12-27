(() => {
  "use strict";

  const STORAGE_KEY = "safecircle.browser.data.v1";
  const SETTINGS_KEY = "safecircle.browser.settings.v1";
  const SOS_SECONDS = 5;
  const EMERGENCY_NUMBERS = [
    ["Emergency services", "112"],
    ["Ambulance", "108"],
    ["Fire", "101"],
    ["Police", "100"]
  ];
  const pageRoot = document.getElementById("page-content");
  const toastElement = document.getElementById("toast");
  const sosDialog = document.getElementById("sos-dialog");
  const sosMessage = document.getElementById("sos-dialog-message");
  const sosConfirm = document.getElementById("sos-confirm");
  const sosClose = document.getElementById("sos-close");
  let data = loadData();
  let settings = loadSettings();
  let currentPage = "dashboard";
  let currentLocation = null;
  let sosTimer = null;
  let pendingSosId = null;
  let pendingSosDemo = false;
  let requestedSosOrigin = "SOS button";
  let toastTimer = null;
  let shakeActive = false;
  let lastShakeAt = 0;
  let countdownValue = SOS_SECONDS;

  function emptyData() {
    return { profile: { name: "", phone: "" }, contacts: [], records: [] };
  }

  function loadData() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return emptyData();
      const parsed = JSON.parse(saved);
      return {
        profile: {
          name: typeof parsed.profile?.name === "string" ? parsed.profile.name : "",
          phone: typeof parsed.profile?.phone === "string" ? parsed.profile.phone : ""
        },
        contacts: Array.isArray(parsed.contacts) ? parsed.contacts : [],
        records: Array.isArray(parsed.records) ? parsed.records : []
      };
    } catch (error) {
      console.error("Could not read SafeCircle browser storage:", error);
      return emptyData();
    }
  }

  function loadSettings() {
    try {
      const settingsValue = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
      return {
        shakeEnabled: settingsValue.shakeEnabled === true,
        threshold: clamp(Number(settingsValue.threshold) || 15, 8, 30)
      };
    } catch (error) {
      console.error("Could not read SafeCircle settings:", error);
      return { shakeEnabled: false, threshold: 15 };
    }
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return true;
    } catch (error) {
      console.error("Could not save SafeCircle browser data:", error);
      showToast("Could not save data in this browser. Check storage settings.");
      return false;
    }
  }

  function persistSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      return true;
    } catch (error) {
      console.error("Could not save SafeCircle settings:", error);
      showToast("Could not save settings in this browser.");
      return false;
    }
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function id() {
    return globalThis.crypto?.randomUUID
      ? globalThis.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function showToast(message) {
    toastElement.textContent = message;
    toastElement.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastElement.classList.remove("is-visible"), 3300);
  }

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }

  function formatDate(timestamp) {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium", timeStyle: "short"
    }).format(new Date(timestamp));
  }

  function formatDateForInput(timestamp) {
    const date = new Date(timestamp);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  function pageHeader(eyebrow, title, subtitle) {
    return `<p class="eyebrow">${esc(eyebrow)}</p>
      <h1 class="page-heading">${esc(title)}</h1>
      <p class="page-subtitle">${esc(subtitle)}</p>`;
  }

  function emptyState(text) {
    return `<div class="empty-state">${esc(text)}</div>`;
  }

  function recordBadge(status) {
    const normalized = String(status || "").toUpperCase();
    let color = "gray";
    if (normalized === "IN PROGRESS" || normalized === "PENDING") color = "red";
    else if (normalized === "ACTIVATED") color = "red";
    else if (normalized === "COMPLETED" || normalized === "CANCELLED") color = "green";
    return `<span class="badge ${color}">${esc(normalized)}</span>`;
  }

  function activeRecords() {
    return data.records.filter(record =>
      ["PENDING", "ACTIVATED", "IN PROGRESS"].includes(String(record.status).toUpperCase())
    );
  }

  function render() {
    updateNavigation();
    switch (currentPage) {
      case "profile": renderProfile(); break;
      case "contacts": renderContacts(); break;
      case "location": renderLocation(); break;
      case "checkin": renderCheckIn(); break;
      case "localities": renderLocalities(); break;
      case "active": renderRecords(true); break;
      case "history": renderRecords(false); break;
      case "shake": renderShake(); break;
      case "guide": renderGuide(); break;
      default: renderDashboard();
    }
    pageRoot.focus({ preventScroll: true });
  }

  function updateNavigation() {
    document.querySelectorAll("[data-page]").forEach(button => {
      button.classList.toggle("is-active", button.dataset.page === currentPage);
      if (button.matches(".nav-item")) {
        if (button.dataset.page === currentPage) button.setAttribute("aria-current", "page");
        else button.removeAttribute("aria-current");
      }
    });
  }

  function navigate(page) {
    currentPage = page;
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderDashboard() {
    const profileName = data.profile.name.trim();
    const activeCount = activeRecords().length;
    const latest = [...data.records].sort((a, b) => b.timestamp - a.timestamp).slice(0, 3);
    pageRoot.innerHTML = `${pageHeader("YOUR PERSONAL SAFETY SPACE", "A little more prepared.", "Your trusted contacts, check-ins and safety tools — together in one private place.")}
      <section class="grid stats-grid" aria-label="Safety overview">
        <article class="card stat-card"><span class="stat-icon" aria-hidden="true">♧</span><div><div class="stat-label">Trusted contacts</div><div class="stat-value">${data.contacts.length}</div></div></article>
        <article class="card stat-card"><span class="stat-icon green" aria-hidden="true">✓</span><div><div class="stat-label">Safety records</div><div class="stat-value">${data.records.length}</div></div></article>
        <article class="card stat-card"><span class="stat-icon red" aria-hidden="true">◷</span><div><div class="stat-label">Active records</div><div class="stat-value">${activeCount}</div></div></article>
      </section>
      <section class="hero-grid">
        <article class="card welcome-card">
          <p class="eyebrow">A CALMER WAY TO PREPARE</p>
          <h2>${profileName ? `Good to have you here, ${esc(profileName)}.` : "Your safety, thoughtfully organized."}</h2>
          <p>Set up your profile and the people you trust. When you need help, your next steps are close at hand.</p>
          <button class="button button-outline" data-go="contacts">Manage trusted contacts <span aria-hidden="true">→</span></button>
        </article>
        <article class="card sos-card">
          <h2 class="section-title">Need help right now?</h2>
          <button class="button button-danger sos-button" data-sos="dashboard">Start SOS countdown <span aria-hidden="true">→</span></button>
          <p>5-second cancellation window. Calls and messages always need your confirmation.</p>
        </article>
      </section>
      <aside class="safety-banner" role="note"><span aria-hidden="true">ⓘ</span><div><strong>Private to this browser</strong><p>Your profile and contacts are saved on this device only. This website does not upload your personal information to a server.</p></div></aside>
      <section class="section-head"><div><h2 class="section-title">Recent activity</h2><p class="section-note">Your latest check-ins and safety events.</p></div><button class="button-link" data-go="history">View history →</button></section>
      <section class="list" aria-label="Recent activity">${latest.length ? latest.map(record => recordMarkup(record, false)).join("") : `<article class="card">${emptyState("Your activity will appear here after you save a check-in.")}</article>`}</section>`;
    bindDashboardActions();
  }

  function bindDashboardActions() {
    pageRoot.querySelectorAll("[data-go]").forEach(button =>
      button.addEventListener("click", () => navigate(button.dataset.go)));
    pageRoot.querySelectorAll("[data-sos]").forEach(button =>
      button.addEventListener("click", () => openSosConfirmation("SOS button")));
  }

  function renderProfile() {
    pageRoot.innerHTML = `${pageHeader("YOUR DETAILS", "My profile", "Keep the name and phone number you want included when you prepare a safety message.")}
      <section class="card form-card">
        <form id="profile-form">
          <div class="form-grid">
            <div class="field field-full"><label for="profile-name">Your name</label><input id="profile-name" name="name" maxlength="80" required autocomplete="name" value="${esc(data.profile.name)}" placeholder="e.g. Alex Morgan"></div>
            <div class="field field-full"><label for="profile-phone">Phone number</label><input id="profile-phone" name="phone" maxlength="24" required autocomplete="tel" inputmode="tel" value="${esc(data.profile.phone)}" placeholder="+91 98765 43210"><span class="field-hint">Use 7–15 digits. Your number stays in this browser.</span></div>
          </div>
          <div class="form-actions"><button class="button" type="submit">Save profile</button></div>
        </form>
      </section>`;
    document.getElementById("profile-form").addEventListener("submit", event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const name = String(form.get("name")).trim();
      const phone = String(form.get("phone")).trim();
      if (!name) return showToast("Please enter your name.");
      if (!isValidPhone(phone)) return showToast("Enter a valid phone number with 7–15 digits.");
      data.profile = { name, phone };
      if (persist()) showToast("Profile saved on this device.");
    });
  }

  function isValidPhone(phone) {
    const value = String(phone || "").trim();
    const digits = value.replace(/\D/g, "").length;
    return /^[+0-9 ()-]+$/.test(value) && digits >= 7 && digits <= 15;
  }

  function renderContacts() {
    pageRoot.innerHTML = `${pageHeader("YOUR PEOPLE", "Trusted contacts", "Add the people you would choose to contact. Nothing is shared until you decide to share it.")}
      <section class="card form-card">
        <h2 class="section-title" id="contact-form-title">Add a trusted contact</h2>
        <form id="contact-form">
          <input type="hidden" name="id">
          <div class="form-grid">
            <div class="field"><label for="contact-name">Name</label><input id="contact-name" name="name" maxlength="80" required placeholder="Contact name"></div>
            <div class="field"><label for="contact-phone">Phone number</label><input id="contact-phone" name="phone" maxlength="24" type="tel" inputmode="tel" required placeholder="+91 98765 43210"></div>
            <div class="field field-full"><label for="contact-relationship">Relationship</label><input id="contact-relationship" name="relationship" maxlength="50" required placeholder="Friend, family, neighbour…"></div>
          </div>
          <div class="form-actions"><button class="button" id="contact-submit" type="submit">Add contact</button><button class="button button-quiet" id="contact-cancel" type="button" hidden>Cancel edit</button></div>
        </form>
      </section>
      <section class="section-head"><div><h2 class="section-title">Your trusted people</h2><p class="section-note">${data.contacts.length} contact${data.contacts.length === 1 ? "" : "s"} stored on this device.</p></div></section>
      <section class="list" id="contact-list">${data.contacts.length ? data.contacts.map(contact => contactMarkup(contact)).join("") : `<article class="card">${emptyState("No contacts yet. Add someone you trust using the form above.")}</article>`}</section>`;
    bindContactActions();
  }

  function contactMarkup(contact) {
    const initial = [...String(contact.name || "?")][0]?.toUpperCase() || "?";
    return `<article class="card contact-card" data-contact-id="${esc(contact.id)}">
      <div class="contact-main"><span class="contact-avatar" aria-hidden="true">${esc(initial)}</span><div><strong>${esc(contact.name)}</strong><span>${esc(contact.phone)} · ${esc(contact.relationship)}</span></div></div>
      <div class="contact-actions"><button class="small-button" data-edit-contact="${esc(contact.id)}">Edit</button><button class="small-button danger" data-delete-contact="${esc(contact.id)}">Delete</button></div>
    </article>`;
  }

  function bindContactActions() {
    const form = document.getElementById("contact-form");
    const idInput = form.elements.namedItem("id");
    document.getElementById("contact-cancel").addEventListener("click", () => {
      form.reset();
      idInput.value = "";
      document.getElementById("contact-form-title").textContent = "Add a trusted contact";
      document.getElementById("contact-submit").textContent = "Add contact";
      document.getElementById("contact-cancel").hidden = true;
    });
    form.addEventListener("submit", event => {
      event.preventDefault();
      const values = new FormData(form);
      const name = String(values.get("name")).trim();
      const phone = String(values.get("phone")).trim();
      const relationship = String(values.get("relationship")).trim();
      if (!name || !relationship || !phone) return showToast("Complete all contact fields.");
      if (!isValidPhone(phone)) return showToast("Enter a valid phone number with 7–15 digits.");
      const editId = String(values.get("id") || "");
      if (editId) {
        const contact = data.contacts.find(item => item.id === editId);
        if (!contact) return showToast("That contact is no longer available.");
        Object.assign(contact, { name, phone, relationship });
      } else {
        data.contacts.push({ id: id(), name, phone, relationship });
      }
      if (persist()) {
        renderContacts();
        showToast(editId ? "Contact updated." : "Contact added.");
      }
    });
    pageRoot.querySelectorAll("[data-edit-contact]").forEach(button => {
      button.addEventListener("click", () => {
        const contact = data.contacts.find(item => item.id === button.dataset.editContact);
        if (!contact) return;
        form.elements.namedItem("id").value = contact.id;
        form.elements.namedItem("name").value = contact.name;
        form.elements.namedItem("phone").value = contact.phone;
        form.elements.namedItem("relationship").value = contact.relationship;
        document.getElementById("contact-form-title").textContent = "Edit trusted contact";
        document.getElementById("contact-submit").textContent = "Save changes";
        document.getElementById("contact-cancel").hidden = false;
        form.scrollIntoView({ behavior: "smooth", block: "start" });
        form.elements.namedItem("name").focus();
      });
    });
    pageRoot.querySelectorAll("[data-delete-contact]").forEach(button => {
      button.addEventListener("click", () => {
        const contact = data.contacts.find(item => item.id === button.dataset.deleteContact);
        if (!contact || !confirm(`Remove ${contact.name} from your trusted contacts?`)) return;
        data.contacts = data.contacts.filter(item => item.id !== contact.id);
        if (persist()) {
          renderContacts();
          showToast("Contact deleted.");
        }
      });
    });
  }

  function renderLocation() {
    const locationMarkup = currentLocation
      ? `<div class="location-box"><strong>Current device location</strong><p>Latitude: ${currentLocation.latitude.toFixed(6)}</p><p>Longitude: ${currentLocation.longitude.toFixed(6)}</p><p>${currentLocation.locality ? `Locality: ${esc(currentLocation.locality)}` : "Locality is not available. You can add it to a check-in."}</p><p>Refreshed: ${esc(formatDate(currentLocation.timestamp))}</p></div>`
      : `<div class="location-box"><strong>No location requested yet</strong><p>Choose refresh to ask your browser for a one-time location. SafeCircle does not continuously track you.</p></div>`;
    pageRoot.innerHTML = `${pageHeader("ON-DEMAND ONLY", "My location", "Your browser asks for permission only when you request a refresh. Coordinates stay on this device unless you choose to share them.")}
      <section class="card form-card"><div id="location-result">${locationMarkup}</div>
        <div class="form-actions"><button class="button" id="refresh-location">${currentLocation ? "Refresh location" : "Request my location"}</button>
        <button class="button button-outline" id="save-locality" ${currentLocation ? "" : "disabled"}>Save locality record</button>
        ${currentLocation ? `<a class="button button-quiet" href="https://maps.google.com/?q=${encodeURIComponent(`${currentLocation.latitude},${currentLocation.longitude}`)}" target="_blank" rel="noopener noreferrer">Open map</a>` : ""}</div>
        <p class="section-note">A secure HTTPS website or localhost is required by browsers for location access.</p>
      </section>`;
    document.getElementById("refresh-location").addEventListener("click", requestLocation);
    document.getElementById("save-locality").addEventListener("click", saveCurrentLocality);
  }

  function requestLocation() {
    if (!("geolocation" in navigator)) {
      showToast("This browser does not support location access.");
      return;
    }
    const result = document.getElementById("location-result");
    result.innerHTML = `<div class="location-box"><strong>Waiting for browser permission…</strong><p>Your browser may ask you to allow location access. You can deny it and continue using the rest of SafeCircle.</p></div>`;
    navigator.geolocation.getCurrentPosition(position => {
      currentLocation = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy,
        timestamp: Date.now(),
        locality: ""
      };
      renderLocation();
      showToast("One-time location received.");
    }, error => {
      const messages = {
        1: "Location permission was denied. Other SafeCircle features still work.",
        2: "Your location is unavailable. Check device location settings and try again.",
        3: "Location request timed out. Try again when the device has a better signal."
      };
      result.innerHTML = `<div class="location-box"><strong>Could not get location</strong><p>${esc(messages[error.code] || "Location could not be retrieved.")}</p></div>`;
      const refreshButton = document.getElementById("refresh-location");
      refreshButton.textContent = "Try again";
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 120000 });
  }

  function saveCurrentLocality() {
    if (!currentLocation) return showToast("Request a location first.");
    const locality = prompt("Optional: add a locality or area name", currentLocation.locality || "");
    if (locality === null) return;
    data.records.unshift({
      id: id(), kind: "LOCATION", destination: "",
      locality: locality.trim() || `${currentLocation.latitude.toFixed(5)}, ${currentLocation.longitude.toFixed(5)}`,
      status: "SAVED", timestamp: Date.now()
    });
    if (persist()) {
      renderLocation();
      showToast("Locality record saved.");
    }
  }

  function renderCheckIn() {
    const profileName = data.profile.name.trim();
    pageRoot.innerHTML = `${pageHeader("A QUICK NOTE FOR YOURSELF", "Safety check-in", "Record where you are headed. Check-ins are saved locally and are not shared automatically.")}
      <section class="card form-card">
        <form id="checkin-form">
          <div class="form-grid">
            <div class="field field-full"><label for="checkin-destination">Destination</label><input id="checkin-destination" name="destination" maxlength="120" required placeholder="Where are you going?"></div>
            <div class="field field-full"><label for="checkin-locality">Locality or area <span class="section-note">(optional)</span></label><input id="checkin-locality" name="locality" maxlength="120" placeholder="Neighbourhood, town or landmark"></div>
            ${profileName ? `<div class="field field-full"><span class="field-hint">Saved for ${esc(profileName)} · ${esc(formatDate(Date.now()))}</span></div>` : ""}
          </div>
          <div class="form-actions"><button class="button" type="submit">Save check-in</button><button class="button button-outline" type="button" id="use-locality" ${currentLocation ? "" : "disabled"}>Use latest location coordinates</button></div>
        </form>
      </section>
      <section class="section-head"><div><h2 class="section-title">Recent check-ins</h2><p class="section-note">Update a check-in when you have arrived safely.</p></div></section>
      <section class="list">${renderRecordList(data.records.filter(record => record.kind === "CHECKIN").slice(0, 5), true)}</section>`;
    document.getElementById("checkin-form").addEventListener("submit", event => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      const destination = String(values.get("destination")).trim();
      if (!destination) return showToast("Enter a destination.");
      data.records.unshift({
        id: id(), kind: "CHECKIN", destination,
        locality: String(values.get("locality") || "").trim(),
        status: "IN PROGRESS", timestamp: Date.now()
      });
      if (persist()) {
        renderCheckIn();
        showToast("Check-in saved on this device.");
      }
    });
    document.getElementById("use-locality").addEventListener("click", () => {
      if (!currentLocation) return;
      document.getElementById("checkin-locality").value = currentLocation.locality
        || `${currentLocation.latitude.toFixed(5)}, ${currentLocation.longitude.toFixed(5)}`;
    });
    bindRecordButtons();
  }

  function renderLocalities() {
    const records = data.records.filter(record => String(record.locality || "").trim());
    pageRoot.innerHTML = `${pageHeader("SAVED ON THIS DEVICE", "Locality history", "Review and clear locality details from check-ins and saved locations. Your history is not uploaded.")}
      <section class="card"><div class="section-head" style="margin-top:0"><div><h2 class="section-title">Saved places</h2><p class="section-note">${records.length} record${records.length === 1 ? "" : "s"} with locality details.</p></div>
      <button class="button button-quiet" id="clear-localities" ${records.length ? "" : "disabled"}>Clear locality details</button></div>
      <section class="list">${records.length ? records.map(record => `<article class="card record-card"><div class="record-top"><strong>${esc(record.locality)}</strong>${recordBadge(record.status)}</div><div class="record-details"><span>${record.kind === "LOCATION" ? "Saved location" : "Check-in: " + esc(record.destination || "—")}</span><span>${esc(formatDate(record.timestamp))}</span></div></article>`).join("") : emptyState("No locality details saved yet.")}</section></section>`;
    document.getElementById("clear-localities").addEventListener("click", () => {
      if (!confirm("Remove locality details from all saved records? Check-in and event history will remain.")) return;
      data.records = data.records.map(record => ({ ...record, locality: "" }));
      currentLocation = null;
      if (persist()) {
        renderLocalities();
        showToast("Locality details cleared.");
      }
    });
  }

  function renderRecords(activeOnly) {
    const title = activeOnly ? "Active records" : "Safety history";
    const records = activeOnly ? activeRecords() : [...data.records].sort((a, b) => b.timestamp - a.timestamp);
    pageRoot.innerHTML = `${pageHeader(activeOnly ? "WHAT NEEDS FOLLOW-UP" : "YOUR PERSONAL TIMELINE", title, activeOnly ? "Mark check-ins completed when you arrive, or close an event you no longer need." : "Filter previous safety events and check-ins by date.")}
      <section class="card">
        <div class="filter-row">
          <div class="field"><label for="filter-from">From</label><input class="filter-input" type="date" id="filter-from"></div>
          <div class="field"><label for="filter-to">To</label><input class="filter-input" type="date" id="filter-to"></div>
          <button class="button button-outline" id="clear-filter">Clear dates</button>
        </div>
        <section class="list" id="records-list">${renderRecordList(records, activeOnly)}</section>
      </section>`;
    const from = document.getElementById("filter-from");
    const to = document.getElementById("filter-to");
    const filter = () => {
      const fromDate = from.value ? new Date(`${from.value}T00:00:00`).getTime() : -Infinity;
      const toDate = to.value ? new Date(`${to.value}T23:59:59.999`).getTime() : Infinity;
      const filtered = records.filter(record => record.timestamp >= fromDate && record.timestamp <= toDate);
      document.getElementById("records-list").innerHTML = renderRecordList(filtered, activeOnly);
      bindRecordButtons();
    };
    from.addEventListener("change", filter);
    to.addEventListener("change", filter);
    document.getElementById("clear-filter").addEventListener("click", () => {
      from.value = "";
      to.value = "";
      filter();
    });
    bindRecordButtons();
  }

  function renderRecordList(records, allowActions) {
    if (!records.length) return emptyState(allowActions
      ? "No active records to follow up."
      : "No matching records yet. Saved check-ins and safety events will appear here.");
    return records.map(record => recordMarkup(record, allowActions)).join("");
  }

  function recordMarkup(record, allowActions) {
    const isSos = record.kind === "SOS";
    const heading = isSos ? "SOS safety event" : record.kind === "LOCATION"
      ? "Saved location" : `Check-in · ${record.destination || "No destination"}`;
    const locality = record.locality ? `<span>Locality: ${esc(record.locality)}</span>` : "";
    const actions = allowActions && ["IN PROGRESS", "PENDING", "ACTIVATED"].includes(record.status)
      ? `<div class="button-row"><button class="small-button" data-record-complete="${esc(record.id)}">Mark completed</button><button class="small-button danger" data-record-cancel="${esc(record.id)}">Cancel event</button></div>`
      : "";
    return `<article class="card record-card"><div class="record-top"><strong>${esc(heading)}</strong>${recordBadge(record.status)}</div><div class="record-details"><span>${esc(formatDate(record.timestamp))}</span>${locality}</div>${actions}</article>`;
  }

  function bindRecordButtons() {
    pageRoot.querySelectorAll("[data-record-complete]").forEach(button => {
      button.addEventListener("click", () => setRecordStatus(button.dataset.recordComplete, "COMPLETED"));
    });
    pageRoot.querySelectorAll("[data-record-cancel]").forEach(button => {
      button.addEventListener("click", () => {
        if (confirm("Cancel this safety record?")) setRecordStatus(button.dataset.recordCancel, "CANCELLED");
      });
    });
  }

  function setRecordStatus(recordId, status) {
    const record = data.records.find(item => item.id === recordId);
    if (!record) return showToast("Record not found.");
    record.status = status;
    if (persist()) {
      render();
      showToast(`Record marked ${status.toLowerCase()}.`);
    }
  }

  function renderShake() {
    const motionAvailable = "DeviceMotionEvent" in window;
    const requestText = motionAvailable
      ? "Shake detection is available only while this page is open and visible. A detected shake asks before starting the countdown."
      : "This browser does not expose motion sensors. You can still use the SOS button and safe countdown demo.";
    pageRoot.innerHTML = `${pageHeader("FOREGROUND ONLY", "Shake detection", "An optional gesture for this browser session. It never runs in the background.")}
      <section class="card form-card">
        <div class="location-box"><strong>${settings.shakeEnabled ? "Shake detection is enabled" : "Shake detection is off"}</strong><p>${esc(requestText)}</p></div>
        <div class="field" style="margin-top:17px"><label for="shake-threshold">Sensitivity</label><input id="shake-threshold" type="range" min="8" max="30" step="1" value="${settings.threshold}"><span class="field-hint" id="shake-level">Threshold: ${settings.threshold}</span><div class="shake-meter" aria-hidden="true"><span></span></div></div>
        <label class="check-row" style="margin-top:16px"><input type="checkbox" id="shake-enabled" ${settings.shakeEnabled ? "checked" : ""} ${motionAvailable ? "" : "disabled"}><span>Enable shake detection while SafeCircle is open. On some phones, the browser asks for motion permission.</span></label>
        <div class="form-actions"><button class="button" id="save-shake">Save settings</button><button class="button button-danger" id="test-shake">Test safe SOS countdown</button></div>
        <p class="section-note">The safe demo records a completed test event and never opens a dialler or messaging app.</p>
      </section>`;
    const slider = document.getElementById("shake-threshold");
    slider.addEventListener("input", () => {
      document.getElementById("shake-level").textContent = `Threshold: ${slider.value}`;
    });
    document.getElementById("save-shake").addEventListener("click", async () => {
      const checkbox = document.getElementById("shake-enabled");
      if (checkbox.checked && typeof DeviceMotionEvent?.requestPermission === "function") {
        try {
          const permission = await DeviceMotionEvent.requestPermission();
          if (permission !== "granted") {
            checkbox.checked = false;
            settings.shakeEnabled = false;
            persistSettings();
            stopShakeDetection();
            return showToast("Motion permission was denied. Shake detection stays off.");
          }
        } catch (error) {
          console.error("Motion permission request failed:", error);
          return showToast("Could not request motion permission.");
        }
      }
      settings.threshold = Number(slider.value);
      settings.shakeEnabled = checkbox.checked && motionAvailable;
      if (!persistSettings()) return;
      if (settings.shakeEnabled) startShakeDetection();
      else stopShakeDetection();
      renderShake();
      showToast(settings.shakeEnabled ? "Shake detection enabled for this page." : "Shake detection disabled.");
    });
    document.getElementById("test-shake").addEventListener("click", () =>
      openSosConfirmation("Safe shake demonstration", true));
  }

  function startShakeDetection() {
    if (shakeActive || !settings.shakeEnabled) return;
    window.addEventListener("devicemotion", onDeviceMotion);
    document.addEventListener("visibilitychange", onVisibilityChange);
    shakeActive = true;
  }

  function stopShakeDetection() {
    window.removeEventListener("devicemotion", onDeviceMotion);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    shakeActive = false;
  }

  function onVisibilityChange() {
    if (document.hidden) stopShakeDetection();
    else if (settings.shakeEnabled) startShakeDetection();
  }

  function onDeviceMotion(event) {
    const acceleration = event.accelerationIncludingGravity;
    if (!acceleration || acceleration.x === null || acceleration.y === null || acceleration.z === null) return;
    const magnitude = Math.sqrt(acceleration.x ** 2 + acceleration.y ** 2 + acceleration.z ** 2);
    const delta = Math.abs(magnitude - 9.81);
    const now = Date.now();
    if (delta >= settings.threshold && now - lastShakeAt > 3500) {
      lastShakeAt = now;
      openSosConfirmation("Shake detected");
    }
  }

  function renderGuide() {
    pageRoot.innerHTML = `${pageHeader("PRACTICAL FIRST STEPS", "Emergency guide", "General reference only. If you are in immediate danger, contact your local emergency service.")}
      <section class="grid guide-grid">
        <article class="card guide-card"><h3>Immediate danger</h3><p>Move to a safer public place if possible. Contact local emergency services, share your location with someone you trust, and follow their instructions.</p></article>
        <article class="card guide-card"><h3>Fire</h3><p>Leave promptly, avoid lifts and smoke, and call the fire service from a safe location.</p></article>
        <article class="card guide-card"><h3>Medical emergency</h3><p>Contact local medical emergency services. Follow the dispatcher’s instructions and do not move an injured person unless there is immediate danger.</p></article>
        <article class="card guide-card"><h3>Using this prototype</h3><p>SOS is a local status record. It never calls or texts by itself. You decide whether to open the phone dialler or share a prepared message.</p></article>
      </section>
      <section class="section-head"><div><h2 class="section-title">Emergency numbers · India</h2><p class="section-note">Choose a number to open your device's dialler. The call is not placed automatically.</p></div></section>
      <section class="card"><div class="number-list">${EMERGENCY_NUMBERS.map(([label, number]) => `<div class="number-row"><div><strong>${esc(label)}</strong><span>${esc(number)}</span></div><button class="button button-outline" data-dial="${esc(number)}">Open dialler</button></div>`).join("")}</div></section>
      <aside class="safety-banner"><span aria-hidden="true">ⓘ</span><div><strong>Numbers differ by country</strong><p>These defaults are for India. Confirm the correct number for your current location before relying on this guide.</p></div></aside>`;
    pageRoot.querySelectorAll("[data-dial]").forEach(button =>
      button.addEventListener("click", () => confirmDial(button.dataset.dial)));
  }

  function confirmDial(number) {
    if (!confirm(`Open the phone dialler with ${number} entered? You must press Call yourself.`)) return;
    window.location.href = `tel:${encodeURIComponent(number)}`;
  }

  function openSosConfirmation(origin, safeDemo = false) {
    requestedSosOrigin = origin;
    pendingSosDemo = safeDemo;
    sosMessage.textContent = safeDemo
      ? "This safe demonstration runs a cancellable timer, then records a completed test. It will not request location, call or message anyone."
      : "A 5-second cancellation countdown starts first. SafeCircle will not call or message anyone automatically.";
    sosConfirm.textContent = safeDemo ? "Run safe demo" : "Start countdown";
    if (typeof sosDialog.showModal === "function") sosDialog.showModal();
    else if (confirm(sosMessage.textContent)) beginSosCountdown();
  }

  sosClose.addEventListener("click", () => sosDialog.close());
  sosConfirm.addEventListener("click", () => {
    sosDialog.close();
    beginSosCountdown();
  });
  document.getElementById("header-sos").addEventListener("click", () => openSosConfirmation("SOS button"));

  function beginSosCountdown() {
    if (pendingSosId) return showToast("An SOS countdown is already active.");
    const record = {
      id: id(), kind: "SOS", destination: requestedSosOrigin,
      locality: "", status: "PENDING", timestamp: Date.now()
    };
    pendingSosId = record.id;
    data.records.unshift(record);
    if (!persist()) {
      data.records = data.records.filter(item => item.id !== record.id);
      pendingSosId = null;
      return;
    }
    countdownValue = SOS_SECONDS;
    showCountdownDialog();
  }

  function showCountdownDialog() {
    sosDialog.innerHTML = `<div class="dialog-icon" aria-hidden="true">!</div><h2 id="sos-dialog-title">${pendingSosDemo ? "Safe SOS demonstration" : "SOS countdown"}</h2>
      <p>${pendingSosDemo ? "The demo does not access location or open communication apps." : "Your SOS event is pending. Cancel any time before the timer finishes."}</p>
      <div class="countdown-value" id="countdown-value">${countdownValue}</div>
      <div class="dialog-actions"><button class="button button-quiet" id="cancel-sos">Cancel SOS</button></div>`;
    sosDialog.showModal();
    document.getElementById("cancel-sos").addEventListener("click", cancelSosCountdown);
    sosTimer = setInterval(() => {
      countdownValue -= 1;
      const value = document.getElementById("countdown-value");
      if (value) value.textContent = String(countdownValue);
      if (countdownValue <= 0) {
        clearInterval(sosTimer);
        sosTimer = null;
        sosDialog.close();
        activateSos();
      }
    }, 1000);
  }

  function cancelSosCountdown() {
    clearInterval(sosTimer);
    sosTimer = null;
    const record = data.records.find(item => item.id === pendingSosId);
    if (record) record.status = "CANCELLED";
    pendingSosId = null;
    sosDialog.close();
    if (persist()) {
      showToast("SOS countdown cancelled.");
      if (currentPage === "active" || currentPage === "history" || currentPage === "dashboard") render();
    }
  }

  function activateSos() {
    const record = data.records.find(item => item.id === pendingSosId);
    if (!record) return;
    if (pendingSosDemo) {
      record.status = "COMPLETED";
      pendingSosId = null;
      if (persist()) {
        showToast("Safe SOS demo completed. No call or message was made.");
        render();
      }
      return;
    }
    record.status = "ACTIVATED";
    pendingSosId = null;
    if (!persist()) return;
    render();
    showToast("SOS event activated locally. No call or message was sent.");
    showActivatedActions();
  }

  function buildSafetyMessage() {
    const name = data.profile.name.trim() || "SafeCircle user";
    let location = "Location not requested";
    if (currentLocation) {
      location = `https://maps.google.com/?q=${currentLocation.latitude},${currentLocation.longitude}`;
      if (currentLocation.locality) location += ` (${currentLocation.locality})`;
    }
    return `SafeCircle SOS: ${name} may need assistance. Location: ${location}`;
  }

  function showActivatedActions() {
    const dialog = document.createElement("dialog");
    dialog.className = "dialog";
    dialog.innerHTML = `<div class="dialog-icon" aria-hidden="true">!</div><h2 id="activated-title">SOS event activated</h2>
      <p>The event was recorded in this browser. No call or message was sent. Choose an action only if you want to continue.</p>
      <div class="dialog-actions"><button class="button button-quiet" data-action="close">Close</button><button class="button button-outline" data-action="share">Prepare message</button><button class="button button-danger" data-action="dial">Open dialler (112)</button></div>`;
    document.body.append(dialog);
    dialog.showModal();
    dialog.querySelector('[data-action="close"]').addEventListener("click", () => dialog.close());
    dialog.querySelector('[data-action="share"]').addEventListener("click", async () => {
      await prepareMessage(dialog);
    });
    dialog.querySelector('[data-action="dial"]').addEventListener("click", () => {
      dialog.close();
      dialog.remove();
      confirmDial("112");
    });
    dialog.addEventListener("close", () => dialog.remove(), { once: true });
  }

  async function prepareMessage(parentDialog) {
    const contacts = data.contacts;
    if (!contacts.length) return showToast("Add a trusted contact before preparing a message.");
    const choiceDialog = document.createElement("dialog");
    choiceDialog.className = "dialog";
    const checkboxes = contacts.map(contact =>
      `<label class="check-row"><input type="checkbox" value="${esc(contact.id)}"><span>${esc(contact.name)} · ${esc(contact.phone)}</span></label>`
    ).join("");
    choiceDialog.innerHTML = `<h2 id="share-title">Choose trusted contacts</h2><p>Select who you want to share the prepared message with. Your messaging or sharing app will ask you to confirm.</p><div class="list" style="margin-top:15px">${checkboxes}</div><div class="dialog-actions"><button class="button button-quiet" data-choice="back">Back</button><button class="button" data-choice="prepare">Continue</button></div>`;
    document.body.append(choiceDialog);
    choiceDialog.showModal();
    choiceDialog.querySelector('[data-choice="back"]').addEventListener("click", () => choiceDialog.close());
    choiceDialog.querySelector('[data-choice="prepare"]').addEventListener("click", async () => {
      const selected = [...choiceDialog.querySelectorAll('input[type="checkbox"]:checked')]
        .map(input => contacts.find(contact => contact.id === input.value))
        .filter(Boolean);
      if (!selected.length) return showToast("Select at least one trusted contact.");
      const message = buildSafetyMessage();
      choiceDialog.close();
      parentDialog.close();
      const recipients = selected.map(contact => contact.phone.replace(/[^\d+]/g, "")).join(",");
      const smsUrl = `sms:${recipients}?body=${encodeURIComponent(message)}`;
      const open = confirm(`Open your messaging app with ${selected.length} selected trusted contact${selected.length === 1 ? "" : "s"} and the prepared message? Review it and press Send yourself.`);
      if (open) {
        window.location.href = smsUrl;
        showToast("Messaging app requested. SafeCircle cannot verify delivery.");
      } else {
        copyPreparedMessage(message);
      }
    });
    choiceDialog.addEventListener("close", () => choiceDialog.remove(), { once: true });
  }

  async function copyPreparedMessage(message) {
    try {
      await navigator.clipboard.writeText(message);
      showToast("Message copied. It has not been sent.");
    } catch (error) {
      console.error("Could not copy the prepared message:", error);
      showToast("Message not sent. Check browser clipboard permissions.");
    }
  }

  document.querySelectorAll("[data-page]").forEach(button => {
    button.addEventListener("click", () => navigate(button.dataset.page));
  });
  document.querySelector(".brand").addEventListener("click", event => {
    event.preventDefault();
    navigate("dashboard");
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopShakeDetection();
    else if (settings.shakeEnabled && currentPage === "shake") startShakeDetection();
  });
  window.addEventListener("pagehide", stopShakeDetection);
  window.addEventListener("beforeunload", () => {
    if (sosTimer) clearInterval(sosTimer);
  });

  render();
})();
