/**
 * Student Management System - Mini School ERP Client Helpers
 */
document.addEventListener("DOMContentLoaded", () => {
  initValidatedForms();
  initPasswordToggle();
  initDeleteConfirmations();
  initClassSectionAutoFill();
  initAttendanceQuickActions();
  initFeeCalculator();
  initExamValidation();
});

/**
 * Sync aria-invalid and error message links with :user-invalid state.
 * Provides a clean fallback if :user-invalid is unsupported.
 */
function initValidatedForms() {
  const forms = document.querySelectorAll(".erp-validated-form");
  if (!forms.length) return;

  const supportsUserInvalid = CSS.supports("selector(:user-invalid)");
  const dirtyMap = new WeakMap();

  const announcer = document.createElement("div");
  announcer.setAttribute("aria-live", "polite");
  announcer.className = "visually-hidden";
  document.body.append(announcer);

  const linkError = (el, shown) => {
    const errorId = el.dataset.error;
    if (!errorId) return;
    const ids = (el.getAttribute("aria-describedby") || "")
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) el.setAttribute("aria-describedby", ids.join(" "));
    else el.removeAttribute("aria-describedby");
  };

  const syncField = (el, announce = false) => {
    if (!el.matches || !el.matches("input, select, textarea")) return;
    let isInvalid = false;

    if (supportsUserInvalid) {
      isInvalid = el.matches(":user-invalid");
    } else {
      const state = dirtyMap.get(el);
      if (state && state.blurred) {
        isInvalid = !el.validity.valid;
        el.classList.toggle("user-invalid-fallback", isInvalid);
        el.classList.toggle("user-valid-fallback", !isInvalid);
      }
    }

    el.setAttribute("aria-invalid", isInvalid ? "true" : "false");
    linkError(el, isInvalid);

    if (announce && isInvalid && el.dataset.error) {
      const errorNode = document.getElementById(el.dataset.error);
      if (errorNode) {
        announcer.textContent = errorNode.textContent.trim();
      }
    }
  };

  forms.forEach((form) => {
    form.querySelectorAll("input, select, textarea").forEach((el) => {
      if (!el.hasAttribute("aria-invalid")) {
        el.setAttribute("aria-invalid", "false");
      }
    });

    form.addEventListener(
      "blur",
      (e) => {
        if (!supportsUserInvalid) {
          const state = dirtyMap.get(e.target) || { touched: false, blurred: false };
          state.blurred = true;
          dirtyMap.set(e.target, state);
        }
        syncField(e.target, true);
      },
      true
    );

    form.addEventListener("input", (e) => {
      if (!supportsUserInvalid) {
        const state = dirtyMap.get(e.target) || { touched: false, blurred: false };
        state.touched = true;
        dirtyMap.set(e.target, state);
      }
      syncField(e.target, false);
    });

    form.addEventListener(
      "change",
      (e) => {
        if (!supportsUserInvalid) {
          const state = dirtyMap.get(e.target) || { touched: false, blurred: false };
          state.blurred = true;
          dirtyMap.set(e.target, state);
        }
        syncField(e.target, true);
      },
      true
    );

    form.addEventListener(
      "invalid",
      (e) => {
        if (!supportsUserInvalid) {
          dirtyMap.set(e.target, { touched: true, blurred: true });
        }
        syncField(e.target, false);
      },
      true
    );

    form.addEventListener("submit", (e) => {
      if (!form.checkValidity()) {
        e.preventDefault();
        const firstInvalid = form.querySelector(":invalid");
        if (firstInvalid) firstInvalid.focus();
      }
    });
  });
}

/**
 * Toggle password visibility on the admin login form.
 */
function initPasswordToggle() {
  const toggleBtn = document.getElementById("toggle-password");
  const passwordInput = document.getElementById("password");
  if (!toggleBtn || !passwordInput) return;

  toggleBtn.addEventListener("click", () => {
    const isHidden = passwordInput.type === "password";
    passwordInput.type = isHidden ? "text" : "password";
    toggleBtn.setAttribute("aria-pressed", String(isHidden));
    toggleBtn.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
    toggleBtn.innerHTML = isHidden
      ? '<i class="bi bi-eye-slash" aria-hidden="true"></i>'
      : '<i class="bi bi-eye" aria-hidden="true"></i>';
  });
}

/**
 * Confirm destructive POST actions via forms using data-confirm.
 */
function initDeleteConfirmations() {
  document.querySelectorAll("form[data-confirm]").forEach((form) => {
    form.addEventListener("submit", (e) => {
      const message = form.getAttribute("data-confirm") || "Are you sure?";
      if (!window.confirm(message)) {
        e.preventDefault();
      }
    });
  });
}

/**
 * Auto-populate the student's section input from the chosen class option.
 */
function initClassSectionAutoFill() {
  const classSelect = document.getElementById("class_id");
  const sectionInput = document.getElementById("section");
  if (!classSelect || !sectionInput) return;

  classSelect.addEventListener("change", () => {
    const selectedOption = classSelect.options[classSelect.selectedIndex];
    const defaultSection = selectedOption ? selectedOption.dataset.section : "";
    if (defaultSection) {
      sectionInput.value = defaultSection;
    }
  });
}

/**
 * Mark all visible students Present or Absent in one click.
 */
function initAttendanceQuickActions() {
  const markAllPresentBtn = document.getElementById("mark-all-present");
  const markAllAbsentBtn = document.getElementById("mark-all-absent");
  if (!markAllPresentBtn || !markAllAbsentBtn) return;

  markAllPresentBtn.addEventListener("click", () => {
    document.querySelectorAll('input[type="radio"][value="Present"]').forEach((radio) => {
      radio.checked = true;
    });
  });

  markAllAbsentBtn.addEventListener("click", () => {
    document.querySelectorAll('input[type="radio"][value="Absent"]').forEach((radio) => {
      radio.checked = true;
    });
  });
}

/**
 * Auto-calculate Due Amount = Total Fee - Paid Amount on the Fees page.
 */
function initFeeCalculator() {
  const totalInput = document.getElementById("total_fee");
  const paidInput = document.getElementById("paid_amount");
  const dueDisplay = document.getElementById("due_amount_display");
  const statusSelect = document.getElementById("fee_status");
  if (!totalInput || !paidInput || !dueDisplay) return;

  const updateDue = () => {
    const total = parseFloat(totalInput.value);
    const paid = parseFloat(paidInput.value);

    if (!Number.isNaN(total) && !Number.isNaN(paid) && paid > total) {
      paidInput.setCustomValidity("Paid amount cannot exceed total fee.");
    } else {
      paidInput.setCustomValidity("");
    }

    if (!Number.isNaN(total) && !Number.isNaN(paid)) {
      const due = Math.max(0, total - paid);
      dueDisplay.value = due.toFixed(2);

      if (statusSelect && !statusSelect.dataset.userChanged) {
        if (due === 0 && total > 0) statusSelect.value = "Paid";
        else if (paid > 0 && due > 0) statusSelect.value = "Partial";
        else statusSelect.value = "Pending";
      }
    } else {
      dueDisplay.value = "0.00";
    }
  };

  if (statusSelect) {
    statusSelect.addEventListener("change", () => {
      statusSelect.dataset.userChanged = "true";
    });
  }

  totalInput.addEventListener("input", updateDue);
  paidInput.addEventListener("input", updateDue);
  updateDue();
}

/**
 * Ensure Obtained Marks cannot exceed Maximum Marks in the Exams form.
 */
function initExamValidation() {
  const maxInput = document.getElementById("max_marks");
  const obtainedInput = document.getElementById("obtained_marks");
  if (!maxInput || !obtainedInput) return;

  const checkMarks = () => {
    const maxVal = parseFloat(maxInput.value);
    const obtVal = parseFloat(obtainedInput.value);
    if (!Number.isNaN(maxVal) && !Number.isNaN(obtVal) && obtVal > maxVal) {
      obtainedInput.setCustomValidity("Obtained marks cannot exceed maximum marks.");
    } else {
      obtainedInput.setCustomValidity("");
    }
  };

  maxInput.addEventListener("input", checkMarks);
  obtainedInput.addEventListener("input", checkMarks);
}
